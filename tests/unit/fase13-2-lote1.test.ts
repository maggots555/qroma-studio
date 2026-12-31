import assert from "node:assert/strict";
import test from "node:test";
import { synthesizeAmbientAudioPcm } from "../../src/editor/ambientAudioSynth";
import { blank, layer, type TemplateDocument } from "../../src/editor/model";
import { collectMotionSfxEvents } from "../../src/editor/motionSfxSynth";
import {
  buildSeriesPreviewAudioPcm,
  collectSeriesPreviewSfxEvents,
} from "../../src/editor/seriesPreviewAudio";
import { buildSeriesPreviewTimeline } from "../../src/editor/seriesPreviewPlan";

/** Construye una serie corta de 2 láminas con transición, golpe pop, KPI countUp y énfasis. */
function makePreviewSeries(): TemplateDocument[] {
  const slide1Base = blank("Lámina 1", 1080, 1350);
  const slide1: TemplateDocument = {
    ...slide1Base,
    motion: { holdSeconds: 2.5 },
    layers: [
      ...slide1Base.layers,
      layer("badge", "Insignia", {
        text: "NUEVO",
        motion: { entrance: "popScale", step: 1, emphasis: "pulse", emphasisStep: 3 },
      }),
    ],
  };

  const slide2Base = blank("Lámina 2", 1080, 1350);
  const slide2: TemplateDocument = {
    ...slide2Base,
    series: { id: "serie-preview", name: "Demo", order: 2, transition: "push" },
    motion: { holdSeconds: 2.5 },
    layers: [
      ...slide2Base.layers,
      layer("text", "KPI", {
        text: "+185 %",
        motion: { entrance: "fadeUp", step: 1, countUp: true },
      }),
    ],
  };
  return [slide1, slide2];
}

/** Calcula energía RMS en una ventana `[startMs, endMs)` del canal izquierdo. */
function rmsWindow(samples: Float32Array, sampleRate: number, startMs: number, endMs: number): number {
  const lo = Math.max(0, Math.floor((startMs / 1000) * sampleRate));
  const hi = Math.min(samples.length, Math.floor((endMs / 1000) * sampleRate));
  if (hi <= lo) return 0;
  let sumSq = 0;
  for (let i = lo; i < hi; i += 1) sumSq += samples[i]! * samples[i]!;
  return Math.sqrt(sumSq / (hi - lo));
}

test("Fase 13.2 Lote 1 · buildSeriesPreviewAudioPcm soporta silencio, solo micro-SFX y música + auto-ducking", () => {
  const docs = makePreviewSeries();
  const timeline = buildSeriesPreviewTimeline(docs, { transition: "auto" });

  // 1. Sin música ni micro-SFX devuelve `null` (no reserva audio innecesario).
  assert.equal(buildSeriesPreviewAudioPcm(timeline, { audioPreset: "", audioSfx: "none" }), null);

  // 2. Solo micro-SFX (`audioPreset: ""`, `audioSfx: "pop"`): genera sonido en los eventos y silencio fuera.
  const sfxOnly = buildSeriesPreviewAudioPcm(timeline, { audioPreset: "", audioSfx: "pop" });
  assert.ok(sfxOnly);
  assert.equal(sfxOnly.numberOfChannels, 2);
  const events = collectSeriesPreviewSfxEvents(timeline);
  assert.ok(events.some((ev) => ev.kind === "transition"));
  assert.ok(events.some((ev) => ev.kind === "pop"));
  assert.ok(events.some((ev) => ev.kind === "kpi"));
  assert.ok(events.some((ev) => ev.kind === "emphasis"));

  const transitionEvent = events.find((ev) => ev.kind === "transition")!;
  const energyOnTransition = rmsWindow(sfxOnly.channels[0], sfxOnly.sampleRate, transitionEvent.timeMs, transitionEvent.timeMs + 180);
  assert.ok(energyOnTransition > 0.01, "El whoosh de transición debe sonar en modo solo SFX");
  // En los últimos 400 ms (sin eventos) el canal permanece en silencio exacto.
  const tailEnergy = rmsWindow(sfxOnly.channels[0], sfxOnly.sampleRate, timeline.totalDurationMs - 400, timeline.totalDurationMs);
  assert.equal(tailEnergy, 0);

  // 3. Música ambiental + micro-SFX aplica el mismo auto-ducking sidechain que la exportación MP4/WebM.
  const musicOnly = synthesizeAmbientAudioPcm("editorial", timeline.totalDurationMs, {
    volume: 0.72,
    fadeInSeconds: 0.35,
    fadeOutSeconds: 1.2,
  });
  const musicWithSfx = buildSeriesPreviewAudioPcm(timeline, { audioPreset: "editorial", audioSfx: "pop" });
  assert.ok(musicWithSfx);
  assert.equal(musicWithSfx.totalFrames, musicOnly.totalFrames);

  // En la ventana justo tras el cuerpo del whoosh (donde la música aún recupera desde el ducking),
  // la mezcla música+SFX tiene menor energía que la música sin ducking.
  const duckCheckStart = transitionEvent.timeMs + 140;
  const duckCheckEnd = transitionEvent.timeMs + 250;
  const rmsPlain = rmsWindow(musicOnly.channels[0], musicOnly.sampleRate, duckCheckStart, duckCheckEnd);
  const rmsDucked = rmsWindow(musicWithSfx.channels[0], musicWithSfx.sampleRate, duckCheckStart, duckCheckEnd);
  assert.ok(rmsDucked < rmsPlain, `Se esperaba auto-ducking activo en vista previa (${rmsDucked} < ${rmsPlain})`);

  // Ninguna muestra supera el techo de seguridad (±0.98).
  let peak = 0;
  for (let i = 0; i < musicWithSfx.totalFrames; i += 1) {
    const a = Math.abs(musicWithSfx.channels[0][i]!);
    if (a > peak) peak = a;
  }
  assert.ok(peak <= 0.98);
});

test("Fase 13.2 Lote 1 · collectSeriesPreviewSfxEvents coincide con collectMotionSfxEvents al cambiar ritmo o transición", () => {
  const docs = makePreviewSeries();
  const fastTimeline = buildSeriesPreviewTimeline(docs, { transition: "wipe", speedMultiplier: 1.5 });
  const previewEvents = collectSeriesPreviewSfxEvents(fastTimeline);
  const exportEvents = collectMotionSfxEvents(
    fastTimeline.segments.map((seg) => seg.doc),
    {
      totalDurationMs: fastTimeline.totalDurationMs,
      slides: fastTimeline.segments.map((seg, index) => ({
        index,
        durationMs: seg.durationMs,
        transition: seg.transition,
        animatedLayers: 1,
      })),
    },
  );
  assert.deepEqual(previewEvents, exportEvents);

  // Con transición `none`, el evento `transition` desaparece al instante en vista previa.
  const cutTimeline = buildSeriesPreviewTimeline(docs, { transition: "none" });
  const cutEvents = collectSeriesPreviewSfxEvents(cutTimeline);
  assert.equal(cutEvents.some((ev) => ev.kind === "transition"), false);
});
