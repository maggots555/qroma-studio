import {
  chartAxisTextColor,
  chartValueFormatOptions,
  defaultChartRefColor,
  effectiveChartLabels,
  resolveChartItemSolidColor,
  resolveChartValueText,
} from "./chartExtras";
import {
  buildChartRefLine,
  measureChartTextWidth,
  sparklineShapeBoxes,
} from "./chartRefLabel";
import {
  defaultChartTrackColor,
  effectiveChartValues,
  type ChartReferenceLine,
} from "./chartGeometry";
import { defaultGradientEnd } from "./designs";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { sparklinePeakBand } from "./sparklinePeaks";
import { normalizeChartScaleValue } from "./chartScale";
import { selectVisibleSparklineXLabels, sparklineNormalizedXs } from "./sparklineScale";

/**
 * Geometría pura para la gráfica paramétrica de tendencia (`sparkline`).
 *
 * Vive en un módulo hermano de `chartGeometry.ts` para mantener ambos archivos cortos y claros
 * mientras comparten el mismo motor de medición, etiquetas, escala X proporcional y líneas de referencia.
 */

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
  /** False cuando una etiqueta intermedia se oculta para evitar encimarse en `chartXValues`. */
  showLabel: boolean;
  /** Valor numérico formateado (o texto personalizado de `chartValueLabels`) sobre el nodo. */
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
 * punto destacado, pastillas de pico/valle y tres guías horizontales sutiles de referencia.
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
  // Incluye la línea de referencia y `chartMin` opcional en la escala vertical para que nada se recorte.
  const rawMin = refValue !== undefined ? Math.min(minVal, refValue) : minVal;
  const scaleMin = item.design?.chartMin !== undefined ? Math.min(item.design.chartMin, rawMin) : rawMin;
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
  const scaleMode = item.design?.chartScale ?? "linear";
  const points: SparklinePoint[] = values.map((value, index) => {
    const nx = normalizedXs[index];
    const ny = span > 0 ? normalizeChartScaleValue(value, scaleMin, scaleMax, scaleMode) : 0.5;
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
      showLabel: Boolean(labelTexts[index]),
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
  // Cuando hay eje X proporcional, oculta solo etiquetas intermedias que chocarían preservando extremos.
  if (hasLabels && item.design?.chartXValues?.length && points.length > 2) {
    const labelVisibility = selectVisibleSparklineXLabels(
      points.map((pt) => ({
        x: pt.x,
        label: pt.label,
        width: pt.label ? measureChartTextWidth(pt.label, labelFontSize, fontFamily, false) : 0,
      })),
    );
    points.forEach((pt, idx) => {
      pt.showLabel = labelVisibility[idx];
    });
  }
  const refLine: ChartReferenceLine | null = refValue !== undefined
    ? buildChartRefLine({
      refY: padTop + (1 - Math.max(0, Math.min(1, span > 0 ? normalizeChartScaleValue(refValue, scaleMin, scaleMax, scaleMode) : 0.5))) * plotH,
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
