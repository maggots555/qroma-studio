import type { z } from "zod";
import { barChartGridAxisReserve } from "./barChartGrid";
import { borderDashPattern } from "./badgeBorder";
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
  sparklineShapeBoxes,
} from "./chartRefLabel";
import { defaultGradientEnd } from "./designs";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { sparklinePeakBand } from "./sparklinePeaks";
import { hasValidSparklineXValues, sparklineNormalizedXs } from "./sparklineScale";

/**
 * Geometría pura y validación para las gráficas paramétricas de datos (`barChart` y `sparkline`).
 *
 * Ambas viven en el grupo «Infografía» y consumen una serie real de 2 a 12 valores numéricos
 * (`design.chartValues`), adaptándose limpiamente a cualquier proporción de caja en el lienzo,
 * el inspector, las recetas y la exportación PNG.
 */

/** Límites del documento v1 para los datos numéricos de las gráficas paramétricas. */
export const chartLimits = {
  minItems: 2,
  maxItems: 12,
  minValue: 0,
  maxValue: 1_000_000,
} as const;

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
export function isChartStyle(style: string): style is "barChart" | "sparkline" | "donutChart" | "stackedBar" | "pictogramChart" {
  return isBarChartStyle(style) || isSparklineStyle(style) || isDonutChartStyle(style) || style === "stackedBar" || style === "pictogramChart";
}

/** Devuelve los valores efectivos de la gráfica, recurriendo al ejemplo por defecto si aún no se fijaron. */
export function effectiveChartValues(item: Pick<LayerData, "style" | "design">): readonly number[] {
  const custom = item.design?.chartValues;
  if (custom && custom.length >= chartLimits.minItems) return custom;
  if (isDonutChartStyle(item.style)) return [42, 28, 18, 12];
  if (item.style === "stackedBar") return [42, 33, 25];
  if (item.style === "pictogramChart") return [40, 60];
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
  const scaleMax = refValue !== undefined ? Math.max(maxVal, refValue) : maxVal;
  const labels = effectiveChartLabels(item);
  const showValues = Boolean(item.design?.chartShowValues);
  const hasLabels = labels !== null;
  const customFontSize = item.design?.chartFontSize;

  const valueFormat = item.design?.chartFormat ?? "number";
  const valueFormatOpts = chartValueFormatOptions(item.design);
  const fontFamily = item.font ? canvasFont(item.font) : undefined;
  const measureWidth = (text: string, size: number, bold = true) => measureChartTextWidth(text, size, fontFamily, bold);
  // Reserva un carril izquierdo para los números de escala cuando `chartShowGridLabels` está activo.
  const gridAxis = barChartGridAxisReserve({
    showLabels: Boolean(item.design?.chartShowGridLabels), scaleMax, format: valueFormat, formatOpts: valueFormatOpts,
    orientation: "vertical", width: w, height: h, customFontSize, measureWidth,
  });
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
    const ratio = scaleMax > 0 ? value / scaleMax : 0;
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
      refY: topPad + plotHeight * (1 - Math.max(0, Math.min(1, scaleMax > 0 ? refValue / scaleMax : 0))),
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

/** Punto calculado en píxeles locales de la capa para `sparkline`. */
export type SparklinePoint = {
  index: number;
  value: number;
  x: number;
  y: number;
  highlighted: boolean;
  /** Color sólido individual del nodo cuando se definió `chartColors` o `chartHighlightIndex`. */
  solidColor: string | null;
  /** Etiqueta corta opcional bajo el eje horizontal. */
  label: string;
  /** Valor numérico formateado opcional sobre el nodo. */
  valueText: string;
  /** Coordenada Y recomendada para la etiqueta numérica, despejando pendientes pronunciadas. */
  valueY: number;
  /** Coordenada X y ancho de caja centrados exactamente sobre el punto (incluidos los extremos). */
  textX: number;
  textWidth: number;
};

/**
 * Construye un trazado SVG suave (Catmull-Rom convertido a curvas Bézier cúbicas) que pasa exactamente
 * por cada punto de dato, acotando los puntos de control dentro de `[minY, maxY]` para que la curva
 * nunca se dispare por encima del techo ni por debajo del piso de la gráfica.
 */
function smoothSvgPath(points: readonly SparklinePoint[], minY: number, maxY: number): string {
  if (!points.length) return "";
  if (points.length === 1) return `M${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  const clampY = (y: number) => Math.max(minY, Math.min(maxY, y));
  const commands = [`M${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`];
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);
    commands.push(
      `C${cp1x.toFixed(2)} ${cp1y.toFixed(2)} ${cp2x.toFixed(2)} ${cp2y.toFixed(2)} ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    );
  }
  return commands.join(" ");
}

/**
 * Calcula la geometría exacta de `sparkline` en píxeles de `width × height`:
 * puntos normalizados, curva suave o poligonal, área cerrada opcional, nodos circulares,
 * punto destacado y tres guías horizontales sutiles de referencia.
 */
