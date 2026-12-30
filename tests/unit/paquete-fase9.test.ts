import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import {
  applyStereoMicroReverb,
  applyWarmLowPass,
  applyWarmSoftLimiter,
} from "../../src/editor/ambientAudioDsp";
import { ambientAudioPresets, synthesizeAmbientAudioPcm } from "../../src/editor/ambientAudioSynth";
import { compactCatalogSchema } from "../../src/editor/compactCatalog";
import {
  cleanDocumentMotion,
  documentMotionSchema,
  motionFeels,
  normalizeMotionFeel,
  resolveDocumentFeel,
} from "../../src/editor/documentMotion";
import {
  assessMotionExportWeight,
  motionExportLimits,
  planMotionExportTimeline,
} from "../../src/editor/exportMotion";
import { evaluateLayerMotion, layerMotionDelayMs } from "../../src/editor/layerMotion";
import { blank, documentSchema, layer } from "../../src/editor/model";
import { easeTransitionProgress } from "../../src/editor/motionTransitions";
import { foldDocumentMotion } from "../../src/editor/recipeMotionFields";

test("Fase 9 Pilar 1 · MP4/WebM admite presentaciones largas (12 láminas × 7 s) y assessMotionExportWeight sugiere 24 fps", () => {
  // 12 láminas de 7 s = 84 s (2,520 cuadros a 30 fps): antes fallaba en 1,800; ahora pasa limpio.
  const slides = Array.from({ length: 12 }, (_, idx) => {
    const doc = blank(`Lámina ${idx + 1}`, 1080, 1350);
    doc.layers.push(layer("text", "T", { text: `Slide ${idx + 1}`, motion: { entrance: "fadeUp" } }));
    return { ...doc, series: { id: "larga", name: "Presentación larga", order: idx + 1, autoAdvanceSeconds: 7 } };
  });

  const plan30 = planMotionExportTimeline(slides, { format: "mp4", fps: 30, transition: "fade" });
  assert.equal(plan30.slideCount, 12);
  assert.equal(plan30.frames.length, 2520);
  assert.equal(motionExportLimits.maxFrames, 9000);

  const weight30 = assessMotionExportWeight(plan30, true);
  assert.equal(weight30.isLongClip, true);
  assert.equal(weight30.canSuggest24Fps, true);
  assert.ok(weight30.estimatedMb > 5);
  assert.ok(weight30.framesAt24Fps < plan30.frames.length);

  // Al bajar a 24 fps, `canSuggest24Fps` se apaga y ahorra ~20 % de cuadros.
  const plan24 = planMotionExportTimeline(slides, { format: "mp4", fps: 24, transition: "fade" });
  assert.equal(plan24.frames.length, 2016);
  const weight24 = assessMotionExportWeight(plan24, true);
  assert.equal(weight24.isLongClip, true);
  assert.equal(weight24.canSuggest24Fps, false);

  // GIF conserva su techo protector de 360 cuadros (buffers RGBA en RAM).
  assert.throws(
    () => planMotionExportTimeline(slides, { format: "gif", fps: 15 }),
    /máximo de 360 cuadros para GIF/i,
  );
});

test("Fase 9 Pilar 2 · ambientAudioDsp y ambientAudioSynth producen estéreo cálido, determinista y sin clics", () => {
  // Verifica las primitivas DSP en aislamiento.
  const l = new Float32Array([0.8, 0.9, -0.9, 1.8, 0, 0, 0, 0]);
  const r = new Float32Array([0.6, 0.7, -0.7, 1.5, 0, 0, 0, 0]);
  applyWarmLowPass(l, r, 48000, 1800, 0.15, 300);
  applyStereoMicroReverb(l, r, 48000, 0.25, 0.35);
  applyWarmSoftLimiter(l, 1.25);
  applyWarmSoftLimiter(r, 1.25);
  for (let i = 0; i < l.length; i += 1) {
    assert.ok(Number.isFinite(l[i]) && Math.abs(l[i]!) <= 0.96);
    assert.ok(Number.isFinite(r[i]) && Math.abs(r[i]!) <= 0.96);
  }

  // Todos los 4 presets son deterministas bit-a-bit, estéreo reales (L !== R) y sin clics en cambios de acorde.
  for (const preset of ambientAudioPresets) {
    const a = synthesizeAmbientAudioPcm(preset, 4500, { volume: 0.8, fadeInSeconds: 0.2, fadeOutSeconds: 0.2 });
    const b = synthesizeAmbientAudioPcm(preset, 4500, { volume: 0.8, fadeInSeconds: 0.2, fadeOutSeconds: 0.2 });
    assert.deepEqual(a.channels[0], b.channels[0]);
    assert.deepEqual(a.channels[1], b.channels[1]);

    let peak = 0;
    let stereoDiff = 0;
    for (let i = 20000; i < 160000; i += 4) {
      const sl = a.channels[0]![i]!;
      const sr = a.channels[1]![i]!;
      assert.ok(Number.isFinite(sl) && Number.isFinite(sr));
      peak = Math.max(peak, Math.abs(sl), Math.abs(sr));
      stereoDiff = Math.max(stereoDiff, Math.abs(sl - sr));
    }
    assert.ok(peak > 0.05 && peak <= 0.96, `pico fuera de rango en ${preset}: ${peak}`);
    assert.ok(stereoDiff > 0.005, `imagen estéreo esperada en ${preset}: ${stereoDiff}`);
  }
});

