import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { sanitizeSchemaForGemini } from "../../src/editor/aiProviders";
import { warningsOnlyMeasurementReport } from "../../src/editor/compactMeasurement";
import { patchConnectorStyle } from "../../src/editor/connectorStylePatch";
import { resolveRecipeMotion } from "../../src/editor/recipeMotionFields";
import {
  applyExportSpeedMultiplier,
  cleanDocumentMotion,
  documentWithMotion,
  rememberDocumentMotion,
} from "../../src/editor/documentMotion.ts";
import { expandSeriesRecipe } from "../../src/editor/seriesComposition.ts";
import { mergeRemasteredSlideMetadata } from "../../src/editor/agentSeriesArchives.ts";
import { buildSeriesArchiveUrlMap, collectSeriesArchivePaths, resolveSlideArchiveUrl } from "../../scripts/qroma-series-archives.mjs";
import { foldDocumentMotion, foldMotionFields } from "../../src/editor/recipeMotionFields.ts";
import { formatCountUpText, hasCountableNumber } from "../../src/editor/motionCountUp.ts";
import { applyChoreographChange, buildChoreographyPatches, normalizeChoreographChange } from "../../src/editor/motionChoreography.ts";
import { projectWordTextCountUp, type WordTextLayoutResult } from "../../src/editor/wordTextCountUp.ts";
import {
  documentHasAmbientBackground,
  evaluateAmbientBackground,
  supportsAmbientBackgroundStyle,
} from "../../src/editor/ambientBackgroundMotion.ts";
import { applyPhotoCameraMotion } from "../../src/editor/photoCameraMotion.ts";
import { decorationRevealFraction, lineRevealState, wordRevealState } from "../../src/editor/wordTextReveal.ts";
import {
  acceptsCamera,
  acceptsCountUp,
  acceptsDataReveal,
  acceptsDrawStroke,
  acceptsLayerMotion,
  acceptsTextReveal,
  cleanLayerMotion,
  documentHasMotion,
  evaluateLayerMotion,
  layerMotionDelayMs,
  layerMotionSchema,
  motionAmplitudes,
  motionTiming,
  neutralLayerMotionFrame,
  patchLayerMotion,
  sanitizeInheritedMotion,
  summarizeDocumentMotion,
} from "../../src/editor/layerMotion";
import { blank, documentSchema, layer } from "../../src/editor/model";
import { motionGroupTransform, slicePolylineByFraction, staggeredItemReveal } from "../../src/editor/motionGeometry";
import { measuredDocumentMotion, motionWarnings, summarizeSeriesMotion } from "../../src/editor/motionWarnings";
import { donutChartGeometry } from "../../src/editor/donutChartGeometry";
import { progressBarGeometry } from "../../src/editor/progressBarGeometry";
import { progressRingGeometry } from "../../src/editor/progressRingGeometry";
import { ratingStarsGeometry } from "../../src/editor/ratingStarsGeometry";
import { normalizeRecipe } from "../../src/editor/recipeShape";

/** Comprueba recursivamente que ningún nodo de un esquema Gemini tenga números en `enum`. */
function hasNumericEnum(node: unknown): boolean {
  if (!node || typeof node !== "object") return false;
  if (Array.isArray(node)) return node.some(hasNumericEnum);
  const record = node as Record<string, unknown>;
  if (Array.isArray(record.enum) && record.enum.some((entry) => typeof entry === "number")) {
    return true;
  }
  return Object.values(record).some(hasNumericEnum);
}

test("layerMotionSchema acepta valores declarativos y su traducción a Gemini no lleva números en enum", () => {
  const valid = layerMotionSchema.parse({
    entrance: "fadeUp",
    step: 3,
    dataReveal: true,
    idle: "float",
  });
  assert.deepEqual(valid, { entrance: "fadeUp", step: 3, dataReveal: true, idle: "float" });

  // Rechaza pasos fuera de rango o decimales.
  assert.equal(layerMotionSchema.safeParse({ step: -1 }).success, false);
  assert.equal(layerMotionSchema.safeParse({ step: 21 }).success, false);
  assert.equal(layerMotionSchema.safeParse({ step: 1.5 }).success, false);

  // Verifica la regla estricta de Gemini: ningún número dentro de `enum`.
  const jsonSchema = z.toJSONSchema(layerMotionSchema);
  const geminiSchema = sanitizeSchemaForGemini(jsonSchema);
  assert.equal(hasNumericEnum(geminiSchema), false);
});

test("reglas de compatibilidad semántica distinguen fondo, trazos y gráficas con datos", () => {
  const bg = layer("background", "Fondo");
  const card = layer("badge", "Tarjeta", { style: "badgeSquare" });
  const conn = layer("graphic", "Conector", { style: "connector" });
  const rule = layer("graphic", "Separador", { style: "ruleLine" });
  const ring = layer("graphic", "KPI", { style: "progressRing" });
  const bars = layer("graphic", "Barras", { style: "barChart" });
  const text = layer("text", "Título", { text: "Hola" });

  assert.equal(acceptsLayerMotion(bg), false);
  assert.equal(acceptsLayerMotion(card), true);
  assert.equal(acceptsDrawStroke(conn), true);
  assert.equal(acceptsDrawStroke(rule), true);
  assert.equal(acceptsDrawStroke(card), false);
  assert.equal(acceptsDataReveal(ring), true);
  assert.equal(acceptsDataReveal(bars), true);
  assert.equal(acceptsDataReveal(text), false);
});

test("evaluateLayerMotion devuelve estado neutro en reposo (timeMs = undefined) y anima de forma determinista", () => {
  const card = layer("badge", "Tarjeta", {
    motion: { entrance: "fadeUp", step: 2 },
  });

  // Sin reloj activo, el estado es exactamente neutro para proteger PNG y qroma_medir.
  assert.deepEqual(evaluateLayerMotion(card, undefined), neutralLayerMotionFrame);

  // Antes de su turno (step 2 = 280 ms), la tarjeta permanece oculta y desplazada 16 px abajo.
  const delay = layerMotionDelayMs(card.motion);
  assert.equal(delay, 2 * motionTiming.staggerMs);
  const before = evaluateLayerMotion(card, delay - 10);
  assert.equal(before.opacityFactor, 0);
  assert.equal(before.offsetY, motionAmplitudes.fadeUpPx);

  // A mitad de la entrada, la opacidad sube y el desplazamiento baja suavemente.
  const mid = evaluateLayerMotion(card, delay + motionTiming.entranceMs / 2);
  assert.ok(mid.opacityFactor > 0.5 && mid.opacityFactor < 1);
  assert.ok(mid.offsetY > 0 && mid.offsetY < motionAmplitudes.fadeUpPx);

  // Al terminar la entrada, asienta exactamente en el estado final.
  const settled = evaluateLayerMotion(card, delay + motionTiming.entranceMs);
  assert.equal(settled.opacityFactor, 1);
  assert.equal(settled.offsetY, 0);
  assert.equal(settled.scale, 1);
});

