import type { PptxTransition } from "./deckSourcePlan";
import { applyExportSpeedMultiplier, resolveDocumentFeel, resolveDocumentSpeed } from "./documentMotion";
import { resolveSlideDurationMs } from "./exportMotion";
import { summarizeDocumentMotion } from "./layerMotion";
import type { TemplateDocument } from "./model";
import { motionTransitionDurationMs, type SlideTransitionSpec } from "./motionTransitions";
import { resolveEffectiveSlidePptxTiming } from "./slidePptxTiming";

/**
 * Planificador y máquina de estados pura para la vista previa continua de series completas.
 *
 * Reutiliza exactamente las mismas reglas de duración, ritmo y transición que `exportMotion.ts`
 * para que lo que se reproduce dentro del diálogo Vista previa coincida al milisegundo con el
 * video MP4 / WebM / GIF exportado.
 */

/** Tramo continuo que ocupa una lámina dentro de la línea de tiempo global de la serie. */
export type SeriesPreviewSegment = {
  slideIndex: number;
  name: string;
  startMs: number;
  endMs: number;
  durationMs: number;
  transition: PptxTransition;
  transitionDurationMs: number;
  doc: TemplateDocument;
};

/** Línea de tiempo completa de una serie lista para reproducirse en el visor. */
export type SeriesPreviewTimeline = {
  totalDurationMs: number;
  segments: SeriesPreviewSegment[];
};

/** Posición resuelta en un instante global `globalMs` para pintar el cuadro actual. */
export type SeriesPreviewPosition = {
  slideIndex: number;
  slideTimeMs: number;
  slideDurationMs: number;
  transition?: SlideTransitionSpec;
};

/** Estado del reproductor continuo de series. */
export type SeriesPreviewPlaybackState = {
  status: "paused" | "playing";
  timeMs: number;
};

/** Selección de transición en el reproductor: `"auto"` respeta cada `doc.series.transition`. */
export type SeriesPreviewTransitionChoice = "auto" | PptxTransition;

/** Comandos aceptados por la máquina de estados del reproductor continuo de series. */
export type SeriesPreviewPlaybackAction =
  | { type: "play" }
  | { type: "pause" }
  | { type: "stop" }
  | { type: "seek"; timeMs: number }
  | { type: "jumpSlide"; slideIndex: number }
  | { type: "tick"; timeMs: number }
  | { type: "advance"; deltaMs: number };

/**
 * Construye la línea de tiempo continua de una serie aplicando el multiplicador opcional de ritmo
 * y la transición elegida: con `"auto"` respeta `doc.series.transition` de cada lámina (cayendo a
 * `"fade"`), y con un valor explícito (`none`/`fade`/`push`/`wipe`) previsualiza esa transición en todas.
 */
export function buildSeriesPreviewTimeline(
  docs: readonly TemplateDocument[],
  options: { transition?: SeriesPreviewTransitionChoice; speedMultiplier?: number } = {},
): SeriesPreviewTimeline {
  const transitionChoice: SeriesPreviewTransitionChoice = options.transition ?? "auto";
  const segments: SeriesPreviewSegment[] = [];
  let cursorMs = 0;

  for (let slideIndex = 0; slideIndex < docs.length; slideIndex += 1) {
    const effectiveDoc = options.speedMultiplier !== undefined
      ? applyExportSpeedMultiplier(docs[slideIndex], options.speedMultiplier)
      : docs[slideIndex];
    const summary = summarizeDocumentMotion(effectiveDoc);
    // Si la persona eligió una transición específica en el visor, actúa como sobrescritura en vivo.
    const override = transitionChoice !== "auto" ? { transition: transitionChoice } : undefined;
    const timing = resolveEffectiveSlidePptxTiming(override, effectiveDoc.series, {
      transition: "fade",
    });
    const transition: PptxTransition = slideIndex === 0 ? "none" : timing.transition;
    const durationMs = resolveSlideDurationMs(summary, timing.autoAdvanceSeconds);
    const scaledBaseTransitionMs = Math.round(motionTransitionDurationMs / resolveDocumentSpeed(effectiveDoc.motion));
    const transitionDurationMs = transition !== "none"
      ? Math.min(scaledBaseTransitionMs, Math.round(durationMs * 0.45))
      : 0;

    segments.push({
      slideIndex,
      name: effectiveDoc.name,
      startMs: cursorMs,
      endMs: cursorMs + durationMs,
      durationMs,
      transition,
      transitionDurationMs,
      doc: effectiveDoc,
    });
    cursorMs += durationMs;
  }

  return { totalDurationMs: cursorMs, segments };
}

