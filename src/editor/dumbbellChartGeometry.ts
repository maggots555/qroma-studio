import {
  chartAxisTextColor,
  chartLegendTextColor,
  chartValueFormatOptions,
  formatChartValue,
} from "./chartExtras";
import { barChartGridAxisReserve } from "./barChartGrid";
import { measureChartTextWidth } from "./chartRefLabel";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { defaultMultiSeriesColors, effectiveMultiSeries } from "./multiSeriesChart";

/**
 * Geometría pura para `dumbbellChart` (gráfica de mancuernas / brecha del grupo `Infografía`).
 *
 * Compara dos series (`design.chartSeries[0]` y `design.chartSeries[1]`) a través de `2..12`
 * categorías horizontales, dibujando una barra conectora entre ambos valores, dos nodos circulares
 * con halo blanco, etiquetas exteriores anti-colisión y el delta (`Δ`) centrado sobre el puente.
 */

export const defaultDumbbellSeries = [
  { label: "Mujeres", values: [22, 48, 76, 38], color: "#b83a4b" },
  { label: "Hombres", values: [78, 82, 42, 92], color: "#264c5e" },
] as const;

export const defaultDumbbellLabels: readonly string[] = ["Política", "Empleo", "Salud", "Directivos"];

/** Comprueba si el estilo corresponde a la gráfica de mancuernas / brecha (`dumbbellChart`). */
export function isDumbbellChartStyle(style: string): style is "dumbbellChart" {
  return style === "dumbbellChart";
}

/** Fila individual calculada en píxeles locales para `dumbbellChart`. */
export type DumbbellRow = {
  index: number;
  label: string;
  y: number;
  v0: number;
  v1: number;
  x0: number;
  x1: number;
  color0: string;
  color1: string;
  text0: string;
  text1: string;
  /** `true` si el punto 0 está a la izquierda del punto 1 (o empatados). */
  s0IsLeft: boolean;
  /** Diferencia absoluta formateada (`Δ`) mostrada sobre el puente cuando cabe cómodamente. */
  deltaText: string;
  /** Ancho reservado para cada valor exterior y ancho exacto del texto `Δ`. */
  deltaWidth: number;
  showDelta: boolean;
};