test("evaluateLayerMotion calcula popScale, drawStroke, dataReveal e idle sin saltos", () => {
  const badge = layer("badge", "Sello", { motion: { entrance: "popScale", step: 0 } });
  const atStart = evaluateLayerMotion(badge, 0);
  const atEnd = evaluateLayerMotion(badge, motionTiming.entranceMs);
  assert.equal(atStart.opacityFactor, 0);
  assert.equal(atStart.scale, motionAmplitudes.popScaleFrom);
  assert.equal(atEnd.opacityFactor, 1);
  assert.equal(atEnd.scale, 1);

  const line = layer("graphic", "Flecha", {
    style: "ruleLine",
    motion: { entrance: "drawStroke", step: 1 },
  });
  assert.equal(evaluateLayerMotion(line, 0).strokeRevealProgress, 0);
  assert.equal(evaluateLayerMotion(line, 0).opacityFactor, 0);
  const midLine = evaluateLayerMotion(line, motionTiming.staggerMs + motionTiming.drawStrokeMs / 2);
  assert.equal(midLine.opacityFactor, 1);
  assert.ok(midLine.strokeRevealProgress > 0.5 && midLine.strokeRevealProgress < 1);
  assert.equal(evaluateLayerMotion(line, motionTiming.staggerMs + motionTiming.drawStrokeMs).strokeRevealProgress, 1);

  const ring = layer("graphic", "Anillo", {
    style: "progressRing",
    motion: { entrance: "fade", dataReveal: true, step: 0 },
  });
  assert.equal(evaluateLayerMotion(ring, 0).dataRevealProgress, 0);
  const midRing = evaluateLayerMotion(ring, motionTiming.dataRevealMs / 2);
  assert.ok(midRing.dataRevealProgress > 0.5 && midRing.dataRevealProgress < 1);
  assert.equal(evaluateLayerMotion(ring, motionTiming.dataRevealMs).dataRevealProgress, 1);

  // En t = 0 un personaje con solo `idle: "float"` arranca exactamente en 0 px y oscila hasta ±3 px.
  const mascot = layer("photo", "Personaje", {
    assetId: "studio-garabato-ok",
    motion: { idle: "float" },
  });
  assert.equal(evaluateLayerMotion(mascot, 0).offsetY, 0);
  const quarterCycle = evaluateLayerMotion(mascot, motionTiming.idleCycleMs / 4);
  assert.ok(Math.abs(quarterCycle.offsetY + motionAmplitudes.idleFloatPx) < 1e-6);
  const fullCycle = evaluateLayerMotion(mascot, motionTiming.idleCycleMs);
  assert.ok(Math.abs(fullCycle.offsetY) < 1e-6);
});

test("summarizeDocumentMotion y patchLayerMotion limpian neutros y calculan duración consistente", () => {
  assert.equal(cleanLayerMotion({ entrance: "none", dataReveal: false, idle: "none", step: 0 }), undefined);
  assert.deepEqual(
    patchLayerMotion({ entrance: "fadeUp", step: 1 }, { step: 3 }),
    { entrance: "fadeUp", step: 3 },
  );
  assert.equal(patchLayerMotion({ entrance: "fadeUp", step: 1 }, null), undefined);

  const staticDoc = blank("Estático", 1080, 1350);
  assert.equal(documentHasMotion(staticDoc), false);
  assert.equal(summarizeDocumentMotion(staticDoc).totalDurationMs, 0);

  const animatedDoc = {
    ...staticDoc,
    layers: [
      ...staticDoc.layers,
      layer("badge", "Tarjeta 1", { motion: { entrance: "fadeUp", step: 1 } }),
      layer("graphic", "Anillo", { style: "progressRing", motion: { dataReveal: true, step: 2 } }),
      layer("text", "Oculto", { visible: false, text: "Borrador", motion: { entrance: "fade", step: 10 } }),
    ],
  };
  assert.equal(documentHasMotion(animatedDoc), true);
  const summary = summarizeDocumentMotion(animatedDoc);
  assert.equal(summary.animatedLayers, 2);
  assert.equal(summary.hiddenAnimatedLayers, 1);
  assert.equal(summary.maxStep, 2);
  assert.equal(summary.entranceEndMs, 2 * motionTiming.staggerMs + motionTiming.dataRevealMs);
  assert.equal(summary.loopable, false);
  assert.ok(summary.totalDurationMs >= motionTiming.minDurationMs);

  // Un documento donde solo hay `idle` queda marcado como ciclo continuo `loopable`.
  const idleOnlyDoc = {
    ...staticDoc,
    layers: [
      ...staticDoc.layers,
      layer("photo", "Garabato", { assetId: "studio-garabato-ok", motion: { idle: "pulse" } }),
    ],
  };
  const idleSummary = summarizeDocumentMotion(idleOnlyDoc);
  assert.equal(idleSummary.loopable, true);
  assert.equal(idleSummary.totalDurationMs, motionTiming.idleCycleMs);
});

test("normalizeRecipe traduce alias comunes de animación en inglés y español hacia layer.motion", () => {
  const normalized = normalizeRecipe({
    name: "Tarjeta animada",
    base: { type: "blank", width: 1080, height: 1350 },
    changes: [
      {
        op: "add",
        kind: "badge",
        name: "Tarjeta",
        set: {
          text: "Paso 1",
          entrance: "fade-up",
          order: "2",
          idle: "flotar",
        },
      },
      {
        op: "add",
        kind: "graphic",
        name: "KPI",
        set: {
          style: "progressRing",
          animation: { type: "pop-scale", stagger: 3, "data-reveal": "true" },
        },
      },
      {
        op: "edit",
        layer: "Tarjeta",
        set: { motion: null },
      },
    ],
  }) as { changes: Array<{ set?: Record<string, unknown> }> };

  assert.deepEqual(normalized.changes[0]?.set?.motion, {
    entrance: "fadeUp",
    step: 2,
    idle: "float",
  });
  assert.deepEqual(normalized.changes[1]?.set?.motion, {
    entrance: "popScale",
    step: 3,
    dataReveal: true,
  });
  assert.equal(normalized.changes[2]?.set?.motion, null);

  // Valida que un documento armado con motion válido pasa documentSchema v1 sin problemas.
  const doc = {
    ...blank("Animado", 1080, 1350),
    layers: [
      blank("Animado", 1080, 1350).layers[0],
      layer("graphic", "KPI", { style: "progressRing", motion: { entrance: "popScale", step: 1, dataReveal: true } }),
    ],
  };
  assert.equal(documentSchema.safeParse(doc).success, true);

  // cleanLayerMotion no deja `{ step: 2 }` huérfano cuando se apagan todos los efectos.
  assert.equal(cleanLayerMotion({ entrance: "none", step: 2 }), undefined);
});

