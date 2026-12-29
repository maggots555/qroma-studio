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
  /** true cuando este bloque es el segmento activo (último con llenado > 0) en una barra segmentada. */
  isActive: boolean;
  fillWidth: number;
  fillRadius: number;
};

/** Indica si el estilo corresponde a la barra de progreso paramétrica. */
export function isProgressBarStyle(style: string): style is "progressBar" {
  return style === "progressBar";
}

/**
 * Convierte `progress` (0 a 100 %) a unidades de segmento (`0` a `segments`), encajando al bloque entero
 * cuando el porcentaje es el redondeo exacto a entero o 1 decimal de `k / segments` (p. ej. `17 %` para 1/6,
 * `14.3 %` para 1/7 o `42.9 %` para 3/7).
 * Así evita astillas de 1 px al inicio del bloque siguiente o huecos minúsculos al final del bloque actual
 * en barras de 3, 6, 7, 8, 9, 11 o 12 segmentos, sin alterar avances parciales reales como `25 %` o `50 %`.
 */
function segmentedProgressUnits(progress: number, segments: number): number {
  const rawUnits = (progress / 100) * segments;
  const nearest = Math.round(rawUnits);
  if (nearest >= 1 && nearest < segments) {
    const tolerance = Number.isInteger(progress) ? 0.5 : 0.06;
    if (Math.abs(progress - (nearest / segments) * 100) <= tolerance) {
      return nearest;
    }
  }
  return rawUnits;
}

/**
 * Calcula las medidas reales en píxeles de una barra de progreso paramétrica:
 * caja de la pista (descontando el borde exterior si está activo), radio de esquina, ancho del relleno
 * activo según `design.progress` (0 a 100 %), configuración del borde opcional (sólido o discontinuo)
 * y, cuando `design.segments` está entre 2 y 12, los bloques iguales estilo historias de Instagram.
 */
export function progressBarGeometry(
  item: Pick<LayerData, "width" | "height" | "ink" | "design">,
  reveal = 1,
) {
  const w = Math.max(1, item.width);
  const h = Math.max(1, item.height);
  const safeReveal = Math.max(0, Math.min(1, Number.isFinite(reveal) ? reveal : 1));
  const rawBorder = item.design?.badgeBorderWidth ?? 0;
  const cut = item.design?.frameCut ?? defaultProgressBarCut;
  const cutFraction = Math.min(50, Math.max(0, cut)) / 100;
  const rawProgress = item.design?.progress ?? defaultProgress;
  const progress = Math.min(progressBarLimits.progress.max, Math.max(progressBarLimits.progress.min, rawProgress)) * safeReveal;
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
  let activeSegmentIndex = -1;
  if (segments > 1) {
    const segTrackWidth = Math.max(1, segWidth - strokeWidth);
    const segRadius = Math.min(segTrackWidth, trackHeight) * cutFraction;
    const segInnerWidth = Math.max(0, segWidth - innerInset * 2);
    const totalProgressUnits = segmentedProgressUnits(progress, segments);

    for (let index = 0; index < segments; index += 1) {
      const fraction = Math.min(1, Math.max(0, totalProgressUnits - index));
      // Ignora astillas de punto flotante (ej. 42.9 % en 7 segmentos = 3.003 -> 0.003 en el 4.° bloque).
      if (fraction > 0.01) activeSegmentIndex = index;
    }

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
        isActive: index === activeSegmentIndex,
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
    activeSegmentIndex,
    activeSegmentColor: segments > 1 ? item.design?.activeSegmentColor : undefined,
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
