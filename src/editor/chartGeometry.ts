import type { z } from "zod";
import { barChartGridAxisReserve } from "./barChartGrid";
import { borderDashPattern } from "./badgeBorder";
import { validateChartAxisTitlesDesign } from "./chartAxisTitles";
import { validateChartFootnoteDesign } from "./chartFootnote";
import {
  chartAxisTextColor,
  chartValueFormatOptions,
  defaultChartRefColor,
  effectiveChartLabels,
  extendedChartFieldError,
  firstChartDesignField,
  resolveChartItemSolidColor,
  resolveChartValueText,
} from "./chartExtras";
import {
  buildChartRefLine,
  measureChartTextWidth,
} from "./chartRefLabel";
import { defaultGradientEnd } from "./designs";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { normalizeChartScaleValue } from "./chartScale";
import { chartSeriesValidationError, isMultiSeriesStyle } from "./multiSeriesChart";
import { hasValidSparklineXValues } from "./sparklineScale";
import { chartLimits } from "./chartLimits";
export { chartLimits };
export { sparklineGeometry, type SparklinePoint } from "./sparklineGeometry";

/**
 * Geometría pura y validación para las gráficas paramétricas de datos (`barChart` y `sparkline`).
 *
 * Ambas viven en el grupo «Infografía» y consumen una serie real de 2 a 12 valores numéricos
 * (`design.chartValues`), adaptándose limpiamente a cualquier proporción de caja en el lienzo,
 * el inspector, las recetas y la exportación PNG.
 */

/** Serie inicial equilibrada para una gráfica de barras recién agregada. */
export const defaultBarChartValues: readonly number[] = [38, 62, 50, 84, 72, 96];

/** Serie inicial ascendente para una gráfica de tendencia (sparkline) recién agregada. */
export const defaultSparklineValues: readonly number[] = [28, 42, 36, 58, 52, 78, 92];

/** Redondeo superior porcentual por defecto en las barras de `barChart`. */
export const defaultBarChartCut = 18;

/** Color suave por defecto para pistas y guías horizontales de referencia. */
export const defaultChartTrackColor = "#94a3b8";

/** Comprueba si el estilo corresponde a la gráfica paramétrica de barras. */
export function isBarChartStyle(style: string): style is "barChart" {
  return style === "barChart";
}

/** Comprueba si el estilo corresponde a la gráfica paramétrica de tendencia (sparkline). */
export function isSparklineStyle(style: string): style is "sparkline" {
  return style === "sparkline";
}

/** Comprueba si el estilo corresponde a la gráfica paramétrica de dona / anillo. */
export function isDonutChartStyle(style: string): style is "donutChart" {
  return style === "donutChart";
}

/** Comprueba si el estilo es una gráfica paramétrica con datos reales. */
export function isChartStyle(style: string): style is "barChart" | "sparkline" | "donutChart" | "stackedBar" | "pictogramChart" | "groupedBar" | "multiLine" | "dumbbellChart" | "funnelChart" | "progressRing" | "waffleChart" {
  return isBarChartStyle(style) || isSparklineStyle(style) || isDonutChartStyle(style) || style === "stackedBar" || style === "pictogramChart" || style === "funnelChart" || style === "progressRing" || style === "waffleChart" || isMultiSeriesStyle(style);
}

/** Devuelve los valores efectivos de la gráfica, recurriendo al ejemplo por defecto si aún no se fijaron. */
export function effectiveChartValues(item: Pick<LayerData, "style" | "design">): readonly number[] {
  const custom = item.design?.chartValues;
  if (custom && custom.length >= chartLimits.minItems) return custom;
  if (isDonutChartStyle(item.style)) return [42, 28, 18, 12];
  if (item.style === "stackedBar") return [42, 33, 25];
  if (item.style === "pictogramChart") return [40, 60];
  if (item.style === "funnelChart") return [100, 62, 34, 18];
  if (item.style === "waffleChart") return [64, 36];
  if (item.style === "progressRing") return [68.5, 31.5];
  return isSparklineStyle(item.style) ? defaultSparklineValues : defaultBarChartValues;
}

