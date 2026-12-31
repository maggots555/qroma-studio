import assert from "node:assert/strict";
import test from "node:test";
import { synthesizeAmbientAudioPcm } from "../../src/editor/ambientAudioSynth";
import { prepareAudioTrackPcm } from "../../src/editor/audioTrack";
import { planMotionExportTimeline } from "../../src/editor/exportMotion";
import { blank, layer, type TemplateDocument } from "../../src/editor/model";
import { collectMotionSfxEvents, mixMotionSfxIntoPcm } from "../../src/editor/motionSfxSynth";
import {
  buildMotionAudioSource,
  hasMotionAudioOptions,
  resolveMotionAudioInput,
} from "../../scripts/qroma-local-audio.mjs";

test("Fase 13 Lote 5 · collectMotionSfxEvents detecta transiciones, golpes pop, KPIs y énfasis sin saturar", () => {
  const s1: TemplateDocument = {
    ...blank("L1", 1080, 1350),
    layers: [
      blank("L1", 1080, 1350).layers[0],
      layer("text", "KPI", { text: "100 %", motion: { entrance: "fadeUp", step: 0, countUp: true } }),
      layer("badge", "Pop1", { text: "A", motion: { entrance: "popScale", step: 1 } }),
      layer("badge", "Pop2", { text: "B", motion: { entrance: "bounceIn", step: 1 } }), // mismo step -> deduplicado
      layer("graphic", "QR", {
        style: "qrCode",
        text: "https://example.com",
        motion: { entrance: "fade", step: 2, emphasis: "pulse", emphasisStep: 6 },
      }),
    ],
  };
  const s2: TemplateDocument = {
    ...blank("L2", 1080, 1350),
    layers: [
      blank("L2", 1080, 1350).layers[0],
      layer("graphic", "Barras", { style: "barChart", motion: { entrance: "fade", step: 0, dataReveal: true } }),
    ],
  };

  const plan = planMotionExportTimeline([s1, s2], { format: "mp4", fps: 24, maxDimension: 720, transition: "push" });
  const events = collectMotionSfxEvents([s1, s2], plan);

  // Debe contener las 4 familias: kpi, pop (deduplicado a 1 en step 1), emphasis y transition entre L1 y L2.
  const kinds = new Set(events.map((e) => e.kind));
  assert.ok(kinds.has("kpi"));
  assert.ok(kinds.has("pop"));
  assert.ok(kinds.has("emphasis"));
  assert.ok(kinds.has("transition"));
  assert.equal(events.filter((e) => e.kind === "pop").length, 1);

  // Síntesis sobre silencio (`sfx` solo) y mezclada sobre música `editorial` sin recortar ni NaN.
  const silentPcm = {
    sampleRate: 48000,
    numberOfChannels: 2,
    totalFrames: Math.round((plan.totalDurationMs / 1000) * 48000),
    channels: [
      new Float32Array(Math.round((plan.totalDurationMs / 1000) * 48000)),
      new Float32Array(Math.round((plan.totalDurationMs / 1000) * 48000)),
    ],
  };
  const sfxOnly = mixMotionSfxIntoPcm(silentPcm, events, "pop");
  let peak = 0;
  for (let i = 0; i < sfxOnly.channels[0].length; i += 1) {
    const v = Math.abs(sfxOnly.channels[0][i]!);
    assert.ok(Number.isFinite(v));
    if (v > peak) peak = v;
  }
  assert.ok(peak > 0.05 && peak <= 0.98, `pico esperado en (0.05, 0.98], llegó ${peak}`);

  // Mezcla sobre música generativa también se mantiene acotada y limpia.
  const music = synthesizeAmbientAudioPcm("editorial", plan.totalDurationMs, { volume: 0.78 });
  const mixed = mixMotionSfxIntoPcm(music, events, "sutil");
  assert.equal(mixed.totalFrames, music.totalFrames);
  let mixedPeak = 0;
  for (let i = 0; i < mixed.channels[0].length; i += 1) {
    const v = Math.abs(mixed.channels[0][i]!);
    if (v > mixedPeak) mixedPeak = v;
  }
  assert.ok(mixedPeak <= 0.98);
});

test("Fase 13 Lote 5 · prepareAudioTrackPcm y qroma-local-audio admiten audioSfx solo o con audioPreset", async () => {
  // Modo solo SFX sin música funciona en Node puro sin OfflineAudioContext.
  const pcmOnlySfx = await prepareAudioTrackPcm(
    { sfx: "sutil" },
    2000,
    [{ timeMs: 300, kind: "pop" }, { timeMs: 900, kind: "kpi" }],
  );
  assert.equal(pcmOnlySfx.sampleRate, 48000);
  assert.equal(pcmOnlySfx.channels.length, 2);

  // Validación CLI/MCP en qroma-local-audio.
  assert.equal(hasMotionAudioOptions({ audioSfx: "sutil" }), true);
  const resolvedSolo = await resolveMotionAudioInput({ audioSfx: "pop", format: "mp4" });
  assert.deepEqual(resolvedSolo?.options, { sfx: "pop" });
  assert.deepEqual(buildMotionAudioSource(undefined, resolvedSolo), { sfx: "pop" });

  const resolvedCombined = await resolveMotionAudioInput({ audioPreset: "editorial", audioSfx: "sutil", format: "mp4" });
  assert.deepEqual(resolvedCombined?.options, { preset: "editorial", sfx: "sutil" });

  await assert.rejects(
    () => resolveMotionAudioInput({ audioSfx: "sutil", format: "gif" }),
    /mp4 o webm/i,
  );
  await assert.rejects(
    () => resolveMotionAudioInput({ audioSfx: "desconocido", format: "mp4" }),
    /audioSfx/i,
  );
});
