import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import {
  assessMotionExportWeight,
  motionExportQuickPresets,
  planMotionExportTimeline,
  recommendedWebmBitrate,
  resolveQuickExportPreset,
} from "../../src/editor/exportMotion";
import { blank, layer, type TemplateDocument } from "../../src/editor/model";
import {
  recommendedAudioBitrate,
  recommendedVideoBitrate,
  resolveMotionVideoQuality,
} from "../../src/editor/motionVideoQuality";

test("Fase 13.2 Lote 2 · motionVideoQuality escala bitrate de video y audio y mantiene paridad en estandar", () => {
  // 1. En `estandar` conserva la curva histórica exacta (`0.16 bpp` en WebM, `×1.25` en MP4, 128 kbps audio).
  const webmStd = recommendedVideoBitrate(864, 1080, 30, "webm", "estandar");
  const mp4Std = recommendedVideoBitrate(864, 1080, 30, "mp4", "estandar");
  assert.equal(webmStd, recommendedWebmBitrate(864, 1080, 30));
  assert.equal(mp4Std, Math.min(10_000_000, Math.round(webmStd * 1.25)));
  assert.equal(recommendedAudioBitrate("estandar"), 128_000);

  // 2. En `ligera` reduce notablemente video (~45 % de la base) y audio (96 kbps) para compartir ligero.
  const webmLight = recommendedVideoBitrate(864, 1080, 30, "webm", "ligera");
  const mp4Light = recommendedVideoBitrate(864, 1080, 30, "mp4", "ligera");
  assert.ok(webmLight < webmStd * 0.55, `WebM ligero (${webmLight}) debe bajar casi a la mitad de estándar (${webmStd})`);
  assert.ok(mp4Light < mp4Std * 0.55, `MP4 ligero (${mp4Light}) debe bajar casi a la mitad de estándar (${mp4Std})`);
  assert.equal(recommendedAudioBitrate("ligera"), 96_000);

  // 3. En `alta` eleva el techo respetando los límites seguros y usa audio a 160 kbps.
  const mp4High = recommendedVideoBitrate(864, 1080, 30, "mp4", "alta");
  assert.ok(mp4High > mp4Std);
  assert.ok(mp4High <= 14_000_000);
  assert.equal(recommendedAudioBitrate("alta"), 160_000);

  // 4. Normalización y validación de alias.
  assert.equal(resolveMotionVideoQuality(undefined, "mp4"), undefined);
  assert.equal(resolveMotionVideoQuality("ligero", "mp4"), "ligera");
  assert.equal(resolveMotionVideoQuality("estándar", "webm"), "estandar");
  assert.equal(resolveMotionVideoQuality("ALTA", "mp4"), "alta");
  assert.throws(() => resolveMotionVideoQuality("ligera", "gif"), /mp4 o webm/i);
  assert.throws(() => resolveMotionVideoQuality("ultra", "mp4"), /calidadVideo inválida/i);
});

test("Fase 13.2 Lote 2 · atajo WhatsApp ligero, estimador de peso y validación temprana en CLI/MCP", () => {
  // 1. El preset `whatsapp` configura MP4 · 24 fps · 720 px · calidad `ligera`.
  const whatsapp = motionExportQuickPresets.find((preset) => preset.id === "whatsapp")!;
  const resolved = resolveQuickExportPreset(whatsapp, { mp4Supported: true, webmSupported: true });
  assert.deepEqual(resolved, { format: "mp4", fps: 24, maxDimension: 720, videoQuality: "ligera" });

  // 2. El estimador refleja el ahorro real en MB al bajar a `ligera` y al usar 720 px / 24 fps.
  const base = blank("Carrusel largo", 1080, 1350);
  const slide: TemplateDocument = {
    ...base,
    motion: { holdSeconds: 10 },
    layers: [...base.layers, layer("text", "Titular", { text: "Demo", motion: { entrance: "fadeUp", step: 0 } })],
  };
  const docs = Array.from({ length: 9 }, (_, i) => ({ ...slide, id: `s-${i}`, name: `Lámina ${i + 1}` }));
  const planStd = planMotionExportTimeline(docs, { format: "mp4", fps: 30, maxDimension: 1080 });
  const planWa = planMotionExportTimeline(docs, { format: "mp4", fps: 24, maxDimension: 720 });
  const mbStd = assessMotionExportWeight(planStd, true, "estandar").estimatedMb;
  const mbStdLight = assessMotionExportWeight(planStd, true, "ligera").estimatedMb;
  const mbWaLight = assessMotionExportWeight(planWa, true, "ligera").estimatedMb;
  assert.ok(mbStdLight < mbStd * 0.6, `Calidad ligera (${mbStdLight} MB) debe bajar claramente frente a estándar (${mbStd} MB)`);
  assert.ok(mbWaLight < 16, `Atajo WhatsApp ligero (${mbWaLight} MB) debe quedar por debajo de 16 MB para ~100 s`);

  // 3. Validación temprana en Node (sin arrancar Chromium): rechaza `calidadVideo` en GIF, PDF o valores desconocidos.
  const probe = execFileSync(
    process.execPath,
    [
      "--experimental-strip-types",
      "--input-type=module",
      "-e",
      `
        import { writeComposition } from "./scripts/qroma-render.mjs";
        import { composeSeriesWithDeck, exportDeckFromQromaFiles } from "./scripts/qroma-deck.mjs";
        const grab = async (fn) => { try { await fn(); return ""; } catch (e) { return e.message; } };
        const out = {
          gifSingle: await grab(() => writeComposition({}, { motionFormat: "gif", motionVideoQuality: "ligera" })),
          badSingle: await grab(() => writeComposition({}, { motionFormat: "mp4", motionVideoQuality: "extrema" })),
          gifSeries: await grab(() => composeSeriesWithDeck({ slides: [{}, {}] }, { motionFormat: "gif", motionVideoQuality: "ligera" })),
          pdfDeck: await grab(() => exportDeckFromQromaFiles({ directory: "/tmp", format: "pdf", videoQuality: "ligera" })),
        };
        console.log(JSON.stringify(out));
      `,
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  const errs = JSON.parse(probe.trim()) as Record<string, string>;
  assert.match(errs.gifSingle, /mp4 o webm/i);
  assert.match(errs.badSingle, /calidadVideo inválida/i);
  assert.match(errs.gifSeries, /mp4 o webm/i);
  assert.match(errs.pdfDeck, /calidadVideo/i);
});
