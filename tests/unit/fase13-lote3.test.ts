import assert from "node:assert/strict";
import test from "node:test";
import { sanitizeSchemaForGemini } from "../../src/editor/aiProviders";
import { buildGroupMotionMap, cleanGroupMotion, groupMotionSchema } from "../../src/editor/groupMotion";
import { summarizeDocumentMotion } from "../../src/editor/layerMotion";
import { blank, documentSchema, layer, type TemplateDocument } from "../../src/editor/model";
import { buildMotionTimelineTracks } from "../../src/editor/motionTimelinePlan";
import { normalizeRecipe } from "../../src/editor/recipeShape";
import { z } from "zod";

test("Fase 13 Lote 3 · group.motion.stagger escalona hijos en orden de dibujo y mantiene fase compartida en idle", () => {
  const base = blank("Cascada grupo", 1080, 1350);
  const card = layer("graphic", "Tarjeta", { id: "c1", style: "plain", x: 100, y: 200, width: 400, height: 240 });
  const title = layer("text", "Título", { id: "t1", text: "Hola", x: 130, y: 230, width: 340, height: 60 });
  const body = layer("text", "Cuerpo", { id: "b1", text: "Detalle", x: 130, y: 310, width: 340, height: 80 });

  // Aunque group.layerIds esté desordenado, la cascada respeta el orden de dibujo en doc.layers (c1 -> t1 -> b1).
  const doc: TemplateDocument = {
    ...base,
    layers: [...base.layers, card, title, body],
    groups: [
      {
        id: "g1",
        name: "Tarjeta completa",
        layerIds: ["b1", "c1", "t1"],
        motion: { entrance: "fadeUp", step: 0, stagger: "suave", idle: "float" },
      },
    ],
  };

  assert.equal(documentSchema.safeParse(doc).success, true);

  // A t = 80 ms: c1 (offset 0 ms) ya comenzó a entrar, t1 (offset 115 ms) y b1 (offset 230 ms) siguen en opacidad 0.
  const at80 = buildGroupMotionMap(doc, 80, 4000)!;
  assert.ok(at80.get("c1")!.pose.opacityFactor > 0.2);
  assert.equal(at80.get("t1")!.pose.opacityFactor, 0);
  assert.equal(at80.get("b1")!.pose.opacityFactor, 0);

  // A t = 180 ms: c1 > t1 > b1 (b1 todavía espera al paso 230 ms).
  const at180 = buildGroupMotionMap(doc, 180, 4000)!;
  assert.ok(at180.get("c1")!.pose.opacityFactor > at180.get("t1")!.pose.opacityFactor);
  assert.ok(at180.get("t1")!.pose.opacityFactor > 0);
  assert.equal(at180.get("b1")!.pose.opacityFactor, 0);

  // Una vez asentados todos (t = 1600 ms), el movimiento continuo `float` está en fase exacta entre los 3 miembros.
  const at1600 = buildGroupMotionMap(doc, 1600, 4000)!;
  assert.ok(Math.abs(at1600.get("c1")!.pose.offsetY - at1600.get("b1")!.pose.offsetY) < 1e-6);
  assert.ok(Math.abs(at1600.get("t1")!.pose.offsetY - at1600.get("b1")!.pose.offsetY) < 1e-6);

  // summarizeDocumentMotion suma (3 - 1) * 115 = 230 ms al cierre de entradas del grupo.
  const summary = summarizeDocumentMotion(doc);
  assert.equal(summary.entranceEndMs, Math.round(528 + 230));

  // Línea de tiempo refleja la cascada en el ancho de la pista y en la etiqueta `cascada:suave`.
  const tracks = buildMotionTimelineTracks(doc, summary);
  assert.equal(tracks.length, 1);
  assert.ok(tracks[0].tags.includes("cascada:suave"));
  assert.equal(tracks[0].entranceEndMs, summary.entranceEndMs);
});

test("Fase 13 Lote 3 · limpieza, esquema Gemini y recetas normalizan stagger sin confundirlo con step", () => {
  // Sin entrada, cleanGroupMotion descarta stagger huérfano.
  assert.deepEqual(cleanGroupMotion({ idle: "float", stagger: "suave" }), { idle: "float" });
  assert.deepEqual(cleanGroupMotion({ entrance: "fadeUp", stagger: "none" }), { entrance: "fadeUp" });
  assert.deepEqual(cleanGroupMotion({ entrance: "fadeUp", stagger: "agil" }), { entrance: "fadeUp", stagger: "agil" });

  // Esquema limpio para Gemini (sin números en enum).
  const jsonSchema = z.toJSONSchema(groupMotionSchema);
  const cleaned = sanitizeSchemaForGemini(jsonSchema as Record<string, unknown>);
  assert.ok(cleaned);

  // Normalización de receta con `op: "group"` y `op: "group-motion"` usando alias `cascada` y `stagger`.
  const normalized = normalizeRecipe({
    name: "Receta cascada",
    base: { type: "blank", width: 1080, height: 1350 },
    changes: [
      { op: "add", kind: "graphic", name: "A", set: { style: "plain", x: 10, y: 10, width: 100, height: 100 } },
      { op: "add", kind: "text", name: "B", set: { text: "Hola", x: 20, y: 20, width: 80, height: 40 } },
      {
        op: "group",
        name: "G1",
        layers: ["A", "B"],
        motion: { entrance: "fadeUp", cascada: "suave", step: 2 },
      },
      {
        op: "group-motion",
        group: "G1",
        entrance: "popScale",
        stagger: "agil",
        step: 3,
      },
    ],
  }) as { changes: Array<Record<string, unknown>> };

  assert.deepEqual(normalized.changes[2].motion, { entrance: "fadeUp", stagger: "suave", step: 2 });
  assert.deepEqual(normalized.changes[3].motion, { entrance: "popScale", stagger: "agil", step: 3 });
});
