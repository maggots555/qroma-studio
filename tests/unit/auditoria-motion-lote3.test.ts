import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { synthesizeAmbientAudioPcm } from "../../src/editor/ambientAudioSynth";
import { layer } from "../../src/editor/model";
import { acceptsCountUp, acceptsTextReveal } from "../../src/editor/motionRules";
import { progressRingGeometry } from "../../src/editor/progressRingGeometry";
import { normalizeRecipe } from "../../src/editor/recipeShape";

test("Lote 3 · normalizeRecipe normaliza op: coreografía (con acento) y Choreograph (mayúsculas)", () => {
  const normalized = normalizeRecipe({
    name: "Alias coreografía",
    base: { type: "blank", width: 1080, height: 1080 },
    changes: [
      { op: "coreografía", preset: "Dinámico", conSalida: "true", speed: "1.2x" },
      { op: "Choreograph", preset: "Editorial" },
    ],
  }) as { changes: Array<Record<string, unknown>> };

  assert.equal(normalized.changes[0]!.op, "choreograph");
  assert.equal(normalized.changes[0]!.preset, "dinamico");
  assert.equal(normalized.changes[0]!.withExit, true);
  assert.equal(normalized.changes[0]!.speed, 1.2);
  assert.equal(normalized.changes[1]!.op, "choreograph");
  assert.equal(normalized.changes[1]!.preset, "editorial");
});

test("Lote 3 · acceptsTextReveal coincide con hasCurvedText (>= 0.5) y acceptsCountUp exige !assetId también en text", () => {
  assert.equal(acceptsTextReveal({ kind: "text", style: "plain", assetId: null, design: { textCurve: 0.4 } }), true);
  assert.equal(acceptsTextReveal({ kind: "text", style: "plain", assetId: null, design: { textCurve: 0.7 } }), false);
  assert.equal(acceptsTextReveal({ kind: "text", style: "plain", assetId: null, design: { textCurve: -0.5 } }), false);
  assert.equal(acceptsCountUp({ kind: "text", assetId: null }), true);
  assert.equal(acceptsCountUp({ kind: "text", assetId: "foto-1" }), false);
});

test("Lote 3 · progressRingGeometry conserva todos los chartDecimals cuando reveal llega a 1", () => {
  const ring = layer("graphic", "Anillo", {
    width: 320,
    height: 320,
    style: "progressRing",
    design: { progress: 68.54, chartDecimals: 2 },
  });
  const atRest = progressRingGeometry(ring, 1);
  assert.equal(atRest.centerText, "68.54%");
  const mid = progressRingGeometry(ring, 0.5);
  assert.notEqual(mid.centerText, "68.54%");
});

test("Lote 3 · ambientAudioSynth suaviza bordes de acorde sin saltos bruscos de amplitud", () => {
  // En `editorial`, los acordes cambian exactamente en t = 4.0 s (frame 192000 a 48 kHz).
  const pcm = synthesizeAmbientAudioPcm("editorial", 4500, { volume: 0.8, fadeInSeconds: 0.1, fadeOutSeconds: 0.1 });
  const left = pcm.channels[0]!;
  const boundaryFrame = 4 * 48000;
  // Salto máximo muestra a muestra en la ventana ±20 muestras alrededor del cambio de acorde debe ser mínimo.
  let maxDelta = 0;
  for (let i = boundaryFrame - 20; i < boundaryFrame + 20; i += 1) {
    maxDelta = Math.max(maxDelta, Math.abs(left[i]! - left[i - 1]!));
  }
  assert.ok(maxDelta < 0.02, `Salto excesivo en cambio de acorde: ${maxDelta}`);
});

test("Lote 3 · writeComposition valida temprano fps y ladoMaximoAnimacion en Node puro", () => {
  const out = execFileSync(
    process.execPath,
    [
      "--experimental-strip-types",
      "-e",
      `
        const { writeComposition } = await import("./scripts/qroma-render.mjs");
        let fpsErr = "";
        try {
          await writeComposition({ name: "X" }, { motionFormat: "mp4", motionFps: 99 });
        } catch (e) { fpsErr = e.message; }
        let dimErr = "";
        try {
          await writeComposition({ name: "X" }, { motionFormat: "mp4", motionMaxDimension: 5000 });
        } catch (e) { dimErr = e.message; }
        console.log(JSON.stringify({ fpsErr, dimErr }));
      `,
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  const { fpsErr, dimErr } = JSON.parse(out.trim()) as { fpsErr: string; dimErr: string };
  assert.match(fpsErr, /fps debe ser un entero entre 6 y 60/i);
  assert.match(dimErr, /ladoMaximoAnimacion debe ser un entero entre 240 y 1920/i);
});
