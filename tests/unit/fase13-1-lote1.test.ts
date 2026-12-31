import assert from "node:assert/strict";
import test from "node:test";
import { computeSfxDuckEnvelope, mixMotionSfxIntoPcm } from "../../src/editor/motionSfxSynth";

/** Calcula la energía RMS de un tramo PCM para medir atenuación real sin depender de fases. */
function segmentRms(samples: Float32Array, startFrame: number, endFrame: number): number {
  let sumSq = 0;
  const len = Math.max(1, endFrame - startFrame);
  for (let i = startFrame; i < endFrame; i += 1) {
    const v = samples[i] ?? 0;
    sumSq += v * v;
  }
  return Math.sqrt(sumSq / len);
}

test("Fase 13.1 Lote 1 · computeSfxDuckEnvelope atenúa suavemente durante el SFX y recupera sin clics ni bombeo", () => {
  const sr = 48000;
  const totalFrames = sr * 2; // 2 segundos
  const events = [{ timeMs: 800, kind: "transition" as const }];

  const envSutil = computeSfxDuckEnvelope(totalFrames, sr, events, "sutil");
  const envPop = computeSfxDuckEnvelope(totalFrames, sr, events, "pop");

  // Antes del ataque (t = 0.2 s) la música está intacta al 100 %.
  assert.equal(envSutil[Math.round(0.2 * sr)], 1);
  assert.equal(envPop[Math.round(0.2 * sr)], 1);

  // Durante el cuerpo del whoosh (t = 0.9 s) baja a ~0.56 en sutil y ~0.36 en pop.
  const midIdx = Math.round(0.9 * sr);
  assert.ok(Math.abs(envSutil[midIdx]! - 0.56) < 0.01);
  assert.ok(Math.abs(envPop[midIdx]! - 0.36) < 0.01);

  // Después de la recuperación (t = 1.5 s) vuelve exactamente a 1.0.
  assert.equal(envSutil[Math.round(1.5 * sr)], 1);
  assert.equal(envPop[Math.round(1.5 * sr)], 1);

  // Comprobar continuidad muestra a muestra (sin saltos bruscos que generen clics audibles).
  let maxDelta = 0;
  for (let i = 1; i < envPop.length; i += 1) {
    const d = Math.abs(envPop[i]! - envPop[i - 1]!);
    if (d > maxDelta) maxDelta = d;
  }
  assert.ok(maxDelta < 0.005, `el cambio máximo entre muestras debe ser suave (< 0.005), llegó ${maxDelta}`);

  // Dos eventos muy cercanos mantienen el piso sin rebotar hacia arriba en medio.
  const pairEnv = computeSfxDuckEnvelope(totalFrames, sr, [
    { timeMs: 600, kind: "pop" },
    { timeMs: 700, kind: "kpi" },
  ], "pop");
  assert.ok(pairEnv[Math.round(0.69 * sr)]! < 0.5);
});

test("Fase 13.1 Lote 1 · mixMotionSfxIntoPcm baja la música real bajo el micro-SFX y respeta el techo sin saturación", () => {
  const sr = 48000;
  const totalFrames = sr * 2;
  // Tono constante simulando una base musical estable de 220 Hz a amplitud 0.5.
  const left = new Float32Array(totalFrames);
  const right = new Float32Array(totalFrames);
  for (let i = 0; i < totalFrames; i += 1) {
    const sample = Math.sin((2 * Math.PI * 220 * i) / sr) * 0.5;
    left[i] = sample;
    right[i] = sample;
  }
  const basePcm = { sampleRate: sr, numberOfChannels: 2, totalFrames, channels: [left, right] };

  // Evento `pop` en t = 1000 ms (85 ms de duración): justo en la cola de release (1110..1150 ms) el SFX ya murió
  // y la música sigue claramente atenuada respecto al tramo previo (200..400 ms).
  const mixed = mixMotionSfxIntoPcm(basePcm, [{ timeMs: 1000, kind: "pop" }], "pop");
  const rmsBefore = segmentRms(mixed.channels[0], Math.round(0.2 * sr), Math.round(0.4 * sr));
  const rmsDucked = segmentRms(mixed.channels[0], Math.round(1.1 * sr), Math.round(1.14 * sr));
  const rmsAfter = segmentRms(mixed.channels[0], Math.round(1.6 * sr), Math.round(1.8 * sr));

  assert.ok(rmsDucked < rmsBefore * 0.65, `la música debía atenuarse durante/tras el SFX (${rmsDucked} vs ${rmsBefore})`);
  assert.ok(Math.abs(rmsAfter - rmsBefore) < 0.01, `la música debía recuperarse tras el release (${rmsAfter} vs ${rmsBefore})`);

  // Verificar que nunca recorta ni produce NaN.
  for (let i = 0; i < totalFrames; i += 1) {
    assert.ok(Number.isFinite(mixed.channels[0][i]) && Math.abs(mixed.channels[0][i]!) <= 0.98);
  }
});
