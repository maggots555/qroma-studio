import { borderDashPattern } from "./badgeBorder";
import type { LayerData } from "./model";
import { progressBarLimits } from "./progressBarGeometry";

/**
 * Geometría pura para la fila paramétrica de estrellas de calificación (`style: "ratingStars"`).
 *
 * Reutiliza `design.segments` (cantidad de estrellas, 1..12, defecto 5), `design.progress`
 * (porcentaje de llenado 0..100 %, defecto 90 % = 4.5 / 5 estrellas), `color` (estrellas llenas,
 * con degradado opcional), `design.trackColor` (estrellas vacías) y el borde opcional de la capa.
 */

export const defaultRatingSegments = 5;
export const defaultRatingProgress = 90;
export const defaultRatingTrackColor = "#cbd5e1";

/** Coordenadas y estado de llenado de una estrella individual dentro de la fila. */
export type RatingStarSlot = {
  index: number;
  x: number;
  y: number;
  size: number;
  /** Fracción llena de esta estrella, de `0` (vacía) a `1` (completa), p. ej. `0.5` para media estrella. */
  fraction: number;
};

/** Indica si el estilo corresponde a la fila paramétrica de estrellas de calificación. */
export function isRatingStarsStyle(style: string): style is "ratingStars" {
  return style === "ratingStars";
}

/**
 * Trazo SVG normalizado de una estrella de 5 puntas en caja `100 × 100` (centrada en `50, 50`).
 * Se reutiliza tanto en el renderizado Konva como en la miniatura del catálogo.
 */
export const ratingStarUnitPath =
  "M50 4L63.5 31.8L94 36.1L71.8 57.5L77.2 88L50 73.5L22.8 88L28.2 57.5L6 36.1L36.5 31.8Z";

/** Convierte `progress` (0..100) y `segments` (1..12) al valor legible de estrellas (p. ej. `4.5`). */
export function ratingValueFromProgress(progress: number, segments: number): number {
  const safeSegments = Math.max(1, Math.min(progressBarLimits.segments.max, Math.round(segments)));
  const clamped = Math.max(0, Math.min(100, progress));
  return Math.round(((clamped / 100) * safeSegments) * 10) / 10;
}

/** Convierte una calificación en estrellas (`0..segments`) al porcentaje `design.progress` (`0..100`). */
export function progressFromRatingValue(stars: number, segments: number): number {
  const safeSegments = Math.max(1, Math.min(progressBarLimits.segments.max, Math.round(segments)));
  const clamped = Math.max(0, Math.min(safeSegments, stars));
  return Math.round((clamped / safeSegments) * 1000) / 10;
}

/**
 * Calcula las cajas y fracciones de llenado de todas las estrellas de una capa `ratingStars`
 * centradas dentro de `item.width × item.height`, dejando separación proporcional entre puntas
 * y margen suficiente para el borde opcional sin deformar la silueta al escalar la capa.
 */
export function ratingStarsGeometry(
  item: Pick<LayerData, "width" | "height" | "ink" | "design">,
  reveal = 1,
) {
  const w = Math.max(1, item.width);
  const h = Math.max(1, item.height);
  const safeReveal = Math.max(0, Math.min(1, Number.isFinite(reveal) ? reveal : 1));
  const rawSegments = Math.round(item.design?.segments ?? defaultRatingSegments);
  const segments = Math.max(progressBarLimits.segments.min, Math.min(progressBarLimits.segments.max, rawSegments));
  const rawProgress = item.design?.progress ?? defaultRatingProgress;
  const progress = Math.max(progressBarLimits.progress.min, Math.min(progressBarLimits.progress.max, rawProgress)) * safeReveal;

  // Calcula el tamaño máximo de cada estrella manteniendo separación limpia del 16 % entre estrellas vecinas.
  const gapRatio = 0.16;
  const totalUnits = segments + (segments - 1) * gapRatio;
  const rawStarSize = Math.min(h, w / totalUnits);
  const rawBorder = item.design?.badgeBorderWidth ?? 0;
  const strokeWidth = rawBorder > 0 ? Math.min(rawBorder, rawStarSize * 0.18) : 0;
  const inset = strokeWidth / 2;
  const starSize = Math.max(1, rawStarSize - strokeWidth);
  const gap = rawStarSize * gapRatio;
  const rowWidth = segments * rawStarSize + (segments - 1) * gap;
  const startX = (w - rowWidth) / 2 + inset;
  const startY = (h - rawStarSize) / 2 + inset;

  const filledUnits = (progress / 100) * segments;
  const stars: RatingStarSlot[] = [];
  for (let index = 0; index < segments; index += 1) {
    const fraction = Math.max(0, Math.min(1, filledUnits - index));
    stars.push({
      index,
      x: startX + index * (rawStarSize + gap),
      y: startY,
      size: starSize,
      fraction,
    });
  }

  return {
    segments,
    progress,
    rating: ratingValueFromProgress(progress, segments),
    stars,
    trackColor: item.design?.trackColor ?? defaultRatingTrackColor,
    strokeWidth,
    stroke: strokeWidth > 0 ? (item.design?.badgeBorderColor ?? item.ink) : undefined,
    dash: borderDashPattern(item.design?.badgeBorderDash, strokeWidth),
  };
}