test("normalizeRecipe, resolveRecipeMotion y patchConnectorStyle integran motion y limpian campos al cambiar estilo", () => {
  // 1. `design.motion` anidado por error se rescata a `set.motion` y normaliza alias.
  const normalized = normalizeRecipe({
    name: "Flujo completo",
    base: { type: "blank", width: 1080, height: 1350 },
    changes: [
      {
        op: "add",
        kind: "graphic",
        name: "Separador",
        set: {
          style: "ruleLine",
          design: { motion: { entrance: "draw-stroke", order: 2 } },
        },
      },
    ],
  }) as { changes: Array<{ set?: Record<string, unknown> }> };
  assert.deepEqual(normalized.changes[0]?.set?.motion, { entrance: "drawStroke", step: 2 });

  // 2. Edición parcial de step conserva entrance y dataReveal; `motion: null` limpia por completo.
  const ring = layer("graphic", "Anillo", {
    style: "progressRing",
    motion: { entrance: "fadeUp", step: 1, dataReveal: true },
  });
  const editedSet = resolveRecipeMotion(ring.motion, { motion: { step: 3 } });
  const updatedRing = patchConnectorStyle(ring, editedSet);
  assert.deepEqual(updatedRing.motion, { entrance: "fadeUp", step: 3, dataReveal: true });

  const clearedSet = resolveRecipeMotion(updatedRing.motion, { motion: null });
  const clearedRing = patchConnectorStyle(updatedRing, clearedSet);
  assert.equal(clearedRing.motion, undefined);

  // 3. Cambiar el estilo de `progressRing` a `star` limpia `dataReveal` automáticamente sin perder `fadeUp` ni `step`.
  const switchedRing = patchConnectorStyle(updatedRing, { style: "star" });
  assert.deepEqual(switchedRing.motion, { entrance: "fadeUp", step: 3 });
  assert.equal(documentSchema.safeParse({ ...blank("Cambio estilo", 1080, 1350), layers: [blank("Cambio estilo", 1080, 1350).layers[0], switchedRing] }).success, true);

  // 4. Cambiar `ruleLine` (con solo `drawStroke`) a `star` elimina `motion` completo sin dejar `{ step: 2 }` huérfano.
  const sep = layer("graphic", "Separador", {
    style: "ruleLine",
    motion: { entrance: "drawStroke", step: 2 },
  });
  const switchedLine = patchConnectorStyle(sep, { style: "star" });
  assert.equal(switchedLine.motion, undefined);

  // 5. Solicitudes explícitas inválidas siguen conservándose para que `documentSchema` las rechace con mensaje claro.
  const badBg = patchConnectorStyle(blank("Mal", 1080, 1080).layers[0], { motion: { entrance: "fade" } });
  assert.equal(documentSchema.safeParse({ ...blank("Mal", 1080, 1080), layers: [badBg] }).success, false);
  const badText = patchConnectorStyle(layer("text", "Título", { text: "X" }), { motion: { dataReveal: true } });
  assert.equal(documentSchema.safeParse({ ...blank("Mal", 1080, 1080), layers: [blank("Mal", 1080, 1080).layers[0], badText] }).success, false);
});

test("motionGeometry recorta polilíneas por longitud de arco, escalona gráficas y centra escala con rotación", () => {
  // Polilínea en L de 100 + 100 = 200 px: al 25 % llega a (50, 0), al 50 % a la esquina (100, 0) y al 75 % a (100, 50).
  const poly = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
  assert.deepEqual(slicePolylineByFraction(poly, 0), []);
  assert.deepEqual(slicePolylineByFraction(poly, 0.25), [{ x: 0, y: 0 }, { x: 50, y: 0 }]);
  assert.deepEqual(slicePolylineByFraction(poly, 0.5), [{ x: 0, y: 0 }, { x: 100, y: 0 }]);
  assert.deepEqual(slicePolylineByFraction(poly, 0.75), [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }]);
  assert.deepEqual(slicePolylineByFraction(poly, 1), poly);

  // Cascada de 4 elementos: el primero adelanta al último y en reveal = 1 todos llegan exactos a 1.
  const firstMid = staggeredItemReveal(0.4, 0, 4);
  const lastMid = staggeredItemReveal(0.4, 3, 4);
  assert.ok(firstMid > lastMid && firstMid > 0.5);
  assert.equal(staggeredItemReveal(1, 0, 4), 1);
  assert.equal(staggeredItemReveal(1, 3, 4), 1);

  // Escala centrada con rotación 90°: el pivote coincide exactamente con el centro proyectado de la caja.
  const rotated = { x: 200, y: 100, width: 100, height: 40, rotation: 90, opacity: 0.8 };
  const staticT = motionGroupTransform(rotated, { opacityFactor: 0.5, offsetX: 10, offsetY: 20, scale: 0.9 }, false, false);
  assert.deepEqual(staticT, { x: 200, y: 100, offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1, rotation: 90, opacity: 0.8 });

  const scaledT = motionGroupTransform(rotated, { opacityFactor: 0.5, offsetX: 0, offsetY: 12, scale: 0.94 }, true, false);
  // Con 90°, el centro local (50, 20) rota a (-20, 50) -> centro mundial (180, 150) + offsetY 12 = (180, 162).
  assert.ok(Math.abs(scaledT.x - 180) < 1e-6);
  assert.ok(Math.abs(scaledT.y - 162) < 1e-6);
  assert.equal(scaledT.offsetX, 50);
  assert.equal(scaledT.offsetY, 20);
  assert.equal(scaledT.scaleX, 0.94);
  assert.ok(Math.abs(scaledT.opacity - 0.4) < 1e-6);

  // `progressRingGeometry` y `progressBarGeometry` respetan `reveal` sin cambiar el tamaño tipográfico al contar.
  const ringLayer = layer("graphic", "Anillo", {
    style: "progressRing",
    width: 240,
    height: 240,
    design: { progress: 80 },
  });
  const ringFull = progressRingGeometry(ringLayer, 1);
  const ringHalf = progressRingGeometry(ringLayer, 0.5);
  assert.equal(ringHalf.progress, 40);
  assert.equal(ringHalf.centerText, "40%");
  assert.equal(ringHalf.centerFontSize, ringFull.centerFontSize);
  assert.ok(ringHalf.sweepDeg < ringFull.sweepDeg);

  const barLayer = layer("graphic", "Barra", {
    style: "progressBar",
    width: 400,
    height: 24,
    design: { progress: 60 },
  });
  const barFull = progressBarGeometry(barLayer, 1);
  const barHalf = progressBarGeometry(barLayer, 0.5);
  assert.equal(barHalf.progress, 30);
  assert.ok(Math.abs(barHalf.fillWidth - barFull.fillWidth / 2) < 0.01);
});

