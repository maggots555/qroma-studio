import assert from "node:assert/strict";
import test from "node:test";
import { evaluateAmbientBackground } from "../../src/editor/ambientBackgroundMotion";
import { patchConnectorStyle } from "../../src/editor/connectorStylePatch";
import { resolvePptxTransition } from "../../src/editor/deckSourcePlan";
import { gradientAngleOf } from "../../src/editor/designs";
import { blank, documentSchema, layer } from "../../src/editor/model";
import { buildSelectionMotionPatches } from "../../src/editor/motionChoreography";
import { buildTextBlurCacheKey, buildTextMaskMotionKey } from "../../src/editor/motionGeometry";
import { patchBadgeDesign } from "../../src/editor/gradientFill";
import { resolveRecipeMotion } from "../../src/editor/recipeMotionFields";

test("Lote 1 · resolvePptxTransition normaliza camelCase e insensibilidad a mayúsculas para CLI/MCP", () => {
  assert.equal(resolvePptxTransition(undefined), "none");
  assert.equal(resolvePptxTransition("slideUp"), "slideUp");
  assert.equal(resolvePptxTransition("slideup"), "slideUp");
  assert.equal(resolvePptxTransition("SLIDEDOWN"), "slideDown");
  assert.equal(resolvePptxTransition("zoomout"), "zoomOut");
  assert.equal(resolvePptxTransition("fadeblack"), "fadeBlack");
  assert.throws(() => resolvePptxTransition("volar"), /Transición inválida/i);
});

test("Lote 1 · buildSelectionMotionPatches blinda marquee, camera, textReveal, dataReveal y countUp contra contrato v1", () => {
  const base = blank("Lote seguro", 1080, 1080);
  const marquee = layer("text", "Cinta", { style: "textMarquee", text: "EN VIVO" });
  const title = layer("text", "Titular", { text: "Hola mundo" });
  const photo = layer("photo", "Foto", { assetId: "studio-reparacion" });
  const chart = layer("graphic", "Barras", { style: "barChart" });
  const plainRect = layer("graphic", "Caja", { style: "plain" });
  const all = [marquee, title, photo, chart, plainRect];

  // `idle: "marquee"` solo debe aplicarse a `textMarquee` y jamás corromper las demás capas.
  const marqueeUpdates = buildSelectionMotionPatches(all, { kind: "patch", patch: { idle: "marquee" } });
  assert.deepEqual(marqueeUpdates.map((u) => u.id), [marquee.id]);
  assert.deepEqual(marqueeUpdates[0]!.patch.motion, { idle: "marquee" });

  // `camera: "zoomIn"` solo aplica a fotos; `dataReveal` solo a gráficas compatibles; `textReveal` solo a textos rectos.
  assert.deepEqual(
    buildSelectionMotionPatches(all, { kind: "patch", patch: { camera: "zoomIn" } }).map((u) => u.id),
    [photo.id],
  );
  assert.deepEqual(
    buildSelectionMotionPatches(all, { kind: "patch", patch: { dataReveal: true } }).map((u) => u.id),
    [chart.id],
  );
  assert.deepEqual(
    buildSelectionMotionPatches(all, { kind: "patch", patch: { textReveal: "words" } }).map((u) => u.id),
    [title.id],
  );

  // El documento tras aplicar cualquier acción en lote sigue pasando `documentSchema`.
  const byId = new Map(marqueeUpdates.map((u) => [u.id, u.patch]));
  const nextDoc = {
    ...base,
    layers: [base.layers[0], ...all.map((item) => ({ ...item, ...(byId.get(item.id) ?? {}) }))],
  };
  assert.equal(documentSchema.safeParse(nextDoc).success, true);
});