/**
 * Mapea un instante global `globalMs` (`0..totalDurationMs`) a la lámina activa,
 * su tiempo local y el progreso de transición contra la lámina anterior cuando corresponde.
 */
export function resolveSeriesPreviewAt(
  timeline: SeriesPreviewTimeline,
  globalMs: number,
): SeriesPreviewPosition {
  if (!timeline.segments.length) {
    return { slideIndex: 0, slideTimeMs: 0, slideDurationMs: 0 };
  }
  const clamped = Math.max(0, Math.min(timeline.totalDurationMs, Number.isFinite(globalMs) ? globalMs : 0));
  let segment = timeline.segments[timeline.segments.length - 1];
  for (const candidate of timeline.segments) {
    if (clamped < candidate.endMs) {
      segment = candidate;
      break;
    }
  }
  const slideTimeMs = Math.max(0, Math.min(segment.durationMs, clamped - segment.startMs));
  let transition: SlideTransitionSpec | undefined;
  if (segment.slideIndex > 0 && segment.transition !== "none" && segment.transitionDurationMs > 0 && slideTimeMs < segment.transitionDurationMs) {
    const progress = Math.max(0.001, Math.min(0.999, slideTimeMs / segment.transitionDurationMs));
    transition = { kind: segment.transition, progress, feel: resolveDocumentFeel(segment.doc.motion) };
  }
  return {
    slideIndex: segment.slideIndex,
    slideTimeMs,
    slideDurationMs: segment.durationMs,
    ...(transition ? { transition } : {}),
  };
}

/**
 * Evoluciona de forma pura el estado del reproductor continuo de series (Play, Pausa, reinicio,
 * búsqueda global y salto directo a cualquier lámina).
 */
export function planSeriesPreviewPlayback(
  current: SeriesPreviewPlaybackState,
  action: SeriesPreviewPlaybackAction,
  timeline: SeriesPreviewTimeline,
): SeriesPreviewPlaybackState {
  const total = Math.max(0, timeline.totalDurationMs);
  if (total <= 0) return { status: "paused", timeMs: 0 };

  switch (action.type) {
    case "play": {
      const restart = current.timeMs >= total - 1;
      return { status: "playing", timeMs: restart ? 0 : current.timeMs };
    }
    case "pause":
      return { status: "paused", timeMs: Math.min(total, current.timeMs) };
    case "stop":
      return { status: "paused", timeMs: 0 };
    case "seek": {
      const nextMs = Math.max(0, Math.min(total, Number.isFinite(action.timeMs) ? action.timeMs : 0));
      return { status: "paused", timeMs: nextMs };
    }
    case "jumpSlide": {
      const seg = timeline.segments[action.slideIndex];
      if (!seg) return current;
      return { status: current.status, timeMs: seg.startMs };
    }
    case "tick": {
      if (current.status !== "playing") return current;
      const nextMs = Math.max(0, Number.isFinite(action.timeMs) ? action.timeMs : 0);
      if (nextMs >= total) return { status: "paused", timeMs: total };
      return { status: "playing", timeMs: nextMs };
    }
    case "advance": {
      // Avance incremental desde el instante actual para que `jumpSlide` durante reproducción no retroceda.
      if (current.status !== "playing") return current;
      const delta = Number.isFinite(action.deltaMs) && action.deltaMs > 0 ? action.deltaMs : 0;
      const nextMs = current.timeMs + delta;
      if (nextMs >= total) return { status: "paused", timeMs: total };
      return { status: "playing", timeMs: nextMs };
    }
  }
}
