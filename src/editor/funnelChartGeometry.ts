import {
  chartAxisTextColor,
  chartValueFormatOptions,
  contrastInkOnHex,
  customChartColors,
  effectiveChartLabels,
  resolveChartItemSolidColor,
  resolveChartValueText,
} from "./chartExtras";
import { defaultChartTrackColor, effectiveChartValues } from "./chartGeometry";
import { measureChartTextWidth } from "./chartRefLabel";
import { normalizeChartScaleValue } from "./chartScale";
import { defaultGradientEnd } from "./designs";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";

/**
 * Geometría pura para `funnelChart` (gráfica de embudo / caída entre etapas del grupo `Infografía`).
 *
 * Dibuja trapecios centrados de arriba hacia abajo cuyo ancho sigue la escala lineal o logarítmica
 * respecto al valor máximo. Reutiliza `chartValues`, `chartColors`, `chartLabels`, `chartValueLabels`,
 * `chartShowValues`, `chartFormat`, `chartScale`, `chartDecimals`, `chartPrefix`, `chartSuffix`,
 * `chartPercentSpace`, `chartHighlightIndex`, `chartLabelColor`, `chartFontSize`, `trackColor` y `frameCut`.
 */

/** Serie de ejemplo equilibrada para un embudo recién agregado desde la galería. */
export const defaultFunnelChartValues: readonly number[] = [100, 62, 34, 18];

/** Comprueba si el estilo corresponde a la gráfica paramétrica de embudo (`funnelChart`). */
export function isFunnelChartStyle(style: string): style is "funnelChart" {
  return style === "funnelChart";
}

/** Etapa individual calculada en píxeles locales de la capa para `funnelChart`. */
export type FunnelStage = {
  index: number;
  value: number;
  label: string;
  valueText: string;
  /** Porcentaje de retención respecto a la etapa anterior (`"↓ 56%"` / `""` en la primera etapa). */
  stepRateText: string;
  color: string;
  /** Tinta de contraste automático para texto interior sobre el trapecio. */
  insideTextColor: string;
  /** Ruta SVG cerrada del trapecio centrado. */
  path: string;
  y: number;
  height: number;
  topWidth: number;
  bottomWidth: number;
  centerX: number;
  centerY: number;
  /** Indica si el valor cabe cómodamente dentro del trapecio; si no, se alinea a la derecha. */
  valueFitsInside: boolean;
  /** Posición X alternativa cuando el valor se dibuja a la derecha del embudo estrecho. */
  outsideValueX: number;
  /** Posición Y de la pastilla de retención ubicada en el espacio entre la etapa anterior y la actual. */
  stepBadgeY: number;
};

/** Paleta escalonada por defecto cuando no se definen `chartColors` ni degradado. */
const fallbackFunnelPalette = ["#3f6e5c", "#264c5e", "#c98a2c", "#b83a4b", "#64748b", "#7c3aed"];

/** Calcula la ruta SVG de un trapecio centrado con esquinas suavizadas opcionales. */
function trapezoidPath(
  cx: number,
  y: number,
  h: number,
  topW: number,
  bottomW: number,
): string {
  const xTL = cx - topW / 2;
  const xTR = cx + topW / 2;
  const xBR = cx + bottomW / 2;
  const xBL = cx - bottomW / 2;
  return `M${xTL.toFixed(2)} ${y.toFixed(2)} L${xTR.toFixed(2)} ${y.toFixed(2)} L${xBR.toFixed(2)} ${(y + h).toFixed(2)} L${xBL.toFixed(2)} ${(y + h).toFixed(2)} Z`;
}

/**
 * Calcula la geometría completa de `funnelChart` dentro de `width × height`:
 * columna opcional de etiquetas a la izquierda, columna de retención entre pasos a la derecha,
 * trapecios centrados proporcionales y colores individuales con contraste WCAG automático.
 */