test("Fase 9 Pilar 3 · doc.motion.feel (suave/agil/elastico) cumple contrato v1, curvas, alias y catálogo compacto", () => {
  // Contrato y limpieza: `"suave"` es el defecto y se omite al limpiar; `"agil"` y `"elastico"` se conservan.
  assert.equal(resolveDocumentFeel(undefined), "suave");
  assert.equal(cleanDocumentMotion({ feel: "suave" }), undefined);
  assert.deepEqual(cleanDocumentMotion({ feel: "agil" }), { feel: "agil" });
  assert.deepEqual(cleanDocumentMotion({ feel: "elastico", speed: 1.2 }), { speed: 1.2, feel: "elastico" });

  const docElastico = { ...blank("Elástico", 1080, 1080), motion: { feel: "elastico" as const } };
  assert.equal(documentSchema.safeParse(docElastico).success, true);

  // Alias en español e inglés desde recetas (`foldDocumentMotion`).
  assert.equal(normalizeMotionFeel("Juguetón"), "elastico");
  assert.equal(normalizeMotionFeel("snappy"), "agil");
  assert.equal(normalizeMotionFeel("editorial"), "suave");
  const recipe: Record<string, unknown> = { name: "Test", motion: { caracter: "corporativo", speed: "1.1x" } };
  foldDocumentMotion(recipe);
  assert.deepEqual(recipe.motion, { feel: "agil", speed: 1.1 });

  // Diferencias reales de curvas y escalonamiento entre `suave`, `agil` y `elastico`.
  const popLayer = layer("badge", "CTA", { motion: { entrance: "popScale", step: 2 } });
  const delaySuave = layerMotionDelayMs(popLayer.motion, { feel: "suave" });
  const delayAgil = layerMotionDelayMs(popLayer.motion, { feel: "agil" });
  assert.ok(delayAgil < delaySuave, "El carácter ágil debe escalonar más cerrado");

  // En `popScale`: `agil` nunca rebasa 1.0 (sin rebote), `elastico` rebasa suavemente > 1.0 y asienta exacto en 1.0.
  let maxScaleAgil = 0;
  let maxScaleElastico = 0;
  for (let ms = 0; ms <= 600; ms += 15) {
    maxScaleAgil = Math.max(maxScaleAgil, evaluateLayerMotion({ ...popLayer, motion: { entrance: "popScale" } }, ms, { feel: "agil" }).scale);
    maxScaleElastico = Math.max(maxScaleElastico, evaluateLayerMotion({ ...popLayer, motion: { entrance: "popScale" } }, ms, { feel: "elastico" }).scale);
  }
  assert.ok(maxScaleAgil <= 1.0001, `agil no debe rebotar: ${maxScaleAgil}`);
  assert.ok(maxScaleElastico > 1.005, `elastico debe tener rebote sutil: ${maxScaleElastico}`);
  assert.equal(evaluateLayerMotion({ ...popLayer, motion: { entrance: "popScale" } }, 700, { feel: "elastico" }).scale, 1);

  // Transiciones reflejan el carácter `feel`.
  assert.ok(easeTransitionProgress(0.25, "agil") > easeTransitionProgress(0.25, "suave"));
  assert.equal(easeTransitionProgress(1, "elastico"), 1);

  // `compactCatalogSchema` expone automáticamente `motion.values.feel`.
  const schema = z.toJSONSchema(z.object({
    name: z.string(),
    base: z.discriminatedUnion("type", [z.object({ type: z.literal("blank"), width: z.number() })]),
    motion: documentMotionSchema.nullable().optional(),
    changes: z.array(z.object({ op: z.literal("edit"), layer: z.string(), set: z.object({}) })),
  })) as Record<string, unknown>;
  const compact = compactCatalogSchema(schema) as { motion?: { values?: Record<string, unknown> } };
  assert.deepEqual(compact.motion?.values?.feel, [...motionFeels]);
});