export function sparklineGeometry(
  item: Pick<LayerData, "width" | "height" | "style" | "color" | "design"> & { font?: LayerData["font"] },
) {
  const w = Math.max(1, item.width);
  const h = Math.max(1, item.height);
  const values = effectiveChartValues(item);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const refValue = item.design?.chartRefValue;
  // Incluye la línea de referencia en la escala vertical para garantizar que siempre quede visible.
  const scaleMin = refValue !== undefined ? Math.min(minVal, refValue) : minVal;
  const scaleMax = refValue !== undefined ? Math.max(maxVal, refValue) : maxVal;
  // Cuando todos los valores son iguales, centra la línea horizontal a mitad del área de dibujo.
  const span = scaleMax - scaleMin;

  const weight = (item.design?.stroke ?? 100) / 100;
  const strokeWidth = Math.max(2, Math.min(Math.min(w, h) * 0.14, Math.min(w, h) * 0.032 * weight));
  const showDots = item.design?.chartShowDots ?? true;
  const showArea = item.design?.chartShowArea ?? true;
  const smooth = item.design?.chartSmooth ?? true;
  const labels = effectiveChartLabels(item);
  const showValues = Boolean(item.design?.chartShowValues);
  const hasLabels = labels !== null;
  const dotRadius = showDots ? Math.max(3.5, strokeWidth * 1.35) : 0;

  const slotWidth = Math.max(24, w / Math.max(1, values.length));
  const customFontSize = item.design?.chartFontSize;
  const valueFontSize = showValues
    ? (customFontSize !== undefined
      ? Math.round(customFontSize)
      : Math.max(10, Math.min(20, Math.round(Math.min(h * 0.085, slotWidth * 0.36)))))
    : 0;
  const labelFontSize = hasLabels
    ? (customFontSize !== undefined
      ? Math.max(8, Math.round(customFontSize * 0.92))
      : Math.max(10, Math.min(18, Math.round(Math.min(h * 0.08, slotWidth * 0.34)))))
    : 0;
  const valueFormat = item.design?.chartFormat ?? "number";
  const valueFormatOpts = chartValueFormatOptions(item.design);
  const valueBand = showValues ? Math.round(valueFontSize * 1.45) + Math.ceil(dotRadius * 1.2) + 4 : 0;
  const labelGap = hasLabels ? Math.ceil(dotRadius * 1.5) + 6 : 0;
  const labelBand = hasLabels ? Math.round(labelFontSize * 1.35) + labelGap : 0;

  // Precalcula los textos formateados para dimensionar márgenes laterales reales cuando hay prefijo/sufijo o decimales.
  const formattedValues = showValues
    ? values.map((v, i) => resolveChartValueText(i, v, valueFormat, valueFormatOpts, item.design?.chartValueLabels))
    : [];
  const labelTexts = hasLabels ? values.map((_, i) => labels?.[i]?.trim() ?? "") : [];
  const edgeTextHalfWidth = (index: number): number => {
    const valHalf = showValues ? formattedValues[index].length * valueFontSize * 0.31 + 6 : 0;
    const lblHalf = hasLabels ? labelTexts[index].length * labelFontSize * 0.3 + 4 : 0;
    return Math.max(valHalf, lblHalf);
  };
  const maxEdgeHalf = showValues || hasLabels
    ? Math.max(edgeTextHalfWidth(0), edgeTextHalfWidth(values.length - 1))
    : 0;
  // Conserva al menos 68 % del ancho útil para la curva y da aire suficiente para centrar la primera y última etiqueta.
  const padX = Math.max(
    dotRadius + 4,
    strokeWidth,
    showValues || hasLabels ? Math.min(w * 0.16, Math.max(Math.min(w * 0.08, slotWidth * 0.36), maxEdgeHalf)) : 0,
  );
  const peakBand = sparklinePeakBand(Boolean(item.design?.chartShowPeaks), showValues, h, dotRadius, customFontSize);
  const padTop = Math.max(dotRadius + 4, strokeWidth) + valueBand + peakBand;
  const padBottom = Math.max(dotRadius + 6, strokeWidth + 2) + labelBand + peakBand;
  const plotW = Math.max(1, w - padX * 2);
  const plotH = Math.max(1, h - padTop - padBottom);
  const bottomY = padTop + plotH;
  const labelY = bottomY + labelGap + peakBand;
  const highlightIndex = item.design?.chartHighlightIndex;

  const normalizedXs = sparklineNormalizedXs(values, item.design?.chartXValues);
  const points: SparklinePoint[] = values.map((value, index) => {
    const nx = normalizedXs[index];
    const ny = span > 0 ? (value - scaleMin) / span : 0.5;
    const highlighted = highlightIndex === index;
    const x = padX + nx * plotW;
    const y = padTop + (1 - ny) * plotH;
    const baseClearance = highlighted ? dotRadius * 2.15 : dotRadius * 1.1;
    // Centra exactamente la caja de etiqueta en `x` incluso en los puntos extremos sin desplazarla hacia adentro.
    const textWidth = Math.max(24, Math.min(slotWidth, Math.min(x, w - x) * 2));
    return {
      index, value, x, y, highlighted,
      solidColor: resolveChartItemSolidColor(item, index, highlighted),
      label: labelTexts[index] ?? "",
      valueText: formattedValues[index] ?? "",
      valueY: Math.max(0, y - baseClearance - valueFontSize * 1.28 - 2),
      textX: x - textWidth / 2,
      textWidth,
    };
  });

  // Ajusta `valueY` en pendientes pronunciadas usando la distancia real entre puntos vecinos (compatible con `chartXValues`).
  if (showValues && points.length > 1) {
    for (let i = 0; i < points.length; i += 1) {
      const pt = points[i];
      const textHalfW = Math.min(slotWidth * 0.5, pt.valueText.length * valueFontSize * 0.3);
      const baseClearance = pt.highlighted ? dotRadius * 2.15 : dotRadius * 1.1;
      let highestCurveY = pt.y;
      if (i > 0 && points[i - 1].y < pt.y) {
        const dx = Math.max(1, pt.x - points[i - 1].x);
        const frac = Math.min(0.45, Math.max(0.15, textHalfW / dx));
        highestCurveY = Math.min(highestCurveY, pt.y + (points[i - 1].y - pt.y) * frac);
      }
      if (i < points.length - 1 && points[i + 1].y < pt.y) {
        const dx = Math.max(1, points[i + 1].x - pt.x);
        const frac = Math.min(0.45, Math.max(0.15, textHalfW / dx));
        highestCurveY = Math.min(highestCurveY, pt.y + (points[i + 1].y - pt.y) * frac);
      }
      if (highestCurveY < pt.y) {
        const clearance = Math.max(baseClearance, strokeWidth + 6);
        pt.valueY = Math.max(0, highestCurveY - clearance - valueFontSize * 1.2 - 2);
      }
    }
  }

  const linePath = smooth
    ? smoothSvgPath(points, padTop, bottomY)
    : points.map((pt, idx) => `${idx === 0 ? "M" : "L"}${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`).join(" ");

  const first = points[0];
  const last = points[points.length - 1];
  const areaPath = first && last
    ? `${linePath} L${last.x.toFixed(2)} ${bottomY.toFixed(2)} L${first.x.toFixed(2)} ${bottomY.toFixed(2)} Z`
    : "";

  const refFontSize = Math.max(10, Math.min(18, Math.round(Math.min(h * 0.068, 16))));
  const fontFamily = item.font ? canvasFont(item.font) : undefined;
  const measureWidth = (text: string, size: number) => measureChartTextWidth(text, size, fontFamily, true);
  const refLine: ChartReferenceLine | null = refValue !== undefined
    ? buildChartRefLine({
      refY: padTop + (1 - Math.max(0, Math.min(1, span > 0 ? (refValue - scaleMin) / span : 0.5))) * plotH,
      refValue,
      label: item.design?.chartRefLabel?.trim() ?? "",
      color: item.design?.chartRefColor ?? defaultChartRefColor,
      fontSize: refFontSize,
      areaX: padX,
      areaW: plotW,
      minY: 2,
      maxY: bottomY - 2,
      maxHeight: h,
      showValues,
      valHeight: valueFontSize * 1.2,
      items: points,
      valueBoxOf: (pt) => {
        const textW = Math.min(pt.textWidth, measureWidth(pt.valueText, valueFontSize) + 4);
        return { x: pt.x - textW / 2, y: pt.valueY, width: textW, height: valueFontSize * 1.2 };
      },
      shapeBoxes: sparklineShapeBoxes(points, strokeWidth, dotRadius),
      measureWidth,
    })
    : null;

  const gridYs = [padTop, padTop + plotH * 0.5, bottomY];

  return {
    points, linePath, areaPath, strokeWidth, dotRadius, showDots, showArea, smooth, showValues, hasLabels,
    slotWidth, valueFontSize, labelFontSize, labelY, refLine, gridYs, padX, plotW, plotH, padTop, bottomY,
    textColor: chartAxisTextColor(item),
    trackColor: item.design?.trackColor ?? defaultChartTrackColor,
    highlightColor: item.design?.endColor ?? defaultGradientEnd,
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
      message: "Usa los ajustes de datos de gráfica solo en barChart, sparkline, donutChart, stackedBar o pictogramChart sin imagen",
    });
    return;
  }
  const extendedError = extendedChartFieldError(item.style, design);
  if (extendedError) {
    ctx.addIssue({ code: "custom", path: ["layers", index, "design", extendedError.field], message: extendedError.message });
    return;
  }
  if (design.chartXValues !== undefined) {
    const values = effectiveChartValues(item);
    if (!hasValidSparklineXValues(values, design.chartXValues)) {
      ctx.addIssue({
        code: "custom", path: ["layers", index, "design", "chartXValues"],
        message: `chartXValues debe tener ${values.length} números estrictamente crecientes (uno por cada valor de la serie)`,
      });
      return;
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