/** Formatea una lista numérica como cadena legible separada por comas para el inspector. */
export function formatChartValuesInput(values: readonly number[]): string {
  return values.map((v) => (Number.isInteger(v) ? String(v) : Number(v.toFixed(2)).toString())).join(", ");
}

/**
 * Parsea una cadena de números separados por comas o espacios (ej. `"24, 48, 35, 90"`) en una serie válida.
 * Devuelve `{ values }` si cumple los límites del contrato v1, o `{ error }` con mensaje claro en español.
 */
export function parseChartValuesInput(raw: string): { values: number[] } | { error: string } {
  const tokens = raw.split(/[\s,;]+/).map((part) => part.trim()).filter(Boolean);
  if (tokens.length < chartLimits.minItems) {
    return { error: `Escribe al menos ${chartLimits.minItems} valores numéricos.` };
  }
  if (tokens.length > chartLimits.maxItems) {
    return { error: `Usa como máximo ${chartLimits.maxItems} valores.` };
  }
  const values: number[] = [];
  for (const token of tokens) {
    const parsed = Number(token);
    if (!Number.isFinite(parsed) || parsed < chartLimits.minValue || parsed > chartLimits.maxValue) {
      return { error: `«${token}» debe ser un número entre 0 y ${chartLimits.maxValue.toLocaleString("es-MX")}.` };
    }
    values.push(parsed);
  }
  return { values };
}

/** Línea horizontal de referencia (umbral o meta) calculada en píxeles locales de la gráfica. */
export type ChartReferenceLine = {
  y: number;
  value: number;
  label: string;
  color: string;
  /** Coordenada X y Y de la pastilla de texto, ubicadas para evitar tapar valores o la curva. */
  labelX: number;
  labelY: number;
  pillWidth: number;
  pillHeight: number;
  fontSize: number;
};

/** Barra individual calculada en píxeles locales de la capa para `barChart`. */
export type BarChartBar = {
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
  /** Etiqueta corta opcional bajo la línea base. */
  label: string;
  /** Valor numérico formateado opcional sobre la barra. */
  valueText: string;
  /** Coordenada Y recomendada para el valor numérico, despejando líneas de referencia cercanas. */
  valueY: number;
  /** Centro horizontal de la columna para centrar etiquetas y valores. */
  centerX: number;
  trackY: number;
  trackHeight: number;
};

/**
 * Calcula la geometría exacta de `barChart` en píxeles de la caja `width × height`:
 * separación proporcional entre barras, altura normalizada al valor máximo, piso mínimo visible,
 * redondeo superior (`frameCut`), borde opcional, barra destacada (`chartHighlightIndex`),
 * colores individuales (`chartColors`) y bandas reservadas para valores y etiquetas (`chartShowValues`, `chartLabels`).
 */
