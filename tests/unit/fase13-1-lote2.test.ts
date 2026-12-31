import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { sanitizeSchemaForGemini } from "../../src/editor/aiProviders";
import { layerMotionSchema, summarizeDocumentMotion } from "../../src/editor/layerMotion";
import { blank, documentSchema, layer, type TemplateDocument } from "../../src/editor/model";
import { adaptMotionForLayer } from "../../src/editor/motionClipboard";
import {
  acceptsProgressSync,
  applyLiveProgressBarMotion,
  resolveLiveProgressBarPercent,
} from "../../src/editor/motionProgressBar";
import { buildMotionTimelineTracks } from "../../src/editor/motionTimelinePlan";
import { progressBarGeometry } from "../../src/editor/progressBarGeometry";
import { foldMotionFields } from "../../src/editor/recipeMotionFields";

test("Fase 13.1 Lote 2 · progressSync en modo slide anima barra continua y solo el segmento activo en barras segmentadas", () => {
  // 1. Barra continua (`segments: 1`): llena linealmente de 0 % a 100 % durante la lámina.
  const continuous = layer("graphic", "Progreso continuo", {
    style: "progressBar",
    design: { segments: 1, progress: 100 },
    motion: { progressSync: "slide" },
  });
  assert.equal(resolveLiveProgressBarPercent(continuous, "slide", 0, 10000), 0);
  assert.equal(resolveLiveProgressBarPercent(continuous, "slide", 5000, 10000), 50);
  assert.equal(resolveLiveProgressBarPercent(continuous, "slide", 10000, 10000), 100);

  // En estado estático (`timeMs === undefined`) conserva el 100 % intacto para PNG y PDF.
  assert.equal(applyLiveProgressBarMotion(continuous, undefined, 10000), continuous);

  // 2. Barra segmentada estilo historias (9 segmentos, lámina 3 -> design.progress = 33.3 %).
  // Los segmentos 0 y 1 arrancan llenos al 100 %, y solo el segmento 2 (activo) corre de 0 % a 100 %.
  const storyBar = layer("graphic", "Barra historias", {
    style: "progressBar",
    width: 900,
    height: 16,
    design: { segments: 9, progress: 33.3, activeSegmentColor: "#f7c92b" },
    motion: { progressSync: "slide" },
  });

  const atStart = applyLiveProgressBarMotion(storyBar, 0, 10000);
  const geomStart = progressBarGeometry(atStart);
  assert.equal(geomStart.segmentBoxes[0].fraction, 1);
  assert.equal(geomStart.segmentBoxes[1].fraction, 1);
  assert.ok(geomStart.segmentBoxes[2].fraction < 0.01);

  const atHalf = applyLiveProgressBarMotion(storyBar, 5000, 10000);
  const geomHalf = progressBarGeometry(atHalf);
  assert.equal(geomHalf.segmentBoxes[0].fraction, 1);
  assert.equal(geomHalf.segmentBoxes[1].fraction, 1);
  assert.ok(Math.abs(geomHalf.segmentBoxes[2].fraction - 0.5) < 0.02);
  assert.equal(geomHalf.activeSegmentIndex, 2);

  const atEnd = applyLiveProgressBarMotion(storyBar, 10000, 10000);
  const geomEnd = progressBarGeometry(atEnd);
  assert.ok(Math.abs(geomEnd.segmentBoxes[2].fraction - 1) < 0.01);
  assert.equal(geomEnd.segmentBoxes[3].fraction, 0);

  // Lámina 1 de 9 (`11.1 %`): solo anima el segmento 0 de 0 a 1.
  const slide1Bar = { ...storyBar, design: { segments: 9, progress: 11.1 } };
  const s1Half = progressBarGeometry(applyLiveProgressBarMotion(slide1Bar, 5000, 10000));
  assert.ok(Math.abs(s1Half.segmentBoxes[0].fraction - 0.5) < 0.02);
  assert.equal(s1Half.segmentBoxes[1].fraction, 0);

  // Lámina 9 de 9 (`100 %`): segmentos 0..7 llenos, solo el 8 corre de 0 a 1.
  const slide9Bar = { ...storyBar, design: { segments: 9, progress: 100 } };
  const s9Half = progressBarGeometry(applyLiveProgressBarMotion(slide9Bar, 5000, 10000));
  assert.equal(s9Half.segmentBoxes[7].fraction, 1);
  assert.ok(Math.abs(s9Half.segmentBoxes[8].fraction - 0.5) < 0.02);

  // Barrido monotónico: el segmento activo nunca retrocede al pasar por enteros como 33 % en 9 segmentos.
  let prevFraction = -1;
  for (let i = 0; i <= 100; i += 1) {
    const geom = progressBarGeometry(applyLiveProgressBarMotion(storyBar, i * 100, 10000));
    const current = geom.segmentBoxes[2].fraction;
    assert.ok(current >= prevFraction - 1e-6, `El segmento activo retrocedió en paso ${i}: ${prevFraction} -> ${current}`);
    prevFraction = current;
  }
});

