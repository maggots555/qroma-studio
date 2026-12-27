import { barChartGridAxisReserve } from "./barChartGrid";
import { borderDashPattern } from "./badgeBorder";
import {
  chartAxisTextColor,
  chartValueFormatOptions,
  defaultChartRefColor,
  effectiveChartLabels,
  resolveChartItemSolidColor,
  resolveChartValueText,
} from "./chartExtras";
import { measureChartTextWidth } from "./chartRefLabel";
import { normalizeChartScaleValue } from "./chartScale";
import { defaultBarChartCut, defaultChartTrackColor, effectiveChartValues, isBarChartStyle } from "./chartGeometry";
import { defaultGradientEnd } from "./designs";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";

/**
 * Geometría pura para la variante horizontal de `barChart` (`design.chartOrientation: "horizontal"`).
 *
 * Ideal para rankings tipo Rewind, etiquetas de categoría largas y comparativas donde el primer
 * valor va arriba y cada barra crece hacia la derecha desde una línea base vertical compartida.
 * Vive en un módulo hermano para mantener `chartGeometry.ts` sin crecer por encima del tope del repo.
 */

/** Orientaciones admitidas por `barChart` en el documento v1. */
export const chartOrientations = ["vertical", "horizontal"] as const;
export type ChartOrientation = (typeof chartOrientations)[number];

/** Etiquetas en español para el selector de orientación de `barChart` en el inspector. */
export const chartOrientationLabels: Record<ChartOrientation, string> = {
  vertical: "Vertical (columnas)",
  horizontal: "Horizontal (ranking)",
};

/** Indica si una capa `barChart` está configurada en orientación horizontal. */
export function isHorizontalBarChart(
  item: Pick<LayerData, "style" | "design">,
): boolean {
  return isBarChartStyle(item.style) && item.design?.chartOrientation === "horizontal";
}

/** Barra individual horizontal calculada en píxeles locales de la capa. */
export type HorizontalBarItem = {
  index: number;
  value: number;
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  highlighted: boolean;
  /** Color sólido individual cuando se definió `chartColors` o `chartHighlightIndex`; `null` usa el relleno base. */
  solidColor: string | null;
  /** Etiqueta de categoría dibujada a la izquierda de la línea base. */
  label: string;
  /** Valor numérico formateado opcional a la derecha del extremo de la barra. */
  valueText: string;
  /** Coordenada X recomendada para el valor numérico. */
  valueX: number;
  /** Ancho reservado para el valor numérico (px). */
  valueBoxWidth: number;
  /** Centro vertical de la fila para alinear etiqueta, barra y valor. */
  centerY: number;
  trackX: number;
  trackWidth: number;
};

/** Línea vertical de referencia (meta/umbral) para `barChart` horizontal. */
export type HorizontalChartRefLine = {
  x: number;
  value: number;
  label: string;
  color: string;
  labelX: number;
  labelY: number;
  pillWidth: number;
  pillHeight: number;
  fontSize: number;
};

/**
 * Calcula la geometría exacta de `barChart` horizontal en píxeles locales `width × height`:
 * columna izquierda de etiquetas medida con el ancho real de la tipografía (acotada al 40 % del ancho),
 * pistas horizontales, barras redondeadas en el extremo derecho, valores alineados y línea vertical de referencia.
 */