export function barChartGeometry(
  item: Pick<LayerData, "width" | "height" | "style" | "color" | "ink" | "design"> & { font?: LayerData["font"] },
) {
  const w = Math.max(1, item.width);
  const h = Math.max(1, item.height);
  const values = effectiveChartValues(item);
  const count = values.length;
  const maxVal = Math.max(...values, 0);
  const refValue = item.design?.chartRefValue;
  const baseScaleMax = refValue !== undefined ? Math.max(maxVal, refValue) : maxVal;
  // Si se fijó `design.chartMax`, el techo queda bloqueado al menos al valor mayor para no recortar ninguna barra.
  const hasExplicitMax = item.design?.chartMax !== undefined;
  const rawScaleMax = hasExplicitMax ? Math.max(baseScaleMax, item.design!.chartMax!) : baseScaleMax;
  const labels = effectiveChartLabels(item);
  const showValues = Boolean(item.design?.chartShowValues);
  const hasLabels = labels !== null;
  const customFontSize = item.design?.chartFontSize;

  const valueFormat = item.design?.chartFormat ?? "number";
  const valueFormatOpts = chartValueFormatOptions(item.design);
  const fontFamily = item.font ? canvasFont(item.font) : undefined;
  const measureWidth = (text: string, size: number, bold = true) => measureChartTextWidth(text, size, fontFamily, bold);
  const scaleMode = item.design?.chartScale ?? "linear";
  const useNiceScale = Boolean(item.design?.chartShowGrid || item.design?.chartShowGridLabels);
  // Reserva un carril izquierdo y redondea el techo cuando se activan guías lineales (salvo si `chartMax` lo fija).
  const gridAxis = barChartGridAxisReserve({
    showLabels: Boolean(item.design?.chartShowGridLabels), scaleMax: rawScaleMax, format: valueFormat, formatOpts: valueFormatOpts,
    orientation: "vertical", width: w, height: h, customFontSize, scale: scaleMode, useNiceScale, lockMax: hasExplicitMax, tickStep: item.design?.chartTickStep, measureWidth,
  });
  const scaleMax = gridAxis.scaleMax;
  const plotX = gridAxis.leftPad;
  const plotWidth = Math.max(8, w - plotX);
  const gap = count > 1 ? Math.max(4, Math.min(28, (plotWidth / count) * 0.28)) : 0;
  const barWidth = Math.max(4, (plotWidth - gap * (count - 1)) / count);
  const slotWidth = Math.max(barWidth, barWidth + gap * 0.8);

  // Reserva bandas superior e inferior solo cuando hay valores o etiquetas activas; si no, conserva las medidas previas.
  const valueFontSize = showValues
    ? (customFontSize !== undefined ? Math.round(customFontSize) : Math.max(10, Math.min(22, Math.round(Math.min(h * 0.085, slotWidth * 0.36)))))
    : 0;
  const labelFontSize = hasLabels
    ? (customFontSize !== undefined ? Math.max(8, Math.round(customFontSize * 0.92)) : Math.max(10, Math.min(20, Math.round(Math.min(h * 0.08, slotWidth * 0.34)))))
    : 0;
  const baselineThickness = Math.max(2, Math.min(4, Math.round(h * 0.015)));
  const valueBand = showValues ? Math.round(valueFontSize * 1.45) + 4 : 0;
  const labelBand = hasLabels ? Math.round(labelFontSize * 1.45) + 6 : 0;
  const topPad = Math.max(2, Math.round(h * 0.03)) + valueBand;
  const bottomPad = baselineThickness + Math.max(4, Math.round(h * 0.03)) + labelBand;
  const plotHeight = Math.max(4, h - topPad - bottomPad);
  const baselineY = h - labelBand - baselineThickness / 2;
  const labelY = baselineY + baselineThickness / 2 + 5;

  const rawBorder = item.design?.badgeBorderWidth ?? 0;
  const strokeWidth = rawBorder > 0 ? Math.min(rawBorder, Math.min(barWidth, plotHeight) * 0.22) : 0;
  const inset = strokeWidth / 2;
  const cut = Math.min(50, Math.max(0, item.design?.frameCut ?? defaultBarChartCut)) / 100;
  const highlightIndex = item.design?.chartHighlightIndex;

  const bars: BarChartBar[] = values.map((value, index) => {
    const ratio = normalizeChartScaleValue(value, 0, scaleMax, scaleMode);
    // Conserva una barra mínima visible (4 px) incluso en valores 0 para no perder su posición en la serie.
    const rawHeight = value <= 0 ? Math.min(plotHeight, 4) : Math.max(6, plotHeight * ratio);
    const height = Math.max(1, rawHeight - strokeWidth);
    const width = Math.max(1, barWidth - strokeWidth);
    const x = plotX + index * (barWidth + gap) + inset;
    const y = topPad + (plotHeight - rawHeight) + inset;
    const radius = Math.min(width * cut, height / 2, width / 2);
    const highlighted = highlightIndex === index;
    return {
      index, value, x, y, width, height, radius, highlighted,
      solidColor: resolveChartItemSolidColor(item, index, highlighted),
      label: labels?.[index]?.trim() ?? "",
      valueText: showValues
        ? resolveChartValueText(index, value, valueFormat, valueFormatOpts, item.design?.chartValueLabels)
        : "",
      valueY: Math.max(0, y - valueFontSize * 1.32 - 2),
      centerX: plotX + index * (barWidth + gap) + barWidth / 2,
      trackY: topPad, trackHeight: plotHeight,
    };
  });

  const refFontSize = Math.max(10, Math.min(18, Math.round(Math.min(h * 0.068, 16))));
  const refLine: ChartReferenceLine | null = refValue !== undefined
    ? buildChartRefLine({
      refY: topPad + plotHeight * (1 - Math.max(0, Math.min(1, normalizeChartScaleValue(refValue, 0, scaleMax, scaleMode)))),
      refValue, label: item.design?.chartRefLabel?.trim() ?? "", color: item.design?.chartRefColor ?? defaultChartRefColor,
      fontSize: refFontSize, areaX: plotX, areaW: plotWidth, minY: 0, maxY: baselineY - 2, maxHeight: h,
      showValues, valHeight: valueFontSize * 1.2, items: bars,
      valueBoxOf: (bar) => {
        const textW = Math.min(slotWidth, measureWidth(bar.valueText, valueFontSize) + 4);
        return { x: bar.centerX - textW / 2, y: bar.valueY, width: textW, height: valueFontSize * 1.2 };
      },
      shapeBoxes: bars.map((bar) => ({ x: bar.x, y: bar.y, width: bar.width, height: bar.height })),
      seamXs: bars.slice(0, -1).map((bar, i) => (bar.x + bar.width + bars[i + 1].x) / 2),
      measureWidth,
    })
    : null;

  return {
    bars, baselineY, baselineThickness, plotX, plotWidth, plotY: topPad, plotHeight, gridAxis, slotWidth, showValues, hasLabels, valueFontSize, labelFontSize, labelY, refLine,
    textColor: chartAxisTextColor(item),
    trackColor: item.design?.trackColor ?? defaultChartTrackColor,
    highlightColor: item.design?.endColor ?? defaultGradientEnd,
    strokeWidth,
    stroke: strokeWidth > 0 ? (item.design?.badgeBorderColor ?? item.ink) : undefined,
    dash: borderDashPattern(item.design?.badgeBorderDash, strokeWidth),
  };
}