test("Fase 13.1 Lote 2 · progressSync series, contrato v1, receta, portapapeles, timeline y esquema Gemini", () => {
  const base = blank("Progreso serie", 1080, 1350);
  const bar = layer("graphic", "Progreso", {
    style: "progressBar",
    design: { segments: 1, progress: 100 },
    motion: { progressSync: "series" },
  });
  const doc: TemplateDocument = { ...base, layers: [...base.layers, bar] };

  // 1. Modo series usa seriesProgress (0..1) del video completo y respalda en slide cuando no llega.
  assert.equal(resolveLiveProgressBarPercent(bar, "series", 2000, 10000, 0.42), 42);
  assert.equal(resolveLiveProgressBarPercent(bar, "series", 2000, 10000, undefined), 20);

  // 2. Validación Zod v1: acepta en progressBar y rechaza en text o barChart.
  assert.equal(acceptsProgressSync(bar), true);
  assert.equal(documentSchema.safeParse(doc).success, true);

  const badText = layer("text", "Texto", { text: "Hola", motion: { progressSync: "slide" } });
  assert.equal(documentSchema.safeParse({ ...base, layers: [...base.layers, badText] }).success, false);

  const badChart = layer("graphic", "Barras", { style: "barChart", motion: { progressSync: "slide" } });
  assert.equal(documentSchema.safeParse({ ...base, layers: [...base.layers, badChart] }).success, false);

  // 3. Reloj y línea de tiempo reconocen progressSync como capa animada continua.
  const summary = summarizeDocumentMotion(doc);
  assert.equal(summary.animatedLayers, 1);
  assert.ok(summary.totalDurationMs >= 2400);
  const tracks = buildMotionTimelineTracks(doc, summary);
  assert.equal(tracks[0].hasContinuous, true);
  assert.ok(tracks[0].tags.includes("⏱series"));

  // 4. Portapapeles descarta progressSync al pegar sobre una capa que no es progressBar.
  const pasted = adaptMotionForLayer({ entrance: "fade", progressSync: "slide" }, badText);
  assert.deepEqual(pasted, { entrance: "fade" });

  // 5. Receta normaliza alias (`progresoVivo`, `timelineProgress`, `"historia"`, `"video"`).
  const rawSet: Record<string, unknown> = { progresoVivo: "historia" };
  foldMotionFields(rawSet);
  assert.deepEqual(rawSet.motion, { progressSync: "slide" });

  const rawSeries: Record<string, unknown> = { motion: { timelineProgress: "video" } };
  foldMotionFields(rawSeries);
  assert.deepEqual(rawSeries.motion, { progressSync: "series" });

  // 6. Esquema compatible con Gemini (sin números en enum).
  const cleaned = sanitizeSchemaForGemini(z.toJSONSchema(layerMotionSchema) as Record<string, unknown>);
  assert.ok(cleaned);
});