/** Calcula la geometría exacta de `dumbbellChart` dentro de `width × height`. */
export function dumbbellChartGeometry(
  item: Pick<LayerData, "width" | "height" | "style" | "color" | "ink" | "design"> & { font?: LayerData["font"] },
) {
  const w = Math.max(80, item.width);
  const h = Math.max(60, item.height);
  const rawSeries = item.design?.chartSeries?.length ? effectiveMultiSeries(item) : defaultDumbbellSeries;
  const s0 = rawSeries[0];
  const s1 = rawSeries[1] ?? rawSeries[0];
  // Cuando la capa no define `chartSeries` ni colores explícitos, respeta `item.color` para la primera serie
  // (así la miniatura del catálogo y los cambios de color principal en el inspector se reflejan de inmediato).
  const color0 = item.design?.chartSeries?.length
    ? (s0.color ?? (item.color || defaultMultiSeriesColors[0]))
    : (item.color || s0.color || defaultMultiSeriesColors[0]);
  const color1 = s1.color ?? defaultMultiSeriesColors[1];
  const catCount = Math.min(s0.values.length, s1.values.length);
  const rawLabels = item.design?.chartLabels?.length
    ? item.design.chartLabels
    : (item.design?.chartSeries?.length ? [] : [...defaultDumbbellLabels]);
  const hasLabels = rawLabels.some((l) => l.trim().length > 0);
  const showValues = Boolean(item.design?.chartShowValues);
  const showLegend = item.design?.chartShowLegend ?? true;
  const format = item.design?.chartFormat ?? "number";
  const formatOpts = chartValueFormatOptions(item.design);
  const customFontSize = item.design?.chartFontSize;
  const fontFamily = item.font ? canvasFont(item.font) : undefined;
  const measureWidth = (text: string, size: number, bold = true) => measureChartTextWidth(text, size, fontFamily, bold);

  const allVals = [...s0.values.slice(0, catCount), ...s1.values.slice(0, catCount)];
  const rawMinData = Math.min(...allVals, 0);
  const rawMaxData = Math.max(...allVals, 1);
  const scaleMinInput = item.design?.chartMin !== undefined ? Math.min(item.design.chartMin, Math.min(...allVals)) : Math.max(0, rawMinData);
  const scaleMode = "linear" as const;
  const useNiceScale = Boolean(item.design?.chartShowGrid || item.design?.chartShowGridLabels);

  const compact = h < 120;
  const legendFontSize = showLegend
    ? (customFontSize !== undefined
      ? Math.max(9, Math.min(18, Math.round(customFontSize * 0.85)))
      : (compact ? Math.max(8, Math.round(h * 0.11)) : Math.max(10, Math.min(16, Math.round(h * 0.058)))))
    : 0;
  const legendBand = showLegend ? Math.round(legendFontSize * 1.45) + (compact ? 6 : 12) : 0;

  const innerH = Math.max(36, h - legendBand);
  const rowSlotH = innerH / Math.max(1, catCount);
  const labelFontSize = hasLabels
    ? (customFontSize !== undefined
      ? Math.max(9, Math.round(customFontSize * 0.92))
      : (compact ? Math.max(7, Math.min(10, Math.round(rowSlotH * 0.6))) : Math.max(11, Math.min(18, Math.round(rowSlotH * 0.28)))))
    : 0;
  const valueFontSize = showValues
    ? (customFontSize !== undefined ? Math.max(9, Math.round(customFontSize * 0.88)) : Math.max(10, Math.min(16, Math.round(rowSlotH * 0.24))))
    : 0;
  const deltaFontSize = showValues ? Math.max(9, Math.min(13, Math.round(valueFontSize * 0.82))) : 0;
  const dotRadius = compact
    ? Math.max(3, Math.min(5, Math.round(rowSlotH * 0.24)))
    : Math.max(5, Math.min(11, Math.round(rowSlotH * 0.14)));

  const maxLabelW = hasLabels
    ? Math.max(...Array.from({ length: catCount }, (_, i) => rawLabels[i]?.trim() ?? "").map((t) => (t ? measureWidth(t, labelFontSize, true) : 0)), 0)
    : 0;
  const labelColW = hasLabels
    ? (compact ? Math.min(w * 0.34, Math.max(28, Math.ceil(maxLabelW + 4))) : Math.min(w * 0.28, Math.max(48, Math.ceil(maxLabelW + 10))))
    : 0;
  const labelGap = hasLabels ? (compact ? 6 : 14) : 0;

  const maxValW = showValues
    ? Math.max(...allVals.map((v) => measureWidth(formatChartValue(v, format, formatOpts), valueFontSize, true)), 0)
    : 0;
  const valueTextWidth = showValues ? Math.ceil(maxValW + 6) : 0;
  const sidePad = showValues ? valueTextWidth + dotRadius + 10 : dotRadius + 8;

  const preliminaryPlotW = Math.max(48, w - labelColW - labelGap - sidePad * 2);
  const gridAxis = barChartGridAxisReserve({
    showLabels: Boolean(item.design?.chartShowGridLabels),
    scaleMin: scaleMinInput,
    scaleMax: rawMaxData,
    format,
    formatOpts,
    orientation: "horizontal",
    width: preliminaryPlotW,
    height: innerH,
    customFontSize,
    scale: scaleMode,
    useNiceScale,
    lockMin: item.design?.chartMin !== undefined,
    tickStep: item.design?.chartTickStep,
    measureWidth,
  });
  const scaleMin = gridAxis.scaleMin;
  const scaleMax = gridAxis.scaleMax;
  const span = Math.max(1e-9, scaleMax - scaleMin);

  const axisBand = gridAxis.bottomBand;
  const plotAreaH = Math.max(24, innerH - axisBand);
  const effectiveRowH = plotAreaH / Math.max(1, catCount);
  const plotX = labelColW + labelGap + sidePad;
  const plotW = Math.max(48, w - plotX - sidePad);
  const xFor = (val: number) => plotX + Math.max(0, Math.min(1, (val - scaleMin) / span)) * plotW;

  const rows: DumbbellRow[] = Array.from({ length: catCount }, (_, i) => {
    const v0 = s0.values[i] ?? 0;
    const v1 = s1.values[i] ?? 0;
    const x0 = xFor(v0);
    const x1 = xFor(v1);
    const gapPx = Math.abs(x1 - x0);
    const delta = Math.abs(v1 - v0);
    const deltaBody = formatChartValue(delta, format, formatOpts);
    const deltaText = delta > 0 ? `Δ ${deltaBody}` : "";
    const deltaW = deltaText ? measureWidth(deltaText, deltaFontSize, true) : 0;
    const deltaWidth = Math.ceil(deltaW + 10);
    return {
      index: i,
      label: rawLabels[i]?.trim() ?? "",
      y: (i + 0.5) * effectiveRowH,
      v0,
      v1,
      x0,
      x1,
      color0,
      color1,
      text0: showValues ? formatChartValue(v0, format, formatOpts) : "",
      text1: showValues ? formatChartValue(v1, format, formatOpts) : "",
      s0IsLeft: x0 <= x1,
      deltaText,
      deltaWidth,
      showDelta: showValues && Boolean(deltaText) && gapPx >= Math.max(deltaW + 12, dotRadius * 4),
    };
  });

  const gridTicks = (item.design?.chartShowGrid || item.design?.chartShowGridLabels)
    ? (gridAxis.ticks.length
      ? gridAxis.ticks.map((t) => ({ x: plotX + t.fraction * plotW, label: t.label }))
      : [0.25, 0.5, 0.75, 1].map((f) => ({ x: plotX + f * plotW, label: "" })))
    : [];

  const legendItems = showLegend
    ? [
      { index: 0, label: s0.label, color: color0 },
      { index: 1, label: s1.label, color: color1 },
    ].map((entry) => ({
      ...entry,
      swatchSize: Math.max(8, Math.round(legendFontSize * 0.8)),
      textWidth: Math.ceil(measureWidth(entry.label, legendFontSize, false)) + 4,
    }))
    : [];
  const totalLegendW = legendItems.reduce((sum, entry, i) => sum + entry.swatchSize + 8 + entry.textWidth + (i > 0 ? 24 : 0), 0);

  return {
    rows,
    plotX,
    plotW,
    plotAreaH,
    labelColW,
    valueTextWidth,
    sidePad,
    labelFontSize,
    valueFontSize,
    deltaFontSize,
    dotRadius,
    gridTicks,
    gridAxis,
    legendItems,
    legendFontSize,
    legendStartX: (w - totalLegendW) / 2,
    legendY: innerH + Math.max(6, Math.round((legendBand - legendFontSize) / 2)),
    textColor: chartAxisTextColor(item),
    legendTextColor: chartLegendTextColor(item),
    trackColor: item.design?.trackColor ?? "#cbd5e1",
    axisY: plotAreaH + 6,
  };
}