test("motionWarnings y measuredDocumentMotion informan coreografía sin ensuciar diseños estáticos", () => {
  const base = blank("Coreografía", 1080, 1350);
  assert.equal(measuredDocumentMotion(base), undefined);
  assert.deepEqual(motionWarnings(base), []);

  const unStaggered = {
    ...base,
    layers: [
      base.layers[0],
      layer("badge", "A", { motion: { entrance: "fadeUp" } }),
      layer("badge", "B", { motion: { entrance: "fadeUp" } }),
      layer("badge", "C", { motion: { entrance: "popScale" } }),
      layer("text", "Oculta", { visible: false, text: "Nota", motion: { entrance: "fade" } }),
    ],
  };
  const warns = motionWarnings(unStaggered);
  assert.ok(warns.some((w) => w.code === "MOTION_NO_STAGGER" && w.severity === "info" && w.count === 3));
  assert.ok(warns.some((w) => w.code === "MOTION_HIDDEN_LAYER" && w.layer === "Oculta"));
  const summary = measuredDocumentMotion(unStaggered);
  assert.equal(summary?.animatedLayers, 3);
  assert.equal(summary?.hiddenAnimatedLayers, 1);

  // `warningsOnlyMeasurementReport` conserva `motion` cuando existe y lo omite en diseños estáticos.
  const compactWithMotion = warningsOnlyMeasurementReport({
    name: "Animado", width: 1080, height: 1350, safeArea: null, layers: unStaggered.layers, warnings: warns, motion: summary,
  });
  assert.deepEqual(compactWithMotion.motion, summary);
  const compactStatic = warningsOnlyMeasurementReport({
    name: "Estático", width: 1080, height: 1350, safeArea: null, layers: base.layers, warnings: [],
  });
  assert.equal("motion" in compactStatic, false);
});

test("Fase 2 · dataReveal acepta los 14 estilos de gráficas/infografías y ratingStars/donut/stagger responden a reveal", () => {
  const supported = [
    "progressRing",
    "barChart",
    "progressBar",
    "funnelChart",
    "dumbbellChart",
    "donutChart",
    "sparkline",
    "groupedBar",
    "multiLine",
    "stackedBar",
    "waffleChart",
    "pictogramChart",
    "timeline",
    "ratingStars",
    "table",
  ] as const;
  for (const style of supported) {
    const item = layer("graphic", `Grafica ${style}`, { style, motion: { dataReveal: true, step: 1 } });
    assert.equal(acceptsDataReveal(item), true, `acceptsDataReveal debe aceptar ${style}`);
    const doc = { ...blank(`Test ${style}`, 1080, 1080), layers: [blank(`Test ${style}`, 1080, 1080).layers[0], item] };
    assert.equal(documentSchema.safeParse(doc).success, true, `documentSchema debe aceptar dataReveal en ${style}`);
  }

  // Las formas no numéricas siguen rechazando dataReveal explícito.
  for (const style of ["plain", "star", "circle"] as const) {
    const item = layer("graphic", `No ${style}`, { style, motion: { dataReveal: true } });
    assert.equal(acceptsDataReveal(item), false, `acceptsDataReveal debe rechazar ${style}`);
    const doc = { ...blank(`Bad ${style}`, 1080, 1080), layers: [blank(`Bad ${style}`, 1080, 1080).layers[0], item] };
    assert.equal(documentSchema.safeParse(doc).success, false, `documentSchema debe rechazar dataReveal en ${style}`);
  }

  // `ratingStarsGeometry` llena progresivamente de 0 a su calificación real (4.5/5 = 90 %).
  const starsLayer = layer("graphic", "Estrellas", { style: "ratingStars", width: 320, height: 64, design: { segments: 5, progress: 90 } });
  const starsStart = ratingStarsGeometry(starsLayer, 0);
  const starsMid = ratingStarsGeometry(starsLayer, 0.5);
  const starsFull = ratingStarsGeometry(starsLayer, 1);
  assert.equal(starsStart.stars.every((s) => s.fraction === 0), true);
  assert.ok(starsMid.stars[0].fraction === 1 && starsMid.stars[2].fraction > 0 && starsMid.stars[2].fraction < 1);
  assert.equal(starsFull.stars[4].fraction, 0.5);

  // `donutChartGeometry` expone `startAngleRad` consistente con `design.angle`.
  const donutLayer = layer("graphic", "Dona", { style: "donutChart", width: 400, height: 400, design: { angle: 90 } });
  assert.ok(Math.abs(donutChartGeometry(donutLayer).startAngleRad) < 1e-6);

  // `staggeredItemReveal` con `staggerSpan = 0.65` reparte la ola de 100 celdas manteniendo 0 y 1 exactos.
  assert.equal(staggeredItemReveal(0, 50, 100, 0.65), 0);
  assert.ok(staggeredItemReveal(0.5, 10, 100, 0.65) > staggeredItemReveal(0.5, 80, 100, 0.65));
  assert.equal(staggeredItemReveal(1, 99, 100, 0.65), 1);

  // `summarizeSeriesMotion` devuelve `undefined` si ninguna lámina tiene animación y agrega métricas en series mixtas.
  const staticSlide = blank("Portada", 1080, 1350);
  const animatedSlide = {
    ...blank("Datos", 1080, 1350),
    layers: [
      blank("Datos", 1080, 1350).layers[0],
      layer("graphic", "Dona", { style: "donutChart", motion: { dataReveal: true, step: 0 } }),
      layer("graphic", "Hitos", { style: "timeline", motion: { dataReveal: true, step: 1 } }),
    ],
  };
  assert.equal(summarizeSeriesMotion([staticSlide, staticSlide]), undefined);
  const seriesSummary = summarizeSeriesMotion([staticSlide, animatedSlide]);
  assert.equal(seriesSummary?.animatedSlides, 1);
  assert.equal(seriesSummary?.staticSlides, 1);
  assert.equal(seriesSummary?.totalAnimatedLayers, 2);
  assert.ok((seriesSummary?.estimatedDurationMs ?? 0) >= 4800);
});