test("Lote 1 · patchConnectorStyle con explicitMotion sanea campos heredados al cambiar estilo o textCurve junto con step", () => {
  const baseDoc = blank("Edición mixta", 1080, 1080);
  const bar = layer("graphic", "Grafica", {
    x: 80, y: 120, width: 400, height: 240, style: "barChart",
    motion: { entrance: "fadeUp", dataReveal: true, step: 1 },
  });
  const title = layer("text", "Titular", {
    x: 80, y: 420, width: 600, height: 120, text: "Hola",
    motion: { entrance: "fadeUp", textReveal: "words", step: 1 },
  });

  // Simula el flujo exacto de `agentComposition.ts` `case "edit"`: cambiar estilo/curva + `motion: { step }`.
  const barExplicit = { step: 3 };
  const barResolved = resolveRecipeMotion(bar.motion, { style: "plain" as const, motion: barExplicit });
  const barNext = patchConnectorStyle(bar, barResolved, barExplicit);
  assert.deepEqual(barNext.motion, { entrance: "fadeUp", step: 3 });

  const titleExplicit = { step: 4 };
  const titleSet = resolveRecipeMotion(title.motion, { design: { textCurve: 30 }, motion: titleExplicit });
  const titleDesign = patchBadgeDesign(title, titleSet);
  const titleNext = patchConnectorStyle(title, { ...titleSet, ...(titleDesign && { design: titleDesign }) }, titleExplicit);
  assert.deepEqual(titleNext.motion, { entrance: "fadeUp", step: 4 });
  assert.equal(documentSchema.safeParse({ ...baseDoc, layers: [baseDoc.layers[0], barNext, titleNext] }).success, true);

  // Si en cambio la edición pidió explícitamente `dataReveal: true` sobre `plain`, se conserva para que Zod lo rechace.
  const invalidExplicit = { dataReveal: true };
  const invalidResolved = resolveRecipeMotion(bar.motion, { style: "plain" as const, motion: invalidExplicit });
  const invalidNext = patchConnectorStyle(bar, invalidResolved, invalidExplicit);
  assert.equal(invalidNext.motion?.dataReveal, true);
  assert.equal(documentSchema.safeParse({ ...baseDoc, layers: [baseDoc.layers[0], invalidNext] }).success, false);
});

test("Lote 1 · evaluateAmbientBackground arranca en el ángulo real de gradientAngleOf sin salto de 180°", () => {
  const linear = layer("background", "Fondo", { style: "gradientLinear", width: 1080, height: 1350 });
  const spectrum = layer("background", "Fondo", { style: "spectrum", width: 1080, height: 1350 });
  const aurora = layer("background", "Fondo", { style: "backgroundAurora", width: 1080, height: 1350 });

  for (const bg of [linear, spectrum, aurora]) {
    const expectedAngle = Math.round(gradientAngleOf(bg) * 100) / 100;
    const atZeroDrift = evaluateAmbientBackground(bg, "drift", 0);
    const atZeroFlow = evaluateAmbientBackground(bg, "flow", 0);
    assert.equal(atZeroDrift.layer.design?.angle, expectedAngle);
    assert.equal(atZeroFlow.layer.design?.angle, expectedAngle);
  }

  // `breathe` modula `balance` en `gradientLinear` y `spectrum` para que el fondo respire realmente.
  const midBreathe = evaluateAmbientBackground(linear, "breathe", 1600);
  assert.ok(Math.abs((midBreathe.layer.design?.balance ?? 50) - 50) > 8);
});

test("Lote 1 · claves de caché de BlurredGroup y TextMaskedGroup cambian con los progresos animados", () => {
  assert.equal(buildTextBlurCacheKey(0, 0.5, undefined, 0), undefined);
  const b1 = buildTextBlurCacheKey(6, 0.25, { mode: "words", progress: 0.2 }, 0);
  const b2 = buildTextBlurCacheKey(6, 0.25, { mode: "words", progress: 0.8 }, 0);
  assert.notEqual(b1, b2);

  assert.equal(
    buildTextMaskMotionKey(
      { blurPx: 0, dataRevealProgress: 1, strokeRevealProgress: 1, countUpProgress: 1, textRevealProgress: 1, marqueeProgress: 0 },
      { x: 0, y: 0, scaleX: 1, rotation: 0 },
      undefined,
    ),
    undefined,
  );
  const m1 = buildTextMaskMotionKey(
    { blurPx: 4, dataRevealProgress: 0.2, strokeRevealProgress: 1, countUpProgress: 1, textRevealProgress: 1, marqueeProgress: 0 },
    { x: 10, y: 20, scaleX: 1, rotation: 0 },
    100,
  );
  const m2 = buildTextMaskMotionKey(
    { blurPx: 1, dataRevealProgress: 0.8, strokeRevealProgress: 1, countUpProgress: 1, textRevealProgress: 1, marqueeProgress: 0 },
    { x: 10, y: 20, scaleX: 1, rotation: 0 },
    400,
  );
  assert.notEqual(m1, m2);
});
