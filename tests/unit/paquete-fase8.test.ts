import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import {
  ambientAudioPresets,
  encodePcmToWavBytes,
  isAmbientAudioPreset,
  synthesizeAmbientAudioPcm,
} from "../../src/editor/ambientAudioSynth";
import { prepareAudioTrackPcm } from "../../src/editor/audioTrack";
import { motionExportQuickPresets, resolveQuickExportPreset } from "../../src/editor/exportMotion";
import { summarizeDocumentMotion } from "../../src/editor/layerMotion";
import { blank, documentSchema, layer } from "../../src/editor/model";
import { adaptMotionForLayer, copyLayerMotion, readCopiedLayerMotion } from "../../src/editor/motionClipboard";
import { motionKpiPreset, motionLaunchPreset } from "../../src/editor/motionPresets";
import { buildMotionTimelineTracks, stepFromTimelineDrag } from "../../src/editor/motionTimelinePlan";
import {
  buildMotionAudioSource,
  hasMotionAudioOptions,
  motionAudioOptionKeys,
  pickMotionAudioOptions,
  resolveMotionAudioInput,
  splitMotionAudioOptions,
} from "../../scripts/qroma-local-audio.mjs";

test("Fase 8 Lote 1: buildMotionTimelineTracks ordena por step, omite fondo/ocultas y calcula entrada y salida", () => {
  const base = blank("Timeline F8", 1080, 1350);
  const late = layer("badge", "CTA", {
    x: 100, y: 900, width: 320, height: 80, text: "Ver",
    motion: { entrance: "zoomIn", idle: "nudge", exit: "zoomOut", step: 3 },
  });
  const first = layer("text", "Titular", {
    x: 80, y: 100, width: 800, height: 140, text: "Hola",
    motion: { entrance: "blurIn", textReveal: "maskUp", step: 0 },
  });
  const hidden = layer("text", "Oculta", {
    x: 80, y: 300, width: 400, height: 60, text: "No se ve", visible: false,
    motion: { entrance: "fade", step: 1 },
  });
  const doc = { ...base, layers: [base.layers[0], late, first, hidden] };
  const summary = summarizeDocumentMotion(doc);
  const tracks = buildMotionTimelineTracks(doc, summary);

  assert.equal(tracks.length, 2);
  assert.equal(tracks[0]!.name, "Titular");
  assert.equal(tracks[0]!.step, 0);
  assert.equal(tracks[0]!.delayMs, 0);
  assert.equal(tracks[0]!.exitStartMs, null);
  assert.ok(tracks[0]!.tags.includes("blurIn") && tracks[0]!.tags.includes("maskUp"));

  assert.equal(tracks[1]!.name, "CTA");
  assert.equal(tracks[1]!.step, 3);
  assert.equal(tracks[1]!.delayMs, 462); // 3 * 154 ms
  assert.equal(tracks[1]!.hasContinuous, true);
  assert.ok(tracks[1]!.exitStartMs !== null && tracks[1]!.exitEndMs === summary.totalDurationMs);
});

test("Fase 8 Lote 1: stepFromTimelineDrag convierte desplazamiento horizontal a step acotado [0..20]", () => {
  // En una pista de 1000 px representando 3080 ms (ritmo 1×), 154 ms equivalen a 50 px = 1 paso.
  assert.equal(stepFromTimelineDrag(1, 100, 1000, 3080), 3);
  assert.equal(stepFromTimelineDrag(3, -50, 1000, 3080), 2);
  // Acotado a [0, 20].
  assert.equal(stepFromTimelineDrag(1, -500, 1000, 3080), 0);
  assert.equal(stepFromTimelineDrag(18, 500, 1000, 3080), 20);
  // Con ritmo 2×, cada step vale 77 ms (25 px en 1000 px/3080 ms), así que +50 px = +2 pasos.
  assert.equal(stepFromTimelineDrag(0, 50, 1000, 3080, { speed: 2 }), 2);
});