test("Fase 3: ritmo global doc.motion, velocidad por capa y herencia en series", () => {
  // 1. Limpieza de valores neutros y protección contra metadatos huérfanos.
  assert.equal(cleanDocumentMotion({ speed: 1, holdSeconds: 1.8 }), undefined);
  assert.deepEqual(cleanDocumentMotion({ speed: 0.85, holdSeconds: 1.8 }), { speed: 0.85 });
  assert.deepEqual(cleanDocumentMotion({ speed: 1, holdSeconds: 2.5 }), { holdSeconds: 2.5 });
  assert.equal(cleanLayerMotion({ speed: 0.75 }), undefined);
  assert.deepEqual(cleanLayerMotion({ entrance: "fadeUp", speed: 1 }), { entrance: "fadeUp" });
  assert.deepEqual(cleanLayerMotion({ entrance: "fadeUp", speed: 0.75 }), { entrance: "fadeUp", speed: 0.75 });

  // 2. Helpers inmutables y mutables de doc.motion.
  const baseDoc = blank("Ritmo", 1080, 1350);
  const slowerDoc = documentWithMotion(baseDoc, { speed: 0.8, holdSeconds: 2.5 });
  assert.deepEqual(slowerDoc.motion, { speed: 0.8, holdSeconds: 2.5 });
  assert.equal(baseDoc.motion, undefined);
  assert.equal(documentWithMotion(slowerDoc, null).motion, undefined);
  const mutable = structuredClone(baseDoc);
  rememberDocumentMotion(mutable, { speed: 1.25 });
  assert.deepEqual(mutable.motion, { speed: 1.25 });
  rememberDocumentMotion(mutable, null);
  assert.equal(mutable.motion, undefined);

  // 3. Sincronía de `step`: dos capas en step 2 arrancan en el mismo milisegundo aunque tengan distinta `layer.motion.speed`.
  const fastCard = layer("badge", "Rápida", { motion: { entrance: "fade", step: 2, speed: 1 } });
  const slowChart = layer("graphic", "Gráfica lenta", { style: "progressRing", motion: { entrance: "fade", dataReveal: true, step: 2, speed: 0.5 } });
  const docMotion = { speed: 0.8 };
  const expectedDelay = (2 * motionTiming.staggerMs) / 0.8;
  assert.equal(layerMotionDelayMs(fastCard.motion, docMotion), expectedDelay);
  assert.equal(layerMotionDelayMs(slowChart.motion, docMotion), expectedDelay);

  // Justo al terminar la entrada de la capa rápida, la gráfica con speed 0.5 todavía está a la mitad de su entrada.
  const fastEndTime = expectedDelay + motionTiming.entranceMs / 0.8;
  const fastFrame = evaluateLayerMotion(fastCard, fastEndTime, docMotion);
  const slowFrame = evaluateLayerMotion(slowChart, fastEndTime, docMotion);
  assert.equal(fastFrame.opacityFactor, 1);
  assert.ok(slowFrame.opacityFactor > 0.5 && slowFrame.opacityFactor < 1);
  assert.ok(slowFrame.dataRevealProgress > 0 && slowFrame.dataRevealProgress < 1);

  // 4. `summarizeDocumentMotion` refleja doc.motion.speed, layer.motion.speed y holdSeconds explícito.
  const docAnimated = {
    ...blank("Clip", 1080, 1350),
    motion: { speed: 2, holdSeconds: 0.6 },
    layers: [blank("Clip", 1080, 1350).layers[0], layer("text", "Título", { motion: { entrance: "fadeUp", step: 0 } })],
  };
  const fastSummary = summarizeDocumentMotion(docAnimated);
  assert.equal(fastSummary.speed, 2);
  assert.equal(fastSummary.entranceEndMs, Math.round(motionTiming.entranceMs / 2));
  assert.equal(fastSummary.holdMs, 600);
  assert.equal(fastSummary.totalDurationMs, Math.round(motionTiming.entranceMs / 2) + 600);

  // 5. `applyExportSpeedMultiplier` combina velocidades sin mutar el documento original.
  const multiplied = applyExportSpeedMultiplier(slowerDoc, 0.75);
  assert.equal(multiplied.motion?.speed, 0.6);
  assert.equal(multiplied.motion?.holdSeconds, 2.5);
  assert.equal(slowerDoc.motion?.speed, 0.8);

  // 6. Normalización de alias en recetas (raíz y capa).
  const rawRecipe: Record<string, unknown> = { name: "Demo", velocidad: "0.85x", pausaFinal: "2.2s" };
  foldDocumentMotion(rawRecipe);
  assert.deepEqual(rawRecipe.motion, { speed: 0.85, holdSeconds: 2.2 });
  const rawSet: Record<string, unknown> = { motion: { entrada: "fade-up", velocidad: "1.25x" } };
  foldMotionFields(rawSet);
  assert.deepEqual(rawSet.motion, { entrance: "fadeUp", speed: 1.25 });

  // 7. Herencia, sobrescritura, alias, tokens y validación temprana de `motion` en `expandSeriesRecipe`.
  const expanded = expandSeriesRecipe({
    name: "Serie con ritmo",
    base: { type: "blank", width: 1080, height: 1350 },
    tokens: { ritmoBase: 0.8 },
    motion: { velocidad: "$ritmoBase", pausaFinal: 2.4 },
    slides: [
      { name: "Hereda", changes: [] },
      { name: "Rápida", motion: { speed: 1.4 }, changes: [] },
      { name: "Restablece", motion: null, changes: [] },
    ],
  });
  assert.deepEqual(expanded[0].recipe.motion, { speed: 0.8, holdSeconds: 2.4 });
  // Desde Fase 11, `slides[i].motion` hace mezcla parcial: conserva `holdSeconds: 2.4` heredado y solo sobrescribe `speed`.
  assert.deepEqual(expanded[1].recipe.motion, { speed: 1.4, holdSeconds: 2.4 });
  assert.equal(expanded[2].recipe.motion, null);

  assert.throws(
    () => expandSeriesRecipe({
      name: "Serie inválida",
      base: { type: "blank", width: 1080, height: 1350 },
      motion: { speed: 5 },
      slides: [{ name: "Uno", changes: [] }, { name: "Dos", changes: [] }],
    }),
    /Lámina 1/,
  );

  // 8. Fusión parcial de `layer.motion.speed` en `patchLayerMotion` (conserva efectos y limpia `speed: 1`).
  const patchedSlow = patchLayerMotion({ entrance: "fadeUp", step: 1 }, { speed: 0.75 });
  assert.deepEqual(patchedSlow, { entrance: "fadeUp", step: 1, speed: 0.75 });
  const patchedDefault = patchLayerMotion(patchedSlow, { speed: 1 });
  assert.deepEqual(patchedDefault, { entrance: "fadeUp", step: 1 });
});

test("Fase 4: entradas direccionales, table dataReveal, autoAdvanceSeconds escalado y slideDurationsMs", () => {
  // 1. Entradas direccionales `fadeDown`, `fadeLeft`, `fadeRight` parten a ±16 px y asientan en 0.
  const down = layer("text", "Abajo", { motion: { entrance: "fadeDown", step: 0 } });
  const left = layer("text", "Izquierda", { motion: { entrance: "fadeLeft", step: 0 } });
  const right = layer("text", "Derecha", { motion: { entrance: "fadeRight", step: 0 } });
  assert.equal(evaluateLayerMotion(down, 0).offsetY, -16);
  assert.equal(evaluateLayerMotion(left, 0).offsetX, 16);
  assert.equal(evaluateLayerMotion(right, 0).offsetX, -16);
  assert.equal(evaluateLayerMotion(down, motionTiming.entranceMs).offsetY, 0);
  assert.equal(evaluateLayerMotion(left, motionTiming.entranceMs).offsetX, 0);
  assert.equal(evaluateLayerMotion(right, motionTiming.entranceMs).offsetX, 0);

  // 2. Alias direccionales en español e inglés.
  for (const [alias, expected] of [
    ["bajar", "fadeDown"],
    ["slide-left", "fadeLeft"],
    ["izquierda", "fadeLeft"],
    ["derecha", "fadeRight"],
  ] as const) {
    const raw: Record<string, unknown> = { motion: { entrada: alias } };
    foldMotionFields(raw);
    assert.deepEqual(raw.motion, { entrance: expected });
  }

  // 3. `applyExportSpeedMultiplier` escala `series.autoAdvanceSeconds` heredado sin mutar el original.
  const slide = {
    ...blank("Serie", 1080, 1350),
    series: { id: "s1", name: "Serie", order: 1, autoAdvanceSeconds: 4 },
    layers: [blank("Serie", 1080, 1350).layers[0], layer("graphic", "Tabla", { style: "table", motion: { dataReveal: true } })],
  };
  const faster = applyExportSpeedMultiplier(slide, 1.25);
  assert.equal(faster.series?.autoAdvanceSeconds, 3.2);
  assert.equal(slide.series.autoAdvanceSeconds, 4);

  // 4. `summarizeSeriesMotion` incluye `slideDurationsMs` exactos por lámina.
  const summary = summarizeSeriesMotion([slide, faster]);
  assert.deepEqual(summary?.slideDurationsMs, [4000, 3200]);
  assert.equal(summary?.estimatedDurationMs, 7200);
});