export function funnelChartGeometry(
  item: Pick<LayerData, "width" | "height" | "style" | "color" | "ink" | "design"> & { font?: LayerData["font"] },
) {
  const w = Math.max(40, item.width);
  const h = Math.max(40, item.height);
  const values = effectiveChartValues(item);
  const count = values.length;
  const maxVal = Math.max(...values, 1);
  const labels = effectiveChartLabels(item);
  const hasLabels = labels !== null;
  const showValues = Boolean(item.design?.chartShowValues);
  const valueFormat = item.design?.chartFormat ?? "number";
  const valueFormatOpts = chartValueFormatOptions(item.design);
  const scaleMode = item.design?.chartScale ?? "linear";
  const decimals = item.design?.chartDecimals ?? 0;
  const percentUnit = item.design?.chartPercentSpace ? "\u00a0%" : "%";
  const fontFamily = item.font ? canvasFont(item.font) : undefined;
  const measureWidth = (text: string, size: number, bold = true) => measureChartTextWidth(text, size, fontFamily, bold);
  const customFontSize = item.design?.chartFontSize;
  const customColors = customChartColors(item);
  const endColor = item.design?.endColor ?? defaultGradientEnd;
  const highlightIndex = item.design?.chartHighlightIndex;

  // Reserva espacio vertical entre etapas (escalado suavemente según `frameCut` si se indicó).
  const rawGapPct = item.design?.frameCut !== undefined ? Math.min(24, Math.max(4, item.design.frameCut * 0.4)) : 12;
  const stageSlotH = h / count;
  const gap = count > 1 ? Math.max(4, Math.min(24, stageSlotH * (rawGapPct / 100))) : 0;
  const stageH = Math.max(12, (h - gap * Math.max(0, count - 1)) / count);

  const valueFontSize = showValues
    ? (customFontSize !== undefined ? Math.round(customFontSize) : Math.max(11, Math.min(22, Math.round(stageH * 0.38))))
    : 0;
  const labelFontSize = hasLabels
    ? (customFontSize !== undefined ? Math.max(9, Math.round(customFontSize * 0.92)) : Math.max(11, Math.min(20, Math.round(stageH * 0.34))))
    : 0;
  const rateFontSize = showValues
    ? Math.max(9, Math.min(15, Math.round((valueFontSize || stageH * 0.3) * 0.78)))
    : 0;

  const formattedValues = showValues
    ? values.map((v, i) => resolveChartValueText(i, v, valueFormat, valueFormatOpts, item.design?.chartValueLabels))
    : values.map(() => "");
  const labelTexts = hasLabels ? values.map((_, i) => labels?.[i]?.trim() ?? "") : values.map(() => "");

  const maxLabelW = hasLabels ? Math.max(...labelTexts.map((t) => (t ? measureWidth(t, labelFontSize, true) : 0)), 0) : 0;
  const labelGap = hasLabels ? 14 : 0;
  const labelColW = hasLabels ? Math.min(w * 0.3, Math.max(48, Math.ceil(maxLabelW + 8))) : 0;

  const rateColW = showValues ? Math.min(w * 0.2, Math.max(76, Math.ceil(measureWidth("↓ 100.0 %", rateFontSize, true) + 20))) : 0;
  const rateGap = showValues ? 12 : 0;

  const funnelLeft = labelColW + labelGap;
  const funnelMaxW = Math.max(36, w - funnelLeft - rateGap - rateColW);
  const cx = funnelLeft + funnelMaxW / 2;
  const minTrapW = Math.max(18, funnelMaxW * 0.14);

  const widthForValue = (val: number) => {
    const ratio = normalizeChartScaleValue(Math.max(0, val), 0, maxVal, scaleMode);
    return minTrapW + (funnelMaxW - minTrapW) * ratio;
  };

  const stages: FunnelStage[] = values.map((value, index) => {
    const topW = widthForValue(value);
    const nextVal = index < count - 1 ? values[index + 1] : value;
    // La última etapa mantiene forma ligeramente afinada para cerrar visualmente el embudo.
    const bottomW = index < count - 1 ? Math.min(topW, widthForValue(nextVal)) : Math.max(minTrapW * 0.72, topW * 0.88);
    const y = index * (stageH + gap);
    const highlighted = highlightIndex === index;
    const solid = resolveChartItemSolidColor(item, index, highlighted);
    const color = customColors
      ? customColors[index % customColors.length]
      : solid ?? (index === 0 ? item.color : fallbackFunnelPalette[index % fallbackFunnelPalette.length]);
    const prevVal = index > 0 ? values[index - 1] : 0;
    let stepRateText = "";
    if (showValues && index > 0 && prevVal > 0) {
      const pct = (Math.max(0, value) / prevVal) * 100;
      const body = decimals > 0 ? pct.toFixed(decimals) : String(Math.round(pct));
      stepRateText = `↓ ${body}${percentUnit}`;
    }
    const valueText = formattedValues[index] ?? "";
    const minWidthAtMid = (topW + bottomW) / 2;
    const neededValueW = valueText ? measureWidth(valueText, valueFontSize, true) + 14 : 0;
    const valueFitsInside = Boolean(valueText) && minWidthAtMid >= neededValueW;
    return {
      index,
      value,
      label: labelTexts[index] ?? "",
      valueText,
      stepRateText,
      color,
      insideTextColor: contrastInkOnHex(color),
      path: trapezoidPath(cx, y, stageH, topW, bottomW),
      y,
      height: stageH,
      topWidth: topW,
      bottomWidth: bottomW,
      centerX: cx,
      centerY: y + stageH / 2,
      valueFitsInside,
      outsideValueX: funnelLeft + funnelMaxW + rateGap,
      stepBadgeY: y - gap / 2,
    };
  });

  return {
    stages,
    hasLabels,
    showValues,
    labelColW,
    rateColW,
    funnelLeft,
    funnelMaxW,
    cx,
    valueFontSize,
    labelFontSize,
    rateFontSize,
    textColor: chartAxisTextColor(item),
    trackColor: item.design?.trackColor ?? defaultChartTrackColor,
    highlightColor: endColor,
    strokeWidth: item.design?.badgeBorderWidth ?? 0,
    strokeColor: item.design?.badgeBorderColor ?? item.ink,
    gap,
  };
}