export function horizontalBarChartGeometry(
  item: Pick<LayerData, "width" | "height" | "style" | "color" | "ink" | "design"> & { font?: LayerData["font"] },
) {
  const w = Math.max(1, item.width);
  const h = Math.max(1, item.height);
  const values = effectiveChartValues(item);
  const count = values.length;
  const maxVal = Math.max(...values, 0);
  const refValue = item.design?.chartRefValue;
  const baseScaleMax = refValue !== undefined ? Math.max(maxVal, refValue) : maxVal;
  // Respeta un techo manual (`design.chartMax`) en rankings horizontales sin recortar barras ni inflarlo automáticamente.
  const hasExplicitMax = item.design?.chartMax !== undefined;
  const rawScaleMax = hasExplicitMax ? Math.max(baseScaleMax, item.design!.chartMax!) : baseScaleMax;
  const labels = effectiveChartLabels(item);
  const showValues = Boolean(item.design?.chartShowValues);
  const hasLabels = labels !== null;

  const gap = count > 1 ? Math.max(4, Math.min(20, (h / count) * 0.28)) : 0;
  const refFontSize = Math.max(10, Math.min(16, Math.round(Math.min(h * 0.068, 15))));
  const hasRefLabel = refValue !== undefined && Boolean(item.design?.chartRefLabel?.trim());
  const customFontSize = item.design?.chartFontSize;
  const fontFamily = item.font ? canvasFont(item.font) : undefined;
  const measureWidth = (text: string, size: number, bold = true) => measureChartTextWidth(text, size, fontFamily, bold);
  const valueFormat = item.design?.chartFormat ?? "number";
  const valueFormatOpts = chartValueFormatOptions(item.design);
  const scaleMode = item.design?.chartScale ?? "linear";
  const useNiceScale = Boolean(item.design?.chartShowGrid || item.design?.chartShowGridLabels);
  // Reserva una banda inferior discreta y redondea el techo en guías lineales (salvo si `chartMax` lo fija).
  const gridAxis = barChartGridAxisReserve({
    showLabels: Boolean(item.design?.chartShowGridLabels),
    scaleMax: rawScaleMax,
    format: valueFormat,
    formatOpts: valueFormatOpts,
    orientation: "horizontal",
    width: w,
    height: h,
    customFontSize,
    scale: scaleMode,
    useNiceScale,
    lockMax: hasExplicitMax,
    tickStep: item.design?.chartTickStep,
    measureWidth,
  });
  const scaleMax = gridAxis.scaleMax;
  const topPad = hasRefLabel ? refFontSize + 14 : Math.max(2, Math.round(h * 0.03));
  const bottomPad = Math.max(2, Math.round(h * 0.03)) + gridAxis.bottomBand;
  const plotHeight = Math.max(4, h - topPad - bottomPad);
  const barHeight = Math.max(4, (plotHeight - gap * Math.max(0, count - 1)) / Math.max(1, count));
  const rowHeight = barHeight + gap * 0.8;

  const valueFontSize = showValues
    ? (customFontSize !== undefined
      ? Math.round(customFontSize)
      : Math.max(10, Math.min(22, Math.round(Math.min(barHeight * 0.56, w * 0.045)))))
    : 0;
  const labelFontSize = hasLabels
    ? (customFontSize !== undefined
      ? Math.max(8, Math.round(customFontSize * 0.92))
      : Math.max(10, Math.min(20, Math.round(Math.min(barHeight * 0.54, w * 0.044)))))
    : 0;

  const formattedValues = showValues
    ? values.map((v, i) => resolveChartValueText(i, v, valueFormat, valueFormatOpts, item.design?.chartValueLabels))
    : [];
  const labelTexts = hasLabels ? values.map((_, i) => labels?.[i]?.trim() ?? "") : [];

  // Reserva ancho para las etiquetas de categoría a la izquierda (máx. 38 % de la caja).
  const maxLabelW = hasLabels
    ? Math.max(...labelTexts.map((txt) => (txt ? measureWidth(txt, labelFontSize, true) : 0)), 0)
    : 0;
  const labelGap = hasLabels ? 12 : 0;
  const labelColumnWidth = hasLabels ? Math.min(w * 0.38, Math.max(36, Math.ceil(maxLabelW + 6))) : 0;

  // Reserva ancho para los valores numéricos a la derecha (máx. 26 % de la caja).
  const maxValueW = showValues
    ? Math.max(...formattedValues.map((txt) => (txt ? measureWidth(txt, valueFontSize, true) : 0)), 0)
    : 0;
  const valueGap = showValues ? 10 : 0;
  const valueColumnWidth = showValues ? Math.min(w * 0.26, Math.max(32, Math.ceil(maxValueW + 8))) : 0;

  const baselineThickness = Math.max(2, Math.min(4, Math.round(Math.min(w, h) * 0.015)));
  const baselineX = labelColumnWidth + labelGap + baselineThickness / 2;
  const plotX = labelColumnWidth + labelGap + baselineThickness;
  const plotWidth = Math.max(8, w - plotX - valueGap - valueColumnWidth - 2);

  const rawBorder = item.design?.badgeBorderWidth ?? 0;
  const strokeWidth = rawBorder > 0 ? Math.min(rawBorder, Math.min(barHeight, plotWidth) * 0.22) : 0;
  const inset = strokeWidth / 2;
  const cut = Math.min(50, Math.max(0, item.design?.frameCut ?? defaultBarChartCut)) / 100;
  const highlightIndex = item.design?.chartHighlightIndex;

  const bars: HorizontalBarItem[] = values.map((value, index) => {
    const ratio = normalizeChartScaleValue(value, 0, scaleMax, scaleMode);
    // Conserva un mínimo visible (4 px) incluso en valores 0 para no perder su fila en el ranking.
    const rawWidth = value <= 0 ? Math.min(plotWidth, 4) : Math.max(6, plotWidth * ratio);
    const width = Math.max(1, rawWidth - strokeWidth);
    const height = Math.max(1, barHeight - strokeWidth);
    const y = topPad + index * (barHeight + gap) + inset;
    const x = plotX + inset;
    const radius = Math.min(height * cut, height / 2, width / 2);
    const highlighted = highlightIndex === index;
    const valueText = formattedValues[index] ?? "";
    const textW = showValues ? Math.min(valueColumnWidth, Math.ceil(measureWidth(valueText, valueFontSize, true) + 6)) : 0;
    // Coloca el valor inmediatamente a la derecha de la barra; si no hay espacio libre al final, se mantiene en la columna derecha.
    const preferredValueX = plotX + rawWidth + valueGap;
    const maxValueX = Math.max(plotX, w - Math.max(textW, valueColumnWidth));
    return {
      index,
      value,
      x,
      y,
      width,
      height,
      radius,
      highlighted,
      solidColor: resolveChartItemSolidColor(item, index, highlighted),
      label: labelTexts[index] ?? "",
      valueText,
      valueX: Math.min(preferredValueX, maxValueX),
      valueBoxWidth: Math.max(24, valueColumnWidth),
      centerY: topPad + index * (barHeight + gap) + barHeight / 2,
      trackX: plotX,
      trackWidth: plotWidth,
    };
  });

  const refLabel = item.design?.chartRefLabel?.trim() ?? "";
  let refLine: HorizontalChartRefLine | null = null;
  if (refValue !== undefined) {
    const refRatio = Math.max(0, Math.min(1, normalizeChartScaleValue(refValue, 0, scaleMax, scaleMode)));
    const refX = plotX + plotWidth * refRatio;
    const pillWidth = refLabel ? Math.min(plotWidth + valueColumnWidth, Math.max(36, Math.ceil(measureWidth(refLabel, refFontSize, true) + 18))) : 0;
    const pillHeight = refLabel ? refFontSize + 8 : 0;
    const labelX = Math.max(plotX, Math.min(w - pillWidth, refX - pillWidth / 2));
    refLine = {
      x: refX,
      value: refValue,
      label: refLabel,
      color: item.design?.chartRefColor ?? defaultChartRefColor,
      labelX,
      labelY: Math.max(0, topPad - pillHeight - 4),
      pillWidth,
      pillHeight,
      fontSize: refFontSize,
    };
  }

  return {
    bars,
    baselineX,
    baselineThickness,
    topPad,
    bottomPad,
    plotX,
    plotWidth,
    plotHeight,
    gridAxis,
    labelColumnWidth,
    rowHeight,
    showValues,
    hasLabels,
    valueFontSize,
    labelFontSize,
    refLine,
    textColor: chartAxisTextColor(item),
    trackColor: item.design?.trackColor ?? defaultChartTrackColor,
    highlightColor: item.design?.endColor ?? defaultGradientEnd,
    strokeWidth,
    stroke: strokeWidth > 0 ? (item.design?.badgeBorderColor ?? item.ink) : undefined,
    dash: borderDashPattern(item.design?.badgeBorderDash, strokeWidth),
  };
}