test("Fase 5 Lote 1: conteo KPI countUp y animaciones de salida exit", () => {
  // 1. `formatCountUpText` respeta separador de miles, decimales, monedas y rangos múltiples.
  assert.equal(hasCountableNumber("$400 M"), true);
  assert.equal(hasCountableNumber("Sin cifras"), false);
  assert.equal(formatCountUpText("458,709", 0), "0");
  assert.equal(formatCountUpText("458,709", 0.5), "229,355");
  assert.equal(formatCountUpText("458,709", 1), "458,709");
  assert.equal(formatCountUpText("$200 M – $400 M", 0.5), "$100 M – $200 M");
  assert.equal(formatCountUpText("82.5 %", 0), "0.0 %");
  assert.equal(formatCountUpText("82.5 %", 0.5), "41.3 %");
  assert.equal(formatCountUpText("82.5 %", 1), "82.5 %");
  assert.equal(formatCountUpText("07 días", 0), "00 días");
  assert.equal(formatCountUpText("07 días", 0.5), "04 días");

  // 2. Reglas de compatibilidad de `countUp`.
  const kpiText = layer("text", "KPI", { text: "$400 M", motion: { entrance: "fadeUp", countUp: true, exit: "fadeDown", step: 1 } });
  const kpiBadge = layer("badge", "Placa KPI", { text: "14 días", motion: { countUp: true, exit: "popScale" } });
  const badPhoto = layer("photo", "Foto", { assetId: "studio-laptop", motion: { countUp: true } });
  assert.equal(acceptsCountUp(kpiText), true);
  assert.equal(acceptsCountUp(kpiBadge), true);
  assert.equal(acceptsCountUp(badPhoto), false);
  assert.equal(documentSchema.safeParse({ ...blank("Bad", 640, 640), layers: [blank("Bad", 640, 640).layers[0], badPhoto] }).success, false);

  // 3. `evaluateLayerMotion` evalúa `countUpProgress` (0..1) y `exit` al cierre de `clipDurationMs`.
  const doc = { ...blank("KPI", 1080, 1350), layers: [blank("KPI", 1080, 1350).layers[0], kpiText] };
  const summary = summarizeDocumentMotion(doc);
  // Reserva `exitMs` al cierre para no recortar la lectura.
  assert.equal(summary.totalDurationMs, summary.entranceEndMs + summary.holdMs + motionTiming.exitMs);
  assert.equal(evaluateLayerMotion(kpiText, 0, undefined, summary.totalDurationMs).countUpProgress, 0);
  const mid = evaluateLayerMotion(kpiText, summary.entranceEndMs + 200, undefined, summary.totalDurationMs);
  assert.equal(mid.countUpProgress, 1);
  assert.equal(mid.opacityFactor, 1);
  const endFrame = evaluateLayerMotion(kpiText, summary.totalDurationMs, undefined, summary.totalDurationMs);
  assert.equal(endFrame.opacityFactor, 0);
  assert.equal(endFrame.offsetY, 16);

  // 4. Alias de receta en español e inglés para `countUp` y `exit`.
  const rawSet: Record<string, unknown> = { motion: { conteo: "true", salida: "fade-out" } };
  foldMotionFields(rawSet);
  assert.deepEqual(rawSet.motion, { countUp: true, exit: "fade" });
});

test("Fase 6 Lote 1: projectWordTextCountUp elimina huecos y choreograph coreografía una lámina entera", () => {
  // 1. Simula "$200 M – $400 M" donde "$100" mide 60 px (vs 100 px de "$200"): el espacio entre "$100" y "M" se mantiene exacto (12 px) y se recentra.
  const fakeLayout: WordTextLayoutResult = {
    family: "Bricolage Grotesque",
    tracking: 0,
    leading: 1.15,
    fontSize: 72,
    fits: true,
    scale: 1,
    height: 90,
    lines: [{
      text: "$200 M – $400 M",
      x: 100,
      y: 0,
      width: 400,
      height: 90,
      baseline: 72,
      words: [
        { text: "$200", index: 0, ink: "#38bdf8", bold: true, italic: false, requestedSize: 72, fontSize: 72, x: 0, width: 100 },
        { text: "M", index: 1, ink: "#38bdf8", bold: true, italic: false, requestedSize: 72, fontSize: 72, x: 112, width: 48 },
        { text: "–", index: 2, ink: "#38bdf8", bold: true, italic: false, requestedSize: 72, fontSize: 72, x: 172, width: 28 },
        { text: "$400", index: 3, ink: "#34d399", customInk: true, bold: true, italic: false, requestedSize: 72, fontSize: 72, x: 212, width: 100 },
        { text: "M", index: 4, ink: "#38bdf8", bold: true, italic: false, requestedSize: 72, fontSize: 72, x: 324, width: 76 },
      ],
    }],
  };
  const projected = projectWordTextCountUp(
    fakeLayout,
    { width: 600, align: "center" },
    0.5,
    (text) => (text === "$100" ? 60 : text === "$200" ? 80 : text.length * 20),
  );
  const line = projected.lines[0]!;
  assert.equal(line.words[0]!.text, "$100");
  assert.equal(line.words[0]!.width, 60);
  // El hueco entre "$100" y "M" sigue siendo exactamente 12 px (sin hueco fantasma de 52 px).
  assert.equal(line.words[1]!.x, 72);
  assert.equal(line.words[3]!.text, "$200");
  // Al 100 % devuelve exactamente la misma referencia `fakeLayout` sin recomputar nada.
  assert.equal(projectWordTextCountUp(fakeLayout, { width: 600, align: "center" }, 1), fakeLayout);

  // 2. `buildChoreographyPatches` ordena por lectura, activa dataReveal en gráficas, countUp en KPI y salidas opcionales.
  const baseDoc = blank("Coreo", 1080, 1350);
  const title = layer("text", "Titular", { x: 60, y: 80, width: 960, height: 90, text: "Resumen anual", fontSize: 54 });
  const kpi = layer("text", "KPI", { x: 60, y: 220, width: 420, height: 100, text: "$400 M", fontSize: 64 });
  const chart = layer("graphic", "Barras", { style: "barChart", x: 60, y: 380, width: 960, height: 420 });
  const rule = layer("graphic", "Separador", { style: "ruleLine", x: 60, y: 180, width: 960, height: 6 });
  const hidden = layer("text", "Oculta", { x: 60, y: 900, visible: false, text: "No tocar" });
  const allLayers = [baseDoc.layers[0], chart, kpi, title, rule, hidden];

  const patches = buildChoreographyPatches(allLayers, { preset: "editorial", withExit: true, canvasWidth: 1080 });
  assert.equal(patches.length, 4);
  assert.equal(patches[0]!.id, title.id);
  const kpiMotion = patches.find((u) => u.id === kpi.id)?.patch.motion;
  assert.equal(kpiMotion?.countUp, true);
  assert.equal(kpiMotion?.exit, "fadeDown");
  const chartMotion = patches.find((u) => u.id === chart.id)?.patch.motion;
  assert.equal(chartMotion?.dataReveal, true);
  const ruleMotion = patches.find((u) => u.id === rule.id)?.patch.motion;
  assert.equal(ruleMotion?.entrance, "drawStroke");

  // 3. `normalizeChoreographChange` + `applyChoreographChange` limpian, extraen desde `set` y rechazan Fondo explícito.
  const rawChange: Record<string, unknown> = { op: "choreograph" };
  const rawNested: Record<string, unknown> = { preset: "dynamic", conSalida: "true", speed: "0.85x" };
  normalizeChoreographChange(rawChange, rawNested);
  assert.equal(rawChange.preset, "dinamico");
  assert.equal(rawChange.withExit, true);
  assert.equal(rawChange.speed, 0.85);
  assert.equal(Object.keys(rawNested).length, 0);

  const mutableDoc = { width: 1080, layers: [baseDoc.layers[0], title, kpi, chart] };
  assert.throws(() => applyChoreographChange(mutableDoc, { preset: "editorial", layers: ["Fondo"] }, (ref) => {
    const found = mutableDoc.layers.find((l) => l.name === ref);
    if (!found) throw Error("no");
    return found;
  }), /no admite animación/i);
  applyChoreographChange(mutableDoc, { preset: "datos", withExit: false }, (ref) => {
    const found = mutableDoc.layers.find((l) => l.name === ref);
    if (!found) throw Error("no");
    return found;
  });
  assert.equal(kpi.motion?.countUp, true);
  assert.equal(chart.motion?.dataReveal, true);
  assert.equal(kpi.motion?.exit, undefined);

  applyChoreographChange(mutableDoc, { preset: "limpiar" }, () => title);
  assert.equal(kpi.motion, undefined);
  assert.equal(chart.motion, undefined);
});