/**
 * Valida dentro de `documentSchema` que los ajustes de datos (`chartValues`, `chartColors`, `chartLabels`,
 * `chartShowValues`, `chartLabelColor`, `chartShowArea`, `chartShowDots`, `chartSmooth`, `chartHighlightIndex`)
 * solo se guarden en gráficas `barChart`, `sparkline` o `donutChart` y que el índice destacado exista dentro de la serie.
 */
export function validateChartDesign(item: LayerData, index: number, ctx: z.RefinementCtx) {
  const design = item.design;
  if (!design) return;
  validateChartFootnoteDesign(item, index, ctx);
  validateChartAxisTitlesDesign(item, index, ctx);
  const chartField = firstChartDesignField(design);
  if (!chartField) return;
  // `timeline` y `table` reutilizan únicamente `chartFontSize` y `chartLabelColor` (más `trackColor`, fuera de `chartDesignKeys`).
  if (item.kind === "graphic" && !item.assetId && (item.style === "timeline" || item.style === "table")) {
    if (chartField === "chartFontSize" || chartField === "chartLabelColor") {
      const otherChartField = Object.entries(design).find(
        ([k, v]) => v !== undefined && k.startsWith("chart") && k !== "chartFontSize" && k !== "chartLabelColor",
      );
      if (!otherChartField) return;
      ctx.addIssue({ code: "custom", path: ["layers", index, "design", otherChartField[0]], message: `${item.style} solo admite chartFontSize, chartLabelColor y trackColor` });
      return;
    }
  }
  if (item.kind !== "graphic" || item.assetId || !isChartStyle(item.style)) {
    ctx.addIssue({
      code: "custom", path: ["layers", index, "design", chartField],
      message: "Usa los ajustes de datos de gráfica solo en barChart, groupedBar, sparkline, multiLine, dumbbellChart, donutChart, stackedBar, pictogramChart, funnelChart, progressRing o waffleChart sin imagen",
    });
    return;
  }
  const seriesError = chartSeriesValidationError(item.style, design.chartSeries);
  if (seriesError) {
    ctx.addIssue({ code: "custom", path: ["layers", index, "design", "chartSeries"], message: seriesError });
    return;
  }
  const extendedError = extendedChartFieldError(item.style, design);
  if (extendedError) {
    ctx.addIssue({ code: "custom", path: ["layers", index, "design", extendedError.field], message: extendedError.message });
    return;
  }
  if (design.chartXValues !== undefined) {
    const values = item.style === "multiLine" && design.chartSeries?.length
      ? design.chartSeries[0].values
      : effectiveChartValues(item);
    if (!hasValidSparklineXValues(values, design.chartXValues)) {
      ctx.addIssue({
        code: "custom", path: ["layers", index, "design", "chartXValues"],
        message: `chartXValues debe tener ${values.length} números estrictamente crecientes (uno por cada valor de la serie)`,
      });
      return;
    }
  }
  if (design.chartMin !== undefined) {
    // En gráficas multi-serie que admiten `chartMin` (`multiLine` y `dumbbellChart`), el mínimo real
    // proviene de todas sus series; usar `effectiveChartValues` caería a la serie simple por defecto (38..96).
    const values = (item.style === "multiLine" || item.style === "dumbbellChart") && design.chartSeries?.length
      ? design.chartSeries.flatMap((s) => s.values)
      : effectiveChartValues(item);
    const minData = design.chartRefValue !== undefined ? Math.min(...values, design.chartRefValue) : Math.min(...values);
    const maxData = design.chartRefValue !== undefined ? Math.max(...values, design.chartRefValue) : Math.max(...values);
    if (design.chartMin > minData) {
      ctx.addIssue({
        code: "custom", path: ["layers", index, "design", "chartMin"],
        message: `chartMin (${design.chartMin}) supera el valor mínimo de la gráfica (${minData}); usa un valor menor o igual a ${minData}`,
      });
      return;
    }
    if (design.chartMin >= maxData) {
      ctx.addIssue({
        code: "custom", path: ["layers", index, "design", "chartMin"],
        message: `chartMin (${design.chartMin}) debe ser menor que el valor máximo de la gráfica (${maxData})`,
      });
      return;
    }
  }
  if (design.chartMax !== undefined) {
    const values = effectiveChartValues(item);
    const maxData = design.chartRefValue !== undefined ? Math.max(...values, design.chartRefValue) : Math.max(...values);
    if (design.chartMax <= 0) {
      ctx.addIssue({
        code: "custom", path: ["layers", index, "design", "chartMax"],
        message: `chartMax (${design.chartMax}) debe ser mayor que 0`,
      });
      return;
    }
    if (design.chartMax < maxData) {
      ctx.addIssue({
        code: "custom", path: ["layers", index, "design", "chartMax"],
        message: `chartMax (${design.chartMax}) es menor que el valor máximo de la gráfica (${maxData}); usa un valor mayor o igual a ${maxData}`,
      });
      return;
    }
  }
  if (design.chartCallouts?.length) {
    const isMulti = item.style === "multiLine" && Boolean(design.chartSeries?.length);
    for (let ci = 0; ci < design.chartCallouts.length; ci += 1) {
      const callout = design.chartCallouts[ci];
      if (isMulti) {
        const sIdx = callout.seriesIndex ?? 0;
        const series = design.chartSeries![sIdx];
        if (!series) {
          ctx.addIssue({
            code: "custom", path: ["layers", index, "design", "chartCallouts", ci, "seriesIndex"],
            message: `chartCallouts[${ci}].seriesIndex (${sIdx}) supera las ${design.chartSeries!.length} series disponibles`,
          });
          return;
        }
        if (callout.index >= series.values.length) {
          ctx.addIssue({
            code: "custom", path: ["layers", index, "design", "chartCallouts", ci, "index"],
            message: `chartCallouts[${ci}].index (${callout.index}) supera los ${series.values.length} puntos de la serie`,
          });
          return;
        }
      } else {
        const values = effectiveChartValues(item);
        if (callout.index >= values.length) {
          ctx.addIssue({
            code: "custom", path: ["layers", index, "design", "chartCallouts", ci, "index"],
            message: `chartCallouts[${ci}].index (${callout.index}) supera los ${values.length} valores de la gráfica`,
          });
          return;
        }
      }
    }
  }
  if (design.chartHighlightIndex !== undefined) {
    const values = effectiveChartValues(item);
    if (design.chartHighlightIndex >= values.length) {
      ctx.addIssue({
        code: "custom", path: ["layers", index, "design", "chartHighlightIndex"],
        message: `El índice destacado (${design.chartHighlightIndex}) supera los ${values.length} valores de la gráfica`,
      });
    }
  }
}
