import { borderDashPattern } from "./badgeBorder";
import type { LayerData } from "./model";

/** Límites porcentuales del relleno activo de una barra de progreso. */
export const progressBarLimits = {
  progress: { min: 0, max: 100 },
} as const;

export const defaultProgress = 68;
export const defaultTrackColor = "#dce5df";
export const defaultProgressBarCut = 50;

/** Indica si el estilo corresponde a la barra de progreso paramétrica. */
export function isProgressBarStyle(style: string): style is "progressBar" {
  return style === "progressBar";
}

/**
 * Calcula las medidas reales en píxeles de una barra de progreso paramétrica:
 * caja de la pista (descontando el borde exterior si está activo), radio de esquina, ancho del relleno
 * activo según `design.progress` (0 a 100 %) y configuración del borde opcional (sólido o discontinuo).
 */
export function progressBarGeometry(
  item: Pick<LayerData, "width" | "height" | "ink" | "design">,
) {
  const w = Math.max(1, item.width);
  const h = Math.max(1, item.height);
  const rawBorder = item.design?.badgeBorderWidth ?? 0;
  const strokeWidth = rawBorder > 0 ? Math.min(rawBorder, Math.min(w, h) * 0.35) : 0;
  const inset = strokeWidth / 2;
  const trackWidth = Math.max(1, w - strokeWidth);
  const trackHeight = Math.max(1, h - strokeWidth);
  const cut = item.design?.frameCut ?? defaultProgressBarCut;
  const radius = Math.min(trackWidth, trackHeight) * (Math.min(50, Math.max(0, cut)) / 100);
  const rawProgress = item.design?.progress ?? defaultProgress;
  const progress = Math.min(progressBarLimits.progress.max, Math.max(progressBarLimits.progress.min, rawProgress));
  // El relleno vive dentro del borde para que nunca pise el contorno exterior de la barra.
  const innerInset = strokeWidth;
  const innerWidth = Math.max(0, w - innerInset * 2);
  const innerHeight = Math.max(0, h - innerInset * 2);
  const fillWidth = progress <= 0 ? 0 : Math.min(innerWidth, Math.max(0, (innerWidth * progress) / 100));
  // Acota el radio al medio ancho del relleno para que porcentajes muy bajos (1-5 %) nunca deformen las esquinas.
  const fillRadius = Math.min(Math.max(0, radius - inset), fillWidth / 2, innerHeight / 2);
  return {
    inset,
    trackWidth,
    trackHeight,
    radius,
    progress,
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