test("Fase 6 Lote 2: remasterización de series .qroma en una llamada con slides[i].base y herencia de metadatos", () => {
  // 1. Serie sin base raíz: cada lámina parte de su propio .qroma y conserva slugs fieles al archivo.
  const expanded = expandSeriesRecipe({
    slides: [
      { base: { type: "qroma", path: "/tmp/01-portada-14-dias.qroma" }, changes: [{ op: "choreograph", preset: "editorial" }] },
      { base: { type: "qroma", path: "/tmp/02-cronologia.qroma" }, transition: "wipe", changes: [] },
    ],
  });
  assert.equal(expanded.length, 2);
  assert.equal(expanded[0]!.slug, "01-portada-14-dias");
  assert.equal(expanded[1]!.slug, "02-cronologia");
  assert.equal(expanded[0]!.seriesMerge?.preserveSlideName, true);
  assert.equal(expanded[0]!.seriesMerge?.explicitTransition, false);
  assert.equal(expanded[1]!.seriesMerge?.explicitTransition, true);

  // 2. Si falta base en raíz y en alguna lámina, falla con mensaje claro.
  assert.throws(() => expandSeriesRecipe({
    slides: [
      { base: { type: "qroma", path: "/tmp/01.qroma" }, changes: [] },
      { changes: [] },
    ],
  }), /Falta base/);

  // 3. `mergeRemasteredSlideMetadata` conserva nombre y metadatos `series` heredados del .qroma si no se sobrescribieron.
  const archiveDoc = {
    ...blank("Portada · 14 días", 1080, 1350),
    series: { id: "concord-orig", name: "Concord · Sony", order: 1, transition: "push" as const, autoAdvanceSeconds: 4.3 },
  };
  const remasteredDoc = blank("01-portada-14-dias", 1080, 1350);
  mergeRemasteredSlideMetadata(remasteredDoc, expanded[0]!.series, archiveDoc, expanded[0]!.seriesMerge);
  assert.equal(remasteredDoc.name, "Portada · 14 días");
  assert.deepEqual(remasteredDoc.series, {
    id: "concord-orig", name: "Concord · Sony", order: 1, transition: "push", autoAdvanceSeconds: 4.3,
  });
  // Cuando la lámina 2 sí fijó `transition: "wipe"`, sobrescribe solo la transición y conserva el resto.
  const remastered2 = blank("02-cronologia", 1080, 1350);
  mergeRemasteredSlideMetadata(remastered2, expanded[1]!.series, { ...archiveDoc, series: { ...archiveDoc.series, order: 2 } }, expanded[1]!.seriesMerge);
  assert.equal(remastered2.series?.transition, "wipe");
  assert.equal(remastered2.series?.autoAdvanceSeconds, 4.3);

  // 4. `collectSeriesArchivePaths` deduplica rutas, filtra por `onlySlides` y mapea a URLs aisladas.
  const collected = collectSeriesArchivePaths({
    slides: [
      { base: { type: "qroma", path: "/tmp/01-portada-14-dias.qroma" }, changes: [] },
      { base: { type: "qroma", path: "/tmp/02-cronologia.qroma" }, changes: [] },
    ],
  }, [2]);
  assert.equal(collected.archivePaths.length, 1);
  const urlMap = buildSeriesArchiveUrlMap(["https://qroma.local/archivo-local/0.qroma"], collected.pathToIndex);
  assert.equal(
    resolveSlideArchiveUrl(expanded[1]!.recipe, urlMap, undefined),
    "https://qroma.local/archivo-local/0.qroma",
  );
  assert.throws(() => collectSeriesArchivePaths({
    slides: [{ base: { type: "qroma", path: "/tmp/no-es-qroma.png" }, changes: [] }],
  }), /\.qroma/);
});

