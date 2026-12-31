import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { sanitizeSchemaForGemini } from "../../src/editor/aiProviders";
import {
  buildGroupMotionMap,
  cleanGroupMotion,
  composeLayerMotionWithGroup,
  evaluateGroupMotion,
  groupMotionSchema,
  setLayerGroupMotion,
} from "../../src/editor/groupMotion";
import { captureLayerGroup, createLayerGroup, insertGroupBlock } from "../../src/editor/layerGroups";
import {
  documentHasMotion,
  evaluateLayerMotion,
  motionAmplitudes,
  neutralLayerMotionFrame,
  summarizeDocumentMotion,
} from "../../src/editor/layerMotion";
import { motionGroupTransform } from "../../src/editor/motionGeometry";
import { buildMotionTimelineTracks } from "../../src/editor/motionTimelinePlan";
import { motionWarnings } from "../../src/editor/motionWarnings";
import { blank, documentSchema, groupNameSchema, layer, type TemplateDocument } from "../../src/editor/model";
import { groupMotionChangeSchema } from "../../src/editor/recipeGroupMotion";
import { normalizeRecipe } from "../../src/editor/recipeShape";

/** Construye un documento de prueba con un sello de lacre y un corazón agrupados. */
function makeSealDoc(groupMotion?: { entrance?: "bounceIn" | "tiltIn" | "popScale" | "fadeUp"; step?: number; idle?: "pulse" | "sway" | "spinSlow"; exit?: "fade"; speed?: number }): TemplateDocument {
  const base = blank("Prueba Fase 12 Lote 3", 1080, 1350);
  const seal = layer("graphic", "Sello lacre", {
    id: "seal",
    style: "waxSeal",
    x: 400,
    y: 400,
    width: 200,
    height: 200,
    color: "#c8374b",
  });
  const heart = layer("graphic", "Corazón", {
    id: "heart",
    style: "heart",
    x: 520,
    y: 470,
    width: 60,
    height: 60,
    color: "#fbf5ec",
  });
  return {
    ...base,
    layers: [...base.layers, seal, heart],
    groups: [{
      id: "grp-seal",
      name: "Sello completo",
      layerIds: ["seal", "heart"],
      ...(groupMotion && { motion: groupMotion }),
    }],
  };
}

test("Fase 12 Lote 3 · contrato v1, limpieza y esquema Gemini de group.motion", () => {
  assert.equal(cleanGroupMotion({ entrance: "none", idle: "none", step: 3 }), undefined);
  assert.deepEqual(cleanGroupMotion({ entrance: "popScale", step: 0, speed: 1 }), { entrance: "popScale" });
  assert.deepEqual(cleanGroupMotion({ entrance: "bounceIn", step: 2, idle: "pulse", speed: 1.25 }), {
    entrance: "bounceIn",
    step: 2,
    idle: "pulse",
    speed: 1.25,
  });

  // Acepta grupo animado válido y rechaza drawStroke/marquee dentro de group.motion.
  const valid = makeSealDoc({ entrance: "bounceIn", step: 2, idle: "pulse" });
  assert.equal(documentSchema.safeParse(valid).success, true);
  assert.equal(groupMotionSchema.safeParse({ entrance: "drawStroke" }).success, false);
  assert.equal(groupMotionSchema.safeParse({ idle: "marquee" }).success, false);

  // Esquema limpio para Gemini sin números en enum.
  const gemini = sanitizeSchemaForGemini(z.toJSONSchema(groupMotionSchema));
  const props = (gemini.properties ?? {}) as Record<string, { enum?: unknown[] }>;
  assert.ok(Array.isArray(props.entrance?.enum) && props.entrance.enum.includes("bounceIn"));
  assert.ok(Array.isArray(props.idle?.enum) && props.idle.enum.includes("sway"));
});

