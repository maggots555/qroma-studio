import { resolveSlideDurationMs } from "./exportMotion";
import { isActiveGroupMotion } from "./groupMotion";
import {
  acceptsLayerMotion,
  isActiveMotion,
  summarizeDocumentMotion,
  type DocumentMotionSummary,
} from "./layerMotion";
import type { TemplateDocument } from "./model";
import { isFrameChromeLayer } from "./motionChoreographyRoles";
import { estimateSlideReadingPace, readingHoldWarning } from "./motionReadingPace";

/** Opciones contextuales para afinar avisos de coreografía (p. ej. capas comunes `shared` de una serie). */
export type MotionWarningOptions = {
  /** Nombres de capas nacidas en `shared` de una serie; entran como marco común sin contar en `MOTION_NO_STAGGER`. */
  sharedLayerNames?: ReadonlySet<string>;
};

/** Aviso informativo de coreografía emitido por `qroma_medir` sin bloquear la exportación. */
export type MotionMeasurementWarning = {
  code: "MOTION_HIDDEN_LAYER" | "MOTION_NO_STAGGER" | "MOTION_HOLD_TIGHT";
  severity: "info";
  layer?: string;
  index?: number;
  count?: number;
  visibleWords?: number;
  recommendedHoldSeconds?: number;
  message: string;
};

/**
 * Revisa la coreografía declarada en el documento y emite avisos informativos útiles
 * para pulir la animación (capas ocultas con `motion`, 3+ capas de contenido entrando al mismo
 * tiempo o pausa final `holdSeconds` demasiado corta para leer el texto y gráficas visibles).
 * Excluye del conteo `MOTION_NO_STAGGER` las capas de marco editorial (`isFrameChromeLayer`) y
 * las capas comunes declaradas en `shared` de una serie.
 * Nunca modifica la geometría medida: `qroma_medir` sigue evaluando el diseño en reposo.
 */
export function motionWarnings(
  doc: Pick<TemplateDocument, "layers"> & Partial<Pick<TemplateDocument, "groups" | "motion" | "series" | "width" | "height">>,
  options?: MotionWarningOptions,
): MotionMeasurementWarning[] {
  const warnings: MotionMeasurementWarning[] = [];
  const canvasWidth = doc.width ?? 1080;
  const canvasHeight = doc.height ?? 1080;
  const sharedNames = options?.sharedLayerNames;
  let visibleStepZeroCount = 0;

  for (let index = 0; index < doc.layers.length; index += 1) {
    const item = doc.layers[index];
    if (!acceptsLayerMotion(item) || !isActiveMotion(item.motion)) continue;
    if (!item.visible) {
      warnings.push({
        code: "MOTION_HIDDEN_LAYER",
        severity: "info",
        layer: item.name,
        index,
        message: `La capa oculta «${item.name}» conserva metadatos de animación que no se verán al exportar.`,
      });
      continue;
    }
    const hasEntranceOrReveal =
      (item.motion?.entrance !== undefined && item.motion.entrance !== "none") ||
      item.motion?.dataReveal === true ||
      item.motion?.countUp === true ||
      (item.motion?.textReveal !== undefined && item.motion.textReveal !== "none");
    if (hasEntranceOrReveal && (item.motion?.step ?? 0) === 0) {
      // Las capas de marco (`shared`, barras de progreso, encabezados/pies discretos) no compiten con el contenido.
      if (sharedNames?.has(item.name) || isFrameChromeLayer(item, canvasWidth, canvasHeight)) continue;
      visibleStepZeroCount += 1;
    }
  }

  // Audita también los grupos con animación rígida (`group.motion`): ocultos o entrando a la vez en paso 0.
  if (doc.groups?.length) {
    const visibleIds = new Set(doc.layers.filter((item) => item.visible).map((item) => item.id));
    for (const group of doc.groups) {
      if (!isActiveGroupMotion(group.motion)) continue;
      const hasVisible = group.layerIds.some((id) => visibleIds.has(id));
      if (!hasVisible) {
        warnings.push({
          code: "MOTION_HIDDEN_LAYER",
          severity: "info",
          layer: group.name,
          message: `El grupo oculto «${group.name}» conserva metadatos de animación que no se verán al exportar.`,
        });
        continue;
      }
      if (group.motion?.entrance && group.motion.entrance !== "none" && (group.motion.step ?? 0) === 0) {
        visibleStepZeroCount += 1;
      }
    }
  }

  if (visibleStepZeroCount >= 3) {
    warnings.push({
      code: "MOTION_NO_STAGGER",
      severity: "info",
      count: visibleStepZeroCount,
      message: `${visibleStepZeroCount} capas de contenido entran a la vez en el paso 0. Usa motion.step (1, 2, 3…) para escalonar la aparición.`,
    });
  }

  const tightHold = readingHoldWarning(doc);
  if (tightHold) warnings.push(tightHold);

  return warnings;
}

/**
 * Devuelve el resumen de duración, capas animadas y pausa recomendada de lectura para `qroma_medir`
 * solo cuando el documento contiene al menos una capa con animación o fondo vivo.
 */
export function measuredDocumentMotion(
  doc: Pick<TemplateDocument, "layers" | "motion"> & Partial<Pick<TemplateDocument, "groups" | "width">>,
): (DocumentMotionSummary & { recommendedHoldSeconds?: number }) | undefined {
  const summary = summarizeDocumentMotion(doc);
  if (summary.animatedLayers === 0 && !summary.animatedGroups && summary.hiddenAnimatedLayers === 0 && summary.totalDurationMs === 0) {
    return undefined;
  }
  if (summary.animatedLayers > 0 || (summary.animatedGroups ?? 0) > 0) {
    return {
      ...summary,
      recommendedHoldSeconds: estimateSlideReadingPace(doc).recommendedHoldSeconds,
    };
  }
  return summary;
}

/** Resumen compacto de animaciones a nivel de serie completa para `qroma_medir`. */
export type SeriesMotionSummary = {
  animatedSlides: number;
  staticSlides: number;
  totalAnimatedLayers: number;
  estimatedDurationMs: number;
  /** Duración efectiva estimada (en ms) de cada lámina ya combinada con `series.autoAdvanceSeconds`. */
  slideDurationsMs: number[];
};

/**
 * Agrega el estado de animaciones de todas las láminas medidas de una serie.
 * Devuelve `undefined` si ninguna lámina tiene capas animadas, evitando ruido en series estáticas.
 */
export function summarizeSeriesMotion(
  docs: readonly (Pick<TemplateDocument, "layers" | "series" | "motion"> & Partial<Pick<TemplateDocument, "groups">>)[],
): SeriesMotionSummary | undefined {
  let animatedSlides = 0;
  let staticSlides = 0;
  let totalAnimatedLayers = 0;
  let estimatedDurationMs = 0;
  const slideDurationsMs: number[] = [];

  for (const doc of docs) {
    const summary = summarizeDocumentMotion(doc);
    if (summary.animatedLayers > 0 || summary.totalDurationMs > 0) {
      animatedSlides += 1;
      totalAnimatedLayers += summary.animatedLayers;
    } else {
      staticSlides += 1;
    }
    const slideMs = resolveSlideDurationMs(summary, doc.series?.autoAdvanceSeconds);
    slideDurationsMs.push(slideMs);
    estimatedDurationMs += slideMs;
  }

  if (animatedSlides === 0) return undefined;
  return { animatedSlides, staticSlides, totalAnimatedLayers, estimatedDurationMs, slideDurationsMs };
}
