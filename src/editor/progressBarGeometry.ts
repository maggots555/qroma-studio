import { borderDashPattern } from "./badgeBorder";
import type { LayerData } from "./model";

/** Límites porcentuales del relleno activo y número de bloques de una barra de progreso. */
export const progressBarLimits = {
  progress: { min: 0, max: 100 },
  segments: { min: 1, max: 12 },
} as const;

export const defaultProgress = 68;
export const defaultTrackColor = "#dce5df";
export const defaultProgressBarCut = 50;
export const defaultProgressSegments = 1;

/** Medidas calculadas para un bloque individual cuando la barra usa modo segmentado (`segments >= 2`). */
export type ProgressBarSegment = {
  index: number;
  x: number;
  width: number;
  trackX: number;
  trackWidth: number;
  trackHeight: number;
  radius: number;
  innerX: number;
  innerWidth: number;
  innerHeight: number;
  /** Fracción de llenado de este bloque, de 0 (vacío) a 1 (lleno). */
  fraction: number;
  fillWidth: number;
  fillRadius: number;
};

/** Indica si el estilo corresponde a la barra de progreso paramétrica. */
export function isProgressBarStyle(style: string): style is "progressBar" {
  return style === "progressBar";
}

/**
 * Calcula las medidas reales en píxeles de una barra de progreso paramétrica:
 * caja de la pista (descontando el borde exterior si está activo), radio de esquina, ancho del relleno
 * activo según `design.progress` (0 a 100 %), configuración del borde opcional (sólido o discontinuo)
 * y, cuando `design.segments` está entre 2 y 12, los bloques iguales estilo historias de Instagram.
 */
export function progressBarGeometry(
  item: Pick<LayerData, "width" | "height" | "ink" | "design">,
) {
  const w = Math.max(1, item.width);
  const h = Math.max(1, item.height);
  const rawBorder = item.design?.badgeBorderWidth ?? 0;
  const cut = item.design?.frameCut ?? defaultProgressBarCut;
  const cutFraction = Math.min(50, Math.max(0, cut)) / 100;
  const rawProgress = item.design?.progress ?? defaultProgress;
  const progress = Math.min(progressBarLimits.progress.max, Math.max(progressBarLimits.progress.min, rawProgress));
  const rawSegments = Math.round(item.design?.segments ?? defaultProgressSegments);
  const segments = Math.min(progressBarLimits.segments.max, Math.max(progressBarLimits.segments.min, rawSegments));

  // En modo segmentado se calcula primero el ancho exacto de cada bloque para nunca desbordar `w`
  // ni dejar que un borde grueso aplaste segmentos angostos.
  let segGap = 0;
  let segWidth = w;
  if (segments > 1) {
    if (w > segments * 3) {
      const maxGap = Math.max(1, Math.floor((w - segments * 2) / (segments - 1)));
      const preferredGap = Math.max(4, Math.round(h * 0.45));
      segGap = Math.min(preferredGap, maxGap);
    }
    segWidth = (w - segGap * (segments - 1)) / segments;
  }

  const minSide = segments > 1 ? Math.min(segWidth, h) : Math.min(w, h);
  const strokeWidth = rawBorder > 0 ? Math.min(rawBorder, minSide * 0.35) : 0;
  const inset = strokeWidth / 2;
  const trackWidth = Math.max(1, w - strokeWidth);
  const trackHeight = Math.max(1, h - strokeWidth);
  const radius = Math.min(trackWidth, trackHeight) * cutFraction;
  // El relleno vive dentro del borde para que nunca pise el contorno exterior de la barra.
  const innerInset = strokeWidth;
  const innerWidth = Math.max(0, w - innerInset * 2);
  const innerHeight = Math.max(0, h - innerInset * 2);
  const fillWidth = progress <= 0 ? 0 : Math.min(innerWidth, Math.max(0, (innerWidth * progress) / 100));
  // Acota el radio al medio ancho del relleno para que porcentajes muy bajos (1-5 %) nunca deformen las esquinas.
  const fillRadius = Math.min(Math.max(0, radius - inset), fillWidth / 2, innerHeight / 2);

  // Cuando hay 2 a 12 segmentos, reparte el ancho total en bloques iguales con separación proporcional a la altura.
  const segmentBoxes: ProgressBarSegment[] = [];
  if (segments > 1) {
    const segTrackWidth = Math.max(1, segWidth - strokeWidth);
    const segRadius = Math.min(segTrackWidth, trackHeight) * cutFraction;
    const segInnerWidth = Math.max(0, segWidth - innerInset * 2);
    const totalProgressUnits = (progress / 100) * segments;

    for (let index = 0; index < segments; index += 1) {
      const x = index * (segWidth + segGap);
      const fraction = Math.min(1, Math.max(0, totalProgressUnits - index));
      const segFillWidth = fraction <= 0 ? 0 : Math.min(segInnerWidth, segInnerWidth * fraction);
      const segFillRadius = Math.min(Math.max(0, segRadius - inset), segFillWidth / 2, innerHeight / 2);
      segmentBoxes.push({
        index,
        x,
        width: segWidth,
        trackX: x + inset,
        trackWidth: segTrackWidth,
        trackHeight,
        radius: segRadius,
        innerX: x + innerInset,
        innerWidth: segInnerWidth,
        innerHeight,
        fraction,
        fillWidth: segFillWidth,
        fillRadius: segFillRadius,
      });
    }
  }

  return {
    inset,
    trackWidth,
    trackHeight,
    radius,
    progress,
    segments,
    segmentBoxes,
    trackColor: item.design?.trackColor ?? defaultTrackColor,
    innerInset,
    innerWidth,
    innerHeight,
    fillWidth,
    fillRadius,
    strokeWidth,
    stroke: strokeWidth > 0 ? (item.design?.badgeBorderColor ?? item.ink) : undefined,
    dash: borderDashPattern(item.design?.badgeBorderDash, strokeWidth),
  };
}