test("Fase 7 Lote 1: textReveal, camera Ken Burns y ambientBackground (contrato, matemática pura y esquema Gemini)", () => {
  // 1. Reglas de compatibilidad y limpieza de valores neutros.
  const textLayer = layer("text", "Titular", { text: "Hola mundo editorial", motion: { textReveal: "words" } });
  const curvedText = layer("text", "Curvo", { text: "Curvo", design: { textCurve: 35 } });
  const photoLayer = layer("photo", "Portada", { assetId: "studio-laptop", fit: "cover", motion: { camera: "zoomIn" } });
  const graphicLayer = layer("graphic", "Caja", { style: "plain" });
  assert.equal(acceptsTextReveal(textLayer), true);
  assert.equal(acceptsTextReveal(curvedText), false);
  assert.equal(acceptsTextReveal(photoLayer), false);
  assert.equal(acceptsCamera(photoLayer), true);
  assert.equal(acceptsCamera(textLayer), false);
  assert.equal(acceptsCamera(graphicLayer), false);
  assert.equal(cleanLayerMotion({ textReveal: "none", camera: "none" }), undefined);
  assert.equal(cleanDocumentMotion({ ambientBackground: "none" }), undefined);
  assert.deepEqual(cleanDocumentMotion({ ambientBackground: "drift" }), { ambientBackground: "drift" });

  // sanitizeInheritedMotion limpia textReveal al aplicar textCurve si no se pidió explícitamente.
  const curvedWithInherited = { ...curvedText, motion: { textReveal: "words" as const } };
  assert.equal(sanitizeInheritedMotion(curvedWithInherited, undefined), undefined);

  // 2. Matemática pura de wordTextReveal (`words`, `lines`, `highlight`).
  const w0Mid = wordRevealState(0, 4, 0.35);
  const w3Mid = wordRevealState(3, 4, 0.35);
  assert.ok(w0Mid.alpha > w3Mid.alpha && w0Mid.alpha > 0.5);
  assert.equal(wordRevealState(3, 4, 1).alpha, 1);
  assert.equal(wordRevealState(3, 4, 1).offsetY, 0);
  const l0 = lineRevealState(0, 3, 0.4);
  const l2 = lineRevealState(2, 3, 0.4);
  assert.ok(l0.alpha > l2.alpha);
  assert.equal(decorationRevealFraction(0, 2, 0), 0);
  assert.equal(decorationRevealFraction(1, 2, 1), 1);

  // 3. Matemática pura de cámara Ken Burns (`zoomIn`, `zoomOut`, `panLeft`, `panRight`).
  const zStart = applyPhotoCameraMotion(photoLayer, "zoomIn", 0);
  const zEnd = applyPhotoCameraMotion(photoLayer, "zoomIn", 1);
  assert.equal(zStart.photoZoom, 1);
  assert.ok((zEnd.photoZoom ?? 1) > 1.09 && (zEnd.photoZoom ?? 1) <= 1.11);
  const zoEnd = applyPhotoCameraMotion(photoLayer, "zoomOut", 1);
  assert.equal(zoEnd.photoZoom, 1);
  const panStart = applyPhotoCameraMotion(photoLayer, "panLeft", 0);
  const panEnd = applyPhotoCameraMotion(photoLayer, "panLeft", 1);
  assert.ok((panStart.photoZoom ?? 1) >= 1.12);
  assert.ok(panStart.focusX > panEnd.focusX);

  // 4. Reloj `evaluateLayerMotion` integra `textRevealProgress` y `cameraProgress` sin tocar estado estático.
  assert.equal(evaluateLayerMotion(textLayer, undefined).textRevealMode, "none");
  const textMid = evaluateLayerMotion(textLayer, motionTiming.textRevealMs / 2, undefined, 3000);
  assert.equal(textMid.textRevealMode, "words");
  assert.ok(textMid.textRevealProgress > 0.4 && textMid.textRevealProgress < 0.6);
  const camMid = evaluateLayerMotion(photoLayer, 1500, undefined, 3000);
  assert.equal(camMid.cameraMode, "zoomIn");
  assert.ok(Math.abs(camMid.cameraProgress - 0.5) < 1e-4);

  // 5. Fondo vivo (`ambientBackground`): reconoce documento animado y modula ángulo/difusión sin tocar el documento base.
  assert.equal(supportsAmbientBackgroundStyle("backgroundAurora"), true);
  assert.equal(supportsAmbientBackgroundStyle("plain"), false);
  const auroraDoc = blank("Aurora viva", 1080, 1350);
  auroraDoc.layers[0] = { ...auroraDoc.layers[0]!, style: "backgroundAurora", design: { angle: 45, balance: 55 } };
  auroraDoc.motion = { ambientBackground: "drift" };
  assert.equal(documentHasAmbientBackground(auroraDoc), true);
  assert.equal(documentHasMotion(auroraDoc), true);
  const auroraSummary = summarizeDocumentMotion(auroraDoc);
  assert.equal(auroraSummary.loopable, true);
  assert.equal(auroraSummary.totalDurationMs, 8000);
  const drifted = evaluateAmbientBackground(auroraDoc.layers[0]!, "drift", 2000, auroraDoc.motion);
  assert.ok((drifted.layer.design?.angle ?? 45) > 60);
  const breathed = evaluateAmbientBackground(auroraDoc.layers[0]!, "breathe", 1600, { ambientBackground: "breathe" });
  assert.ok((breathed.layer.design?.balance ?? 55) > 63);
  assert.ok(breathed.radialScale > 1.05);

  // 6. Contrato estricto para Gemini: cero números en `enum` en el esquema actualizado de `layerMotionSchema`.
  const jsonSchema = sanitizeSchemaForGemini(z.toJSONSchema(layerMotionSchema) as Record<string, unknown>);
  const serialized = JSON.stringify(jsonSchema);
  assert.ok(serialized.includes('"words"') && serialized.includes('"zoomIn"'));
  assert.equal(/"enum"\s*:\s*\[[^\]]*\d/.test(serialized), false);

  // 7. Auditoría Lote 1: alias en recetas (`foldMotionFields`, `foldDocumentMotion`) y medición con solo fondo vivo.
  const rawSet: Record<string, unknown> = { "text-reveal": "palabras", kenBurns: "acercar" };
  foldMotionFields(rawSet);
  assert.deepEqual(rawSet.motion, { textReveal: "words", camera: "zoomIn" });

  const rawRecipe: Record<string, unknown> = { fondoVivo: "órbita" };
  foldDocumentMotion(rawRecipe);
  assert.deepEqual(rawRecipe.motion, { ambientBackground: "drift" });

  assert.equal(measuredDocumentMotion(auroraDoc)?.totalDurationMs, 8000);
  const seriesOnlyAmbient = summarizeSeriesMotion([auroraDoc, blank("Estática", 1080, 1350)]);
  assert.equal(seriesOnlyAmbient?.animatedSlides, 1);
  assert.equal(seriesOnlyAmbient?.staticSlides, 1);

  // 8. Lote 2: choreograph asigna textReveal en titulares principales y camera (zoomPan/zoomIn) solo a fotos cover.
  const headline = layer("text", "Titular", { text: "Diseño que respira", fontSize: 58, x: 80, y: 100, width: 800, height: 120 });
  const coverPhoto = layer("photo", "Hero", { assetId: "studio-laptop", fit: "cover", x: 80, y: 260, width: 800, height: 400 });
  const cutoutPhoto = layer("photo", "Garabato", { assetId: "studio-laptop", fit: "contain", x: 80, y: 700, width: 200, height: 200 });
  const editorialPatches = buildChoreographyPatches([headline, coverPhoto, cutoutPhoto], { preset: "editorial" });
  assert.equal(editorialPatches.find((p) => p.id === headline.id)?.patch.motion?.textReveal, "lines");
  assert.equal(editorialPatches.find((p) => p.id === coverPhoto.id)?.patch.motion?.camera, "zoomPan");
  assert.equal(editorialPatches.find((p) => p.id === cutoutPhoto.id)?.patch.motion?.camera, undefined);
  const dynamicPatches = buildChoreographyPatches([headline, coverPhoto], { preset: "dinamico" });
  assert.equal(dynamicPatches.find((p) => p.id === headline.id)?.patch.motion?.textReveal, "words");
  assert.equal(dynamicPatches.find((p) => p.id === coverPhoto.id)?.patch.motion?.camera, "zoomIn");
});
