import { chartAxisTextColor } from "./chartExtras";
import { defaultGradientEnd } from "./designs";
import type { LayerData } from "./model";

/**
 * Geometría pura para `progressRing` (anillo KPI compacto del grupo `Infografía`).
 *
 * Reutiliza `design.progress` (0..100 %, defecto 68.5), `design.arcThickness` (8..60 %, defecto 22),
 * `design.angle` (0..360° de inicio, defecto 0° = arriba), `design.trackColor`, `design.chartCenterText`,
 * `design.chartCenterSubtext`, `design.chartDecimals`, `design.chartPercentSpace`, `design.chartLabelColor`,
 * `design.chartFontSize`, `design.gradientFill` y `design.endColor` — sin ampliar el documento v1.
 */

export const defaultProgressRingPercent = 68.5;
export const defaultProgressRingThickness = 22;
export const defaultProgressRingTrackColor = "#e2e8f0";

/** Comprueba si el estilo corresponde al anillo KPI compacto (`progressRing`). */
export function isProgressRingStyle(style: string): style is "progressRing" {
  return style === "progressRing";
}

/** Convierte un ángulo en grados (0° = arriba / 12 en punto, sentido horario) a coordenadas cartesianas. */
function polarPoint(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + radius * Math.cos(rad), y: cy + radius * Math.sin(rad) };
}

/** Construye una ruta SVG abierta de arco circular centrado entre `startDeg` y `startDeg + sweepDeg`. */
function arcStrokePath(cx: number, cy: number, radius: number, startDeg: number, sweepDeg: number): string {
  const clamped = Math.max(0, Math.min(360, sweepDeg));
  if (clamped <= 0.01) return "";
  if (clamped >= 359.9) {
    // Un círculo exacto de 360° se traza en dos arcos de 180° para evitar colapso en SVG/Konva.
    const a = polarPoint(cx, cy, radius, startDeg);
    const b = polarPoint(cx, cy, radius, startDeg + 180);
    return `M${a.x.toFixed(2)} ${a.y.toFixed(2)} A${radius.toFixed(2)} ${radius.toFixed(2)} 0 1 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)} A${radius.toFixed(2)} ${radius.toFixed(2)} 0 1 1 ${a.x.toFixed(2)} ${a.y.toFixed(2)}`;
  }
  const start = polarPoint(cx, cy, radius, startDeg);
  const end = polarPoint(cx, cy, radius, startDeg + clamped);
  const largeArc = clamped > 180 ? 1 : 0;
  return `M${start.x.toFixed(2)} ${start.y.toFixed(2)} A${radius.toFixed(2)} ${radius.toFixed(2)} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

/**
 * Calcula la geometría exacta de `progressRing` dentro de `width × height`:
 * radio máximo centrado, grosor del trazo, ruta SVG del arco activo, texto central formateado y subtítulo.
 */
export function progressRingGeometry(
  item: Pick<LayerData, "width" | "height" | "color" | "ink" | "design">,
) {
  const w = Math.max(24, item.width);
  const h = Math.max(24, item.height);
  const progress = Math.max(0, Math.min(100, item.design?.progress ?? defaultProgressRingPercent));
  const thicknessPct = Math.max(8, Math.min(60, item.design?.arcThickness ?? defaultProgressRingThickness));
  const startAngle = item.design?.angle ?? 0;
  const outerRadius = Math.max(10, Math.min(w, h) / 2 - 2);
  const strokeWidth = Math.max(4, (outerRadius * thicknessPct) / 100);
  const radius = Math.max(4, outerRadius - strokeWidth / 2);
  const innerRadius = Math.max(4, outerRadius - strokeWidth);
  const cx = w / 2;
  const cy = h / 2;
  const sweepDeg = (progress / 100) * 360;

  const decimals = item.design?.chartDecimals;
  const percentUnit = item.design?.chartPercentSpace ? "\u00a0%" : "%";
  const formattedProgress = decimals !== undefined
    ? `${progress.toFixed(decimals)}${percentUnit}`
    : `${Number.isInteger(progress) ? progress : Number(progress.toFixed(1))}${percentUnit}`;
  const centerText = item.design?.chartCenterText?.trim() || formattedProgress;
  const centerSubtext = item.design?.chartCenterSubtext?.trim() ?? "";
  const customFontSize = item.design?.chartFontSize;
  const centerFontSize = customFontSize !== undefined
    ? Math.round(customFontSize)
    : Math.max(12, Math.min(64, Math.round(innerRadius * (centerText.length > 5 ? 0.44 : 0.54))));
  const subFontSize = centerSubtext
    ? Math.max(9, Math.min(24, Math.round(centerFontSize * 0.34)))
    : 0;
  // Cuando `design.chartShowValues` está activo, muestra el complemento restante (ej. "35.8 % por igualar").
  const showRemainder = Boolean(item.design?.chartShowValues);
  const remainder = Math.max(0, Math.round((100 - progress) * 100) / 100);
  const remainderBody = decimals !== undefined
    ? `${remainder.toFixed(decimals)}${percentUnit}`
    : `${Number.isInteger(remainder) ? remainder : Number(remainder.toFixed(1))}${percentUnit}`;
  const remainderLabel = item.design?.chartLabels?.[1]?.trim() || "restante";
  const remainderText = showRemainder ? `${remainderBody} ${remainderLabel}` : "";
  const remainderFontSize = remainderText
    ? Math.max(8, Math.min(20, Math.round(centerFontSize * 0.26)))
    : 0;

  return {
    cx,
    cy,
    radius,
    innerRadius,
    strokeWidth,
    progress,
    sweepDeg,
    startAngle,
    activePath: arcStrokePath(cx, cy, radius, startAngle, sweepDeg),
    color: item.color,
    endColor: item.design?.endColor ?? defaultGradientEnd,
    gradientFill: Boolean(item.design?.gradientFill),
    trackColor: item.design?.trackColor ?? defaultProgressRingTrackColor,
    textColor: item.design?.chartLabelColor ?? chartAxisTextColor(item),
    centerText,
    centerSubtext,
    centerFontSize,
    subFontSize,
    remainderText,
    remainderFontSize,
    centerMaxWidth: Math.max(24, innerRadius * 1.72),
  };
}
