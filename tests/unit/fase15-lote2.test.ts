import assert from "node:assert/strict";
import test from "node:test";
import { blank, layer } from "../../src/editor/model.ts";
import { createLayerGroup } from "../../src/editor/layerGroups.ts";
import { evaluateLayerMotion, summarizeDocumentMotion } from "../../src/editor/layerMotion.ts";
import { evaluateGroupMotion } from "../../src/editor/groupMotion.ts";
import { planMotionExportTimeline } from "../../src/editor/exportMotion.ts";
import { planPerSlideMotionSummary } from "../../src/editor/exportMotionClipsPlan.ts";
import { buildMotionTimelineTracks, stepFromTimelineDrag } from "../../src/editor/motionTimelinePlan.ts";
import { collectMotionSfxEvents } from "../../src/editor/motionSfxSynth.ts";
import { buildSeriesPreviewTimeline, resolveSeriesPreviewAt } from "../../src/editor/seriesPreviewPlan.ts";
import { computeTransitionGeometry } from "../../src/editor/motionTransitions.ts";
import { planMotionStoryboardTimes } from "../../src/editor/motionStoryboardPlan.ts";
import { readingHoldWarning } from "../../src/editor/motionReadingPace.ts";
import { buildAacAudioSpecificConfig, buildAacEsdsBox } from "../../src/editor/mp4AudioTrack.ts";
import { buildSelectionMotionPatches } from "../../src/editor/motionChoreography.ts";

test("Fase 15 Lote 2 · idle: nudge con doc.motion.loop: true cierra exactamente en fase sin corte", () => {
  const doc = blank("Bucle nudge", 1080, 1080);
  doc.motion = { loop: true };
  const badge = layer("badge", "Insignia", {
    x: 200, y: 200, width: 300, height: 100, text: "NUEVO",
    motion: { idle: "nudge" },
  });
  doc.layers.push(badge);
  const summary = summarizeDocumentMotion(doc);
  assert.equal(summary.loopable, true);
  assert.equal(summary.totalDurationMs, 2800);

  // Justo al cierre del ciclo (t = totalDurationMs) la fase vuelve a 0 (sin escala ni inclinación residual).
  const endPose = evaluateLayerMotion(badge, summary.totalDurationMs, doc.motion, summary.totalDurationMs);
  assert.equal(endPose.scale, 1);
  assert.equal(endPose.rotationOffset, 0);

  // También en grupos con idle: nudge + loop: true.
  const groupPose = evaluateGroupMotion({ idle: "nudge" }, summary.totalDurationMs, doc.motion, summary.totalDurationMs);
  assert.ok(groupPose);
  assert.equal(groupPose.scale, 1);
  assert.equal(groupPose.rotationOffset, 0);
});

test("Fase 15 Lote 2 · doc.motion.loop: true con exit no activa loopable y permite cerrar exit en opacidad 0", () => {
  const doc = blank("Loop con exit", 1080, 1080);
  doc.motion = { loop: true };
  doc.layers.push(layer("text", "Titular", {
    x: 80, y: 120, width: 800, height: 140, text: "Adiós",
    motion: { entrance: "fadeUp", idle: "float", exit: "fade" },
  }));
  const summary = summarizeDocumentMotion(doc);
  assert.equal(summary.loopable, false);

  const plan = planMotionExportTimeline([doc], { format: "gif", fps: 15 });
  const lastFrame = plan.frames[plan.frames.length - 1]!;
  assert.equal(lastFrame.slideTimeMs, lastFrame.slideDurationMs);
  const endPose = evaluateLayerMotion(doc.layers[1]!, lastFrame.slideTimeMs, doc.motion, lastFrame.slideDurationMs);
  assert.equal(endPose.opacityFactor, 0);
});

test("Fase 15 Lote 2 · emphasis sincroniza evaluateLayerMotion, motionTimelinePlan y motionSfxSynth", () => {
  // Caso 1: capa con step > 0 + emphasis sin entrada ni revelado.
  const doc = blank("Emphasis solo", 1080, 1080);
  const item = layer("text", "Destacado", {
    x: 100, y: 120, width: 500, height: 100, text: "98 %",
    motion: { step: 4, emphasis: "pulse", emphasisStep: 1 },
  });
  doc.layers.push(item);
  const summary = summarizeDocumentMotion(doc);
  const tracks = buildMotionTimelineTracks(doc, summary);
  assert.equal(tracks.length, 1);
  // La barra empieza donde arranca el énfasis (~154 ms), no en 0 ms ni en 736 ms.
  assert.ok(tracks[0]!.delayMs >= 140 && tracks[0]!.delayMs <= 170);
  const atMidEmphasis = evaluateLayerMotion(item, tracks[0]!.delayMs + 150, doc.motion, summary.totalDurationMs);
  assert.ok(atMidEmphasis.scale > 1.01, "evaluateLayerMotion debe activar pulse en la misma ventana que el timeline");

  // Caso 2: KPI con countUp + emphasis (sin entrance): el SFX de emphasis espera al final de countUp (836 ms).
  const kpiDoc = blank("KPI emphasis", 1080, 1080);
  kpiDoc.layers.push(layer("text", "Cifra", {
    x: 100, y: 200, width: 500, height: 120, text: "$1,250",
    motion: { countUp: true, emphasis: "pulse", emphasisStep: 0 },
  }));
  const kpiPlan = planMotionExportTimeline([kpiDoc], { format: "mp4", fps: 30 });
  const events = collectMotionSfxEvents([kpiDoc], kpiPlan);
  const emphasisEvent = events.find((ev) => ev.kind === "emphasis");
  assert.ok(emphasisEvent);
  // Debe disparar tras `dataRevealMs` (836 ms) + 120 ms = ~956 ms, no en ~120 ms.
  assert.ok(emphasisEvent.timeMs >= 900, `emphasis SFX disparó demasiado pronto: ${emphasisEvent.timeMs} ms`);
});