test("Fase 12 Lote 3 · composeLayerMotionWithGroup rota y escala el grupo rígidamente alrededor del centro común", () => {
  const doc = makeSealDoc({ idle: "spinSlow" });
  const seal = doc.layers[1];
  const heart = doc.layers[2];

  // Centro original de cada capa y distancia inicial entre sus centros.
  const sealCenter0 = { x: seal.x + seal.width / 2, y: seal.y + seal.height / 2 }; // (500, 500)
  const heartCenter0 = { x: heart.x + heart.width / 2, y: heart.y + heart.height / 2 }; // (550, 500)
  const dist0 = Math.hypot(heartCenter0.x - sealCenter0.x, heartCenter0.y - sealCenter0.y);
  assert.equal(dist0, 50);

  // En t = 25 % del ciclo spinSlow, el grupo gira exactamente 90° alrededor del centro del grupo (500, 500).
  const cycleMs = motionAmplitudes.spinSlowCycleMs;
  const map = buildGroupMotionMap(doc, cycleMs / 4, cycleMs);
  assert.ok(map, "Debe construirse el mapa de animación de grupos");
  const sealFrame = composeLayerMotionWithGroup(seal, neutralLayerMotionFrame, map.get(seal.id)!);
  const heartFrame = composeLayerMotionWithGroup(heart, neutralLayerMotionFrame, map.get(heart.id)!);

  assert.ok(Math.abs(sealFrame.rotationOffset - 90) < 0.01);
  assert.ok(Math.abs(heartFrame.rotationOffset - 90) < 0.01);

  // Al aplicar motionGroupTransform, el centro del corazón debe haber rotado rígidamente 90° alrededor de (500, 500) → (500, 550)!
  const sealT = motionGroupTransform(seal, sealFrame, true, false);
  const heartT = motionGroupTransform(heart, heartFrame, true, false);
  const distAfter = Math.hypot(heartT.x - sealT.x, heartT.y - sealT.y);
  assert.ok(Math.abs(distAfter - dist0) < 0.01, `La distancia rígida debe conservarse (${distAfter} vs ${dist0})`);
  assert.ok(Math.abs(heartT.x - 500) < 0.01);
  assert.ok(Math.abs(heartT.y - 550) < 0.01);

  // También compone limpiamente si una capa hija además tiene textReveal o opacidad propia.
  const childPose = evaluateLayerMotion(
    { ...heart, kind: "text", style: "plain", motion: { textReveal: "words" } },
    380,
    undefined,
    3000,
  );
  const groupPose = evaluateGroupMotion({ entrance: "fadeUp" }, 380, undefined, 3000);
  assert.ok(groupPose);
  const composed = composeLayerMotionWithGroup(heart, childPose, {
    pose: groupPose,
    bounds: { x: 400, y: 400, width: 200, height: 200 },
  });
  assert.equal(composed.textRevealMode, "words");
  assert.ok(composed.textRevealProgress > 0 && composed.textRevealProgress < 1);
  assert.ok(composed.opacityFactor < 1);
});

