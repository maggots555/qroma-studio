import assert from "node:assert/strict";
import test from "node:test";
import { evaluateLayerMotion, summarizeDocumentMotion } from "../../src/editor/layerMotion";
import { blank, documentSchema, layer, type TemplateDocument } from "../../src/editor/model";
import { adaptMotionForLayer } from "../../src/editor/motionClipboard";
import { resolveEmphasisWindowMs } from "../../src/editor/motionEmphasis";
import { buildMotionTimelineTracks } from "../../src/editor/motionTimelinePlan";
import { foldMotionFields } from "../../src/editor/recipeMotionFields";

test("Fase 13 Lote 2 · emphasis aplica un único gesto puntual tras entrar y vuelve a reposo exacto", () => {
  const qr = layer("graphic", "QR", {
    style: "qrCode",
    text: "https://example.com",
    motion: { entrance: "fadeUp", step: 0, emphasis: "pop", emphasisStep: 6 },
  });

  // Antes de la ventana de énfasis (t = 650 ms, ya terminó la entrada de 528 ms) está en reposo exacto.
  const win = resolveEmphasisWindowMs("pop", 6, 528, 1);
  assert.ok(win && win.startMs > 650);
  const before = evaluateLayerMotion(qr, 650);
  assert.equal(before.scale, 1);
  assert.equal(before.opacityFactor, 1);

  // Durante el énfasis (pico ~30 % en pop) escala claramente por encima de 1.
  const during = evaluateLayerMotion(qr, win.startMs + win.durationMs * 0.3);
  assert.ok(during.scale > 1.07, `se esperaba scale > 1.07 durante pop, llegó ${during.scale}`);

  // Después de la ventana de énfasis regresa exactamente a 1 (no se queda latiendo).
  const after = evaluateLayerMotion(qr, win.endMs + 100);
  assert.equal(after.scale, 1);
  assert.equal(after.rotationOffset, 0);
  assert.equal(after.opacityFactor, 1);

  // Si emphasisStep cae antes de terminar la entrada (step 0), espera automáticamente tras la entrada.
  const autoDelay = resolveEmphasisWindowMs("pulse", 0, 528, 1);
  assert.ok(autoDelay && autoDelay.startMs >= 528 + 120);

  // Probar los otros 3 gestos: pulse, nudge y shimmer.
  const nudgeLayer = layer("text", "CTA", { text: "Clic", motion: { emphasis: "nudge", emphasisStep: 2 } });
  const nudgeWin = resolveEmphasisWindowMs("nudge", 2, 0, 1)!;
  const nudgeFrame = evaluateLayerMotion(nudgeLayer, nudgeWin.startMs + nudgeWin.durationMs * 0.25);
  assert.ok(nudgeFrame.scale > 1.01 && Math.abs(nudgeFrame.rotationOffset) > 0.5);

  const shimmerLayer = layer("text", "Brillo", { text: "Nuevo", motion: { emphasis: "shimmer", emphasisStep: 2 } });
  const shimmerWin = resolveEmphasisWindowMs("shimmer", 2, 0, 1)!;
  const shimmerMid = evaluateLayerMotion(shimmerLayer, shimmerWin.startMs + shimmerWin.durationMs * 0.5);
  assert.ok(shimmerMid.opacityFactor < 0.8 && shimmerMid.opacityFactor >= 0.7);
});

test("Fase 13 Lote 2 · summarizeDocumentMotion, contrato v1, receta, portapapeles y línea de tiempo integran emphasis", () => {
  const base = blank("Énfasis", 1080, 1350);
  const badge = layer("badge", "Distintivo", {
    text: "NUEVO",
    motion: { entrance: "fade", step: 0, emphasis: "pulse", emphasisStep: 8 },
  });
  const doc: TemplateDocument = { ...base, layers: [...base.layers, badge] };

  // 1. Validación Zod v1 acepta emphasis + emphasisStep y rechaza emphasisStep huérfano sin emphasis.
  assert.equal(documentSchema.safeParse(doc).success, true);
  const bad = layer("text", "Malo", { text: "X", motion: { entrance: "fade", emphasisStep: 4 } });
  assert.equal(documentSchema.safeParse({ ...base, layers: [...base.layers, bad] }).success, false);

  // 2. summarizeDocumentMotion extiende entranceEndMs para incluir el cierre del énfasis antes de holdMs.
  const summary = summarizeDocumentMotion(doc);
  assert.equal(summary.maxStep, 8);
  assert.ok(summary.entranceEndMs > 1800, `entranceEndMs debía incluir emphasisStep 8 + duración, llegó ${summary.entranceEndMs}`);
  assert.equal(summary.loopable, false);

  // 3. Línea de tiempo refleja la etiqueta ✦pulse@8 y el final extendido.
  const tracks = buildMotionTimelineTracks(doc, summary);
  assert.equal(tracks.length, 1);
  assert.ok(tracks[0].tags.includes("✦pulse@8"));
  assert.ok(tracks[0].entranceEndMs >= summary.entranceEndMs - 2);

  // 4. Receta normaliza alias en español (enfasis / pasoEnfasis) y limpia correctamente.
  const rawSet: Record<string, unknown> = { enfasis: "guino", pasoEnfasis: "5" };
  foldMotionFields(rawSet);
  assert.deepEqual(rawSet.motion, { emphasis: "nudge", emphasisStep: 5 });

  // 5. Portapapeles conserva emphasis y emphasisStep al pegar en otra capa.
  const targetPhoto = layer("photo", "Foto", { assetId: "studio-laptop" });
  const pasted = adaptMotionForLayer(badge.motion, targetPhoto);
  assert.equal(pasted?.emphasis, "pulse");
  assert.equal(pasted?.emphasisStep, 8);
});