test("Fase 15 Lote 2 · planPerSlideMotionSummary admite series mixtas con láminas estáticas", () => {
  const staticCover = blank("01 Portada fija", 1080, 1080);
  staticCover.layers.push(layer("text", "Portada", { x: 80, y: 120, width: 600, height: 120, text: "Resumen" }));
  const animatedSlide = blank("02 Datos", 1080, 1080);
  animatedSlide.layers.push(layer("text", "Dato", {
    x: 80, y: 120, width: 600, height: 120, text: "42 %",
    motion: { entrance: "fadeUp", countUp: true },
  }));

  const summary = planPerSlideMotionSummary([staticCover, animatedSlide], { format: "mp4", fps: 30 });
  assert.equal(summary.clipCount, 2);
  assert.equal(summary.clipPlans[0]!.totalDurationMs, 2400);
  assert.ok(summary.clipPlans[1]!.totalDurationMs > 0);
});

test("Fase 15 Lote 2 · transiciones propagan feel (seriesPreviewPlan y fadeBlack) y timeline calibra arrastre con feel", () => {
  const s1 = blank("L1", 1080, 1080);
  const s2 = blank("L2", 1080, 1080);
  s2.motion = { feel: "agil" };
  s2.series = { id: "s", name: "Serie", order: 2, transition: "fadeBlack" };
  const timeline = buildSeriesPreviewTimeline([s1, s2], { transition: "fadeBlack" });
  const pos = resolveSeriesPreviewAt(timeline, timeline.segments[1]!.startMs + 100);
  assert.equal(pos.transition?.feel, "agil");

  const smoothGeom = computeTransitionGeometry("fadeBlack", 0.25, 1080, 1080, "suave");
  const agileGeom = computeTransitionGeometry("fadeBlack", 0.25, 1080, 1080, "agil");
  assert.notEqual(smoothGeom.blackOverlayAlpha, agileGeom.blackOverlayAlpha);

  // stepFromTimelineDrag respeta `staggerScale` de feel: agil (0.85) requiere menos desplazamiento para subir pasos.
  const stepSuave = stepFromTimelineDrag(0, 600, 1000, 4000, { feel: "suave" });
  const stepAgil = stepFromTimelineDrag(0, 600, 1000, 4000, { feel: "agil" });
  assert.ok(stepAgil > stepSuave, `Esperaba stepAgil (${stepAgil}) > stepSuave (${stepSuave})`);
});

test("Fase 15 Lote 2 · readingHoldWarning cubre group.motion, storyboard no inventa Salida y esds refleja bitrate", () => {
  // 1. Grupo animado con suficiente texto dispara MOTION_HOLD_TIGHT aunque animatedLayers === 0.
  const doc = blank("Solo grupo", 1080, 1080);
  doc.motion = { holdSeconds: 0.8 };
  const t1 = layer("text", "Párrafo", {
    x: 80, y: 120, width: 900, height: 300,
    text: "Uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte veintiuno veintidos veintitres veinticuatro",
  });
  const b1 = layer("badge", "Etiqueta", { x: 80, y: 40, width: 240, height: 60, text: "RESUMEN" });
  doc.layers.push(b1, t1);
  const { document: grouped } = createLayerGroup(doc, [b1.id, t1.id], "Bloque", { entrance: "fadeUp" });
  const warning = readingHoldWarning(grouped);
  assert.equal(warning?.code, "MOTION_HOLD_TIGHT");

  // 2. Storyboard con extraHoldMs (como autoAdvanceSeconds sin exit) no etiqueta el 4.º cuadro como "Salida".
  const summary = summarizeDocumentMotion(grouped);
  const samples = planMotionStoryboardTimes({
    ...summary,
    holdMs: summary.holdMs + 3000,
    totalDurationMs: summary.totalDurationMs + 3000,
  });
  assert.match(samples[3]!.label, /Final$/);
  assert.doesNotMatch(samples[3]!.label, /Salida/);

  // 3. buildAacEsdsBox escribe el bitrate real solicitado (ej. 96_000 para calidadVideo: ligera).
  const asc = buildAacAudioSpecificConfig(48000, 2);
  const esds = buildAacEsdsBox(asc, 96_000);
  const view = new DataView(esds.buffer, esds.byteOffset, esds.byteLength);
  let found96k = false;
  for (let i = 0; i <= esds.length - 4; i += 1) {
    if (view.getUint32(i, false) === 96_000) {
      found96k = true;
      break;
    }
  }
  assert.equal(found96k, true);

  // 4. buildSelectionMotionPatches filtra progressSync, cameraIntensity y emphasisStep en capas incompatibles.
  const plainText = layer("text", "Texto", { x: 40, y: 40, width: 300, height: 80, text: "Hola" });
  const patches = buildSelectionMotionPatches([plainText], {
    kind: "patch",
    patch: { entrance: "fadeUp", progressSync: "slide", cameraIntensity: "strong", emphasisStep: 2 },
  });
  assert.equal(patches.length, 1);
  assert.equal(patches[0]!.patch.motion?.progressSync, undefined);
  assert.equal(patches[0]!.patch.motion?.cameraIntensity, undefined);
  assert.equal(patches[0]!.patch.motion?.emphasisStep, undefined);
});