test("Fase 12 Lote 3 · reloj global, avisos, línea de tiempo y recetas (group, group-motion, duplicate-group)", async () => {
  const doc = makeSealDoc({ entrance: "popScale", step: 2, idle: "pulse" });
  assert.equal(documentHasMotion(doc), true);

  const summary = summarizeDocumentMotion(doc);
  assert.equal(summary.animatedGroups, 1);
  assert.equal(summary.maxStep, 2);
  assert.ok(summary.totalDurationMs >= 2400);
  assert.equal(summary.loopable, false);

  // Si un grupo solo tiene idle, el documento resulta loopable.
  const loopDoc = setLayerGroupMotion(doc, { id: "grp-seal" }, { entrance: "none", idle: "pulse" });
  assert.equal(summarizeDocumentMotion(loopDoc).loopable, true);

  // Línea de tiempo incluye la pista del grupo con etiqueta "grupo".
  const tracks = buildMotionTimelineTracks(doc, summary);
  assert.equal(tracks.length, 1);
  assert.equal(tracks[0].isGroup, true);
  assert.equal(tracks[0].name, "Sello completo");
  assert.ok(tracks[0].tags.includes("grupo"));
  assert.ok(tracks[0].tags.includes("popScale"));

  // Si todas las capas del grupo están ocultas, emite MOTION_HIDDEN_LAYER.
  const hiddenGroupDoc: TemplateDocument = {
    ...doc,
    layers: doc.layers.map((item) => (item.kind === "background" ? item : { ...item, visible: false })),
  };
  const hiddenWarnings = motionWarnings(hiddenGroupDoc);
  assert.ok(hiddenWarnings.some((w) => w.code === "MOTION_HIDDEN_LAYER" && w.layer === "Sello completo"));

  // Recetas: normalizeRecipe traduce alias en español para op: "group" y op: "group-motion", y el esquema valida limpio.
  const rawRecipe = {
    name: "Receta grupo animado",
    base: { type: "blank", width: 1080, height: 1350, color: "#fbf5ec" },
    changes: [
      { op: "add", kind: "graphic", name: "Sello", set: { style: "waxSeal", x: 120, y: 200, width: 120, height: 120, color: "#c8374b" } },
      { op: "add", kind: "graphic", name: "Corazón", set: { style: "heart", x: 160, y: 240, width: 40, height: 40, color: "#fbf5ec" } },
      { op: "group", name: "Sello unido", layers: ["Sello", "Corazón"], motion: { entrada: "rebote", paso: 3, idle: "pulso" } },
      { op: "animar-grupo", group: "Sello unido", entrada: "subir", paso: 4 },
      { op: "group-motion", group: "Sello unido", motion: null },
    ],
  };
  const normalized = normalizeRecipe(rawRecipe) as { changes: Array<Record<string, unknown>> };
  assert.deepEqual(normalized.changes[2].motion, { entrance: "bounceIn", step: 3, idle: "pulse" });
  const opSchema = groupMotionChangeSchema(groupNameSchema);
  assert.deepEqual(opSchema.parse(normalized.changes[3]), {
    op: "group-motion",
    group: "Sello unido",
    motion: { entrance: "fadeUp", step: 4 },
  });
  assert.deepEqual(opSchema.parse(normalized.changes[4]), {
    op: "group-motion",
    group: "Sello unido",
    motion: null,
  });

  // createLayerGroup, captureLayerGroup, insertGroupBlock y setLayerGroupMotion conservan y limpian group.motion.
  const freshBase = blank("Duplicado grupo", 1080, 1350);
  const seal = layer("graphic", "Sello", { id: "s1", style: "waxSeal", x: 120, y: 200, width: 120, height: 120 });
  const heart = layer("graphic", "Corazón", { id: "h1", style: "heart", x: 160, y: 240, width: 40, height: 40 });
  const created = createLayerGroup({ ...freshBase, layers: [...freshBase.layers, seal, heart] }, ["s1", "h1"], "Sello unido", {
    entrance: "bounceIn",
    step: 3,
    idle: "pulse",
  });
  const block = captureLayerGroup(created.document, created.group);
  assert.deepEqual(block.motion, { entrance: "bounceIn", step: 3, idle: "pulse" });
  const duplicated = insertGroupBlock(created.document, { ...block, name: "Sello copia" }, { x: 420, y: 200 });
  assert.deepEqual(duplicated.group.motion, { entrance: "bounceIn", step: 3, idle: "pulse" });
  const cleared = setLayerGroupMotion(duplicated.document, created.group, null);
  assert.equal(cleared.groups?.find((g) => g.id === created.group.id)?.motion, undefined);
  assert.deepEqual(cleared.groups?.find((g) => g.id === duplicated.group.id)?.motion, { entrance: "bounceIn", step: 3, idle: "pulse" });
});
