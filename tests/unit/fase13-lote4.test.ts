import assert from "node:assert/strict";
import test from "node:test";
import { evaluateAmbientBackground } from "../../src/editor/ambientBackgroundMotion";
import { cleanDocumentMotion } from "../../src/editor/documentMotion";
import { planPerSlideMotionSummary, seriesClipsZipFileName, slideClipFileName } from "../../src/editor/exportMotionClipsPlan";
import { buildGroupMotionMap } from "../../src/editor/groupMotion";
import { evaluateLayerMotion, summarizeDocumentMotion } from "../../src/editor/layerMotion";
import { blank, documentSchema, layer, type TemplateDocument } from "../../src/editor/model";
import { harmonicCycleMs, resolveSeamlessLoopDurationMs } from "../../src/editor/motionLoop";
import { planDocumentMotionStoryboard } from "../../src/editor/motionStoryboardPlan";
import { foldDocumentMotion } from "../../src/editor/recipeMotionFields";

test("Fase 13 Lote 4 · doc.motion.loop sincroniza ondas periódicas y cierra exactamente en fase", () => {
  assert.equal(harmonicCycleMs(3080, 6000, false), 3080);
  assert.equal(harmonicCycleMs(3080, 6000, true), 3000);
  assert.equal(resolveSeamlessLoopDurationMs(5500, 3080, 2400, 30000), 6160);

  const base = blank("Bucle perfecto", 1080, 1080);
  const bg = {
    ...base.layers[0],
    style: "backgroundAurora" as const,
    color: "#2546d8",
    design: { middleColor: "#3b5bdb", endColor: "#0fad94", angle: 45, balance: 55 },
  };
  const floatItem = layer("text", "Flota", {
    id: "f1",
    text: "Bucle",
    motion: { idle: "float" },
  });
  const spinItem = layer("text", "Sello", {
    id: "s1",
    style: "textRing",
    text: "QROMA • ",
    motion: { idle: "spinSlow" },
  });
  const marqueeItem = layer("text", "Cinta", {
    id: "m1",
    style: "textMarquee",
    text: "CINTA • ",
    motion: { idle: "marquee" },
  });
  const doc: TemplateDocument = {
    ...base,
    layers: [bg, floatItem, spinItem, marqueeItem],
    groups: [
      { id: "g1", name: "Grupo", layerIds: ["f1", "s1"], motion: { idle: "sway" } },
    ],
    motion: { ambientBackground: "flow", loop: true },
  };

  assert.equal(documentSchema.safeParse(doc).success, true);
  assert.deepEqual(cleanDocumentMotion({ loop: false }), undefined);
  assert.deepEqual(cleanDocumentMotion({ loop: true }), { loop: true });

  const summary = summarizeDocumentMotion(doc);
  assert.equal(summary.loopable, true);
  const dur = summary.totalDurationMs;

  // Al terminar (`t = dur`), el fondo `flow`, `float`, `spinSlow`, `marquee` y el grupo `sway` regresan exactamente a la fase de `t = 0`.
  const bgStart = evaluateAmbientBackground(bg, "flow", 0, doc.motion, dur);
  const bgEnd = evaluateAmbientBackground(bg, "flow", dur, doc.motion, dur);
  assert.equal(bgEnd.layer.design?.angle, bgStart.layer.design?.angle);

  const floatEnd = evaluateLayerMotion(floatItem, dur, doc.motion, dur);
  assert.ok(Math.abs(floatEnd.offsetY) < 1e-6);

  const spinEnd = evaluateLayerMotion(spinItem, dur, doc.motion, dur);
  assert.ok(Math.abs(((spinEnd.rotationOffset % 360) + 360) % 360) < 1e-6);

  const marqueeEnd = evaluateLayerMotion(marqueeItem, dur, doc.motion, dur);
  assert.ok(Math.abs(marqueeEnd.marqueeProgress) < 1e-6);

  const groupEnd = buildGroupMotionMap(doc, dur, dur)!;
  assert.ok(Math.abs(groupEnd.get("f1")!.pose.rotationOffset) < 1e-6);

  // Con entradas + loop: true, sigue marcando loopable y el storyboard conserva los 4 cuadros de coreografía.
  const withEntrance: TemplateDocument = {
    ...base,
    layers: [bg, layer("text", "T", { text: "Hola", motion: { entrance: "fadeUp", idle: "float" } })],
    motion: { loop: true, holdSeconds: 2 },
  };
  const { summary: sEnt, samples } = planDocumentMotionStoryboard(withEntrance);
  assert.equal(sEnt.loopable, true);
  assert.match(samples[0].label, /Inicio$/);

  // Receta normaliza alias `buclePerfecto` / `bucle`.
  const recipe: Record<string, unknown> = { motion: { bucle: "true", feel: "suave" } };
  foldDocumentMotion(recipe);
  assert.equal((recipe.motion as Record<string, unknown>).loop, true);
});

test("Fase 13 Lote 4 · exportación un clip por lámina genera nombres limpios y planifica cada lámina sin transiciones", () => {
  assert.equal(slideClipFileName(0, 9, "01 Portada — Qroma en movimiento", "mp4"), "01-portada-qroma-en-movimiento.mp4");
  assert.equal(slideClipFileName(8, 9, "Cierre QR", "gif"), "09-cierre-qr.gif");
  assert.equal(seriesClipsZipFileName("Qroma en movimiento", "mp4"), "qroma-en-movimiento-clips-mp4.zip");

  const s1: TemplateDocument = {
    ...blank("01 Portada", 1080, 1350),
    layers: [
      blank("01 Portada", 1080, 1350).layers[0],
      layer("text", "T1", { text: "Hola", motion: { entrance: "fadeUp" } }),
    ],
  };
  const s2: TemplateDocument = {
    ...blank("02 Datos", 1080, 1350),
    layers: [
      blank("02 Datos", 1080, 1350).layers[0],
      layer("text", "T2", { text: "Datos", motion: { entrance: "popScale" } }),
    ],
  };

  const summary = planPerSlideMotionSummary([s1, s2], { format: "mp4", fps: 24, maxDimension: 720 });
  assert.equal(summary.clipCount, 2);
  assert.equal(summary.clipPlans.length, 2);
  assert.equal(summary.totalFrames, summary.clipPlans[0].frames.length + summary.clipPlans[1].frames.length);
  // Cada clip individual no lleva transiciones entre láminas.
  assert.equal(summary.clipPlans.every((p) => p.frames.every((f) => f.transition === undefined)), true);
});