test("Fase 8 Lote 2: ambientAudioSynth genera PCM estéreo 48 kHz determinista y WAV válido para los 4 ambientes", async () => {
  for (const preset of ambientAudioPresets) {
    assert.equal(isAmbientAudioPreset(preset), true);
    const pcm = synthesizeAmbientAudioPcm(preset, 1500, { volume: 0.8, fadeInSeconds: 0.2, fadeOutSeconds: 0.3 });
    assert.equal(pcm.sampleRate, 48000);
    assert.equal(pcm.numberOfChannels, 2);
    assert.equal(pcm.totalFrames, 72000);
    // Verifica silencio al inicio (fadeIn) y energía real en el centro de la pista.
    assert.equal(pcm.channels[0]![0], 0);
    let peak = 0;
    for (let i = 20000; i < 40000; i += 10) peak = Math.max(peak, Math.abs(pcm.channels[0]![i]!));
    assert.ok(peak > 0.05 && peak <= 0.96, `pico esperado en ${preset}: ${peak}`);

    const wav = encodePcmToWavBytes(pcm);
    assert.equal(Buffer.from(wav.subarray(0, 4)).toString("ascii"), "RIFF");
    assert.equal(Buffer.from(wav.subarray(8, 12)).toString("ascii"), "WAVE");
    assert.equal(wav.byteLength, 44 + 72000 * 2 * 2);
  }

  // prepareAudioTrackPcm con preset funciona sin OfflineAudioContext (directo en Node y navegador).
  const prepared = await prepareAudioTrackPcm({ preset: "editorial", volume: 0.75 }, 1000);
  assert.equal(prepared.totalFrames, 48000);

  // resolveMotionAudioInput acepta audioPreset y rechaza combinarlo con audio local.
  const resolved = await resolveMotionAudioInput({ audioPreset: "tecnologia", audioVolume: 0.7, format: "mp4" });
  assert.deepEqual(resolved, { file: undefined, options: { preset: "tecnologia", volume: 0.7 } });
  await assert.rejects(
    () => resolveMotionAudioInput({ audioPath: "/tmp/a.wav", audioPreset: "calma", format: "mp4" }),
    /no ambos a la vez/i,
  );

  // Contrato centralizado de opciones de audio: todas las claves viajan juntas sin perder `audioPreset`.
  const sampleOptions = {
    format: "mp4",
    title: "Demo",
    audioPreset: "calma",
    audioVolume: 0.8,
    audioFadeIn: 0.4,
    audioFadeOut: 1.2,
    audioLoop: false,
  };
  assert.ok(motionAudioOptionKeys.includes("audioPreset"));
  assert.equal(hasMotionAudioOptions({}), false);
  assert.equal(hasMotionAudioOptions({ audioPreset: "calma" }), true);
  assert.deepEqual(pickMotionAudioOptions(sampleOptions), {
    audioPreset: "calma",
    audioVolume: 0.8,
    audioFadeIn: 0.4,
    audioFadeOut: 1.2,
    audioLoop: false,
  });
  const split = splitMotionAudioOptions(sampleOptions);
  assert.deepEqual(split.rest, { format: "mp4", title: "Demo" });
  assert.deepEqual(split.audioOptions, {
    audioPreset: "calma",
    audioVolume: 0.8,
    audioFadeIn: 0.4,
    audioFadeOut: 1.2,
    audioLoop: false,
  });
  assert.deepEqual(buildMotionAudioSource(undefined, resolved), { preset: "tecnologia", volume: 0.7 });
  assert.deepEqual(
    buildMotionAudioSource("https://qroma.local/audio", { options: { volume: 0.5, loop: true } }),
    { url: "https://qroma.local/audio", volume: 0.5, loop: true },
  );
  assert.equal(buildMotionAudioSource(undefined, undefined), undefined);

  // `exportDeckFromQromaFiles` en Node puro (sin loader de pruebas) propaga `audioPreset` en bloque y valida temprano.
  const deckProbe = execFileSync(
    process.execPath,
    [
      "--experimental-strip-types",
      "-e",
      `
        const { exportDeckFromQromaFiles } = await import("./scripts/qroma-deck.mjs");
        let pdfErr = "";
        try {
          await exportDeckFromQromaFiles({ files: ["/tmp/no.qroma"], format: "pdf", audioPreset: "editorial" });
        } catch (e) { pdfErr = e.message; }
        let conflictErr = "";
        try {
          await exportDeckFromQromaFiles({ files: ["/tmp/no.qroma"], format: "mp4", audioPath: "/tmp/a.wav", audioPreset: "calma" });
        } catch (e) { conflictErr = e.message; }
        console.log(JSON.stringify({ pdfErr, conflictErr }));
      `,
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  const { pdfErr, conflictErr } = JSON.parse(deckProbe.trim()) as { pdfErr: string; conflictErr: string };
  assert.match(pdfErr, /audioPreset.*mp4 o webm/i);
  assert.match(conflictErr, /no ambos a la vez/i);
});

test("Fase 8 Lote 3: motionExportQuickPresets y respaldo automático MP4 -> WebM -> GIF", () => {
  const reels = motionExportQuickPresets.find((p) => p.id === "reels")!;
  const whatsapp = motionExportQuickPresets.find((p) => p.id === "whatsapp")!;
  const gif = motionExportQuickPresets.find((p) => p.id === "gif")!;

  assert.deepEqual(resolveQuickExportPreset(reels, { mp4Supported: true, webmSupported: true }), { format: "mp4", fps: 30, maxDimension: 1080, videoQuality: "estandar" });
  assert.deepEqual(resolveQuickExportPreset(whatsapp, { mp4Supported: false, webmSupported: true }), { format: "webm", fps: 24, maxDimension: 720, videoQuality: "ligera" });
  assert.deepEqual(resolveQuickExportPreset(reels, { mp4Supported: false, webmSupported: false }), { format: "gif", fps: 15, maxDimension: 640 });
  assert.deepEqual(resolveQuickExportPreset(gif, { mp4Supported: true, webmSupported: true }), { format: "gif", fps: 15, maxDimension: 480 });
});

test("Fase 8 Lote 4: adaptMotionForLayer filtra campos incompatibles y plantillas animadas cumplen documentSchema", () => {
  const photoMotion = { entrance: "wipeUp" as const, camera: "zoomPan" as const, exit: "zoomOut" as const, step: 2, speed: 1.2 };
  copyLayerMotion(photoMotion);
  assert.deepEqual(readCopiedLayerMotion(), photoMotion);

  // Pegar animación de foto sobre un texto conserva entrance/exit/step/speed y descarta camera.
  const textTarget = layer("text", "T", { text: "Hola" });
  assert.deepEqual(adaptMotionForLayer(photoMotion, textTarget), {
    entrance: "wipeUp",
    exit: "zoomOut",
    step: 2,
    speed: 1.2,
  });

  // Pegar `idle: "marquee"` sobre un texto normal descarta `marquee` y devuelve undefined si no queda nada más.
  assert.equal(adaptMotionForLayer({ idle: "marquee" }, textTarget), undefined);

  // Ambas plantillas animadas cumplen estrictamente el contrato v1 y tienen animación activa.
  const launch = motionLaunchPreset();
  const kpi = motionKpiPreset();
  assert.equal(documentSchema.safeParse(launch).success, true);
  assert.equal(documentSchema.safeParse(kpi).success, true);
  assert.ok(summarizeDocumentMotion(launch).totalDurationMs > 2000);
  assert.ok(summarizeDocumentMotion(kpi).totalDurationMs > 2000);
});
