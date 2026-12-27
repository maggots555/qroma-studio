import { z } from "zod";
import { barChartGridAxisReserve, barChartGridPositions } from "./barChartGrid";
import {
  chartAxisTextColor,
  chartLegendTextColor,
  chartValueFormatOptions,
  effectiveChartLabels,
  formatChartValue,
} from "./chartExtras";
import { chartLegendLayout } from "./chartLegendRows";
import { chartLimits } from "./chartLimits";
import { measureChartTextWidth, placeChartRefPill, sparklineShapeBoxes } from "./chartRefLabel";
import { normalizeChartScaleValue } from "./chartScale";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { selectVisibleSparklineXLabels, sparklineNormalizedXs } from "./sparklineScale";

/**
 * Esquema, geometría y parser puros para gráficas comparativas multi-serie absolutas:
 * - `groupedBar`: barras verticales agrupadas por categoría.
 * - `multiLine`: varias curvas/líneas superpuestas sobre el mismo eje Y (y X opcional proporcional).
 *
 * Ambas comparten `design.chartSeries` (2 a 6 series `{ label, values, color? }`), escala lineal o
 * logarítmica (`design.chartScale`), leyenda compartida opcional (`design.chartShowLegend`, defecto `true`)
 * y guías con números reales (`design.chartShowGrid` / `design.chartShowGridLabels`).
 */

const hex = z.string().regex(/^#[0-9a-f]{6}$/i);

/** Límites del documento v1 para `design.chartSeries`. */
export const multiSeriesLimits = {
  minSeries: 2,
  maxSeries: 6,
  labelMaxLength: 24,
} as const;

/** Paleta de respaldo usada cuando una serie no define color ni `chartColors`. */
export const defaultMultiSeriesColors = [
  "#1b8a7e",
  "#f4b92e",
  "#e8453c",
  "#172554",
  "#7c3aed",
  "#0284c7",
] as const;

/** Esquema estricto de una serie individual dentro de `design.chartSeries`. */
export const chartSeriesItemSchema = z.strictObject({
  label: z.string().trim().min(1, "Cada serie requiere un nombre.").max(multiSeriesLimits.labelMaxLength),
  values: z.array(z.number().min(chartLimits.minValue).max(chartLimits.maxValue))
    .min(chartLimits.minItems)
    .max(chartLimits.maxItems),
  color: hex.optional(),
});

export type ChartSeriesItem = z.infer<typeof chartSeriesItemSchema>;

/** Esquema estricto de `design.chartSeries`. */
export const chartSeriesSchema = z.array(chartSeriesItemSchema)
  .min(multiSeriesLimits.minSeries, `Incluye al menos ${multiSeriesLimits.minSeries} series en chartSeries.`)
  .max(multiSeriesLimits.maxSeries, `Usa como máximo ${multiSeriesLimits.maxSeries} series en chartSeries.`);

/** Serie de ejemplo mostrada al insertar `groupedBar` o `multiLine` desde la galería. */
export const defaultMultiSeriesData: readonly ChartSeriesItem[] = [
  { label: "2020", values: [32, 48, 41, 64] },
  { label: "2026", values: [45, 72, 68, 92] },
];

/** Etiquetas de categoría de respaldo cuando no se indican `chartLabels`. */
export const defaultMultiSeriesLabels: readonly string[] = ["Q1", "Q2", "Q3", "Q4"];

export function isGroupedBarStyle(style: string): style is "groupedBar" {
  return style === "groupedBar";
}

export function isMultiLineStyle(style: string): style is "multiLine" {
  return style === "multiLine";
}

export function isMultiSeriesStyle(style: string): style is "groupedBar" | "multiLine" | "dumbbellChart" {
  return isGroupedBarStyle(style) || isMultiLineStyle(style) || style === "dumbbellChart";
}

/** Devuelve las series efectivas de una capa multi-serie (o la muestra inicial). */
export function effectiveMultiSeries(item: Pick<LayerData, "design">): readonly ChartSeriesItem[] {
  return item.design?.chartSeries?.length ? item.design.chartSeries : defaultMultiSeriesData;
}

/** Convierte `design.chartSeries` en líneas editables `"2020: 32, 48, 41, 64"` para el inspector. */
export function formatChartSeriesInput(series: readonly ChartSeriesItem[] | undefined): string {
  if (!series?.length) return "";
  return series.map((entry) => `${entry.label}: ${entry.values.join(", ")}`).join("\n");
}

/**
 * Parsea texto multilínea con formato `"Serie: v1, v2, v3"` a un arreglo válido de `ChartSeriesItem`.
 * Conserva colores previos por índice si existen.
 */
export function parseChartSeriesInput(
  raw: string,
  previous?: readonly ChartSeriesItem[],
  exactSeries?: number,
): { series: ChartSeriesItem[] } | { error: string } {
  const lines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (exactSeries !== undefined) {
    if (lines.length !== exactSeries) {
      return { error: `Usa exactamente ${exactSeries} series (formato: «Mujeres: 22.5, 60.5, 94.9»).` };
    }
  } else {
    if (!lines.length) return { error: `Escribe al menos ${multiSeriesLimits.minSeries} series (formato: «2020: 32, 48, 41»).` };
    if (lines.length < multiSeriesLimits.minSeries) {
      return { error: `Incluye al menos ${multiSeriesLimits.minSeries} series para comparar.` };
    }
    if (lines.length > multiSeriesLimits.maxSeries) {
      return { error: `Usa como máximo ${multiSeriesLimits.maxSeries} series.` };
    }
  }
  const series: ChartSeriesItem[] = [];
  let expectedCount: number | null = null;
  for (let i = 0; i < lines.length; i += 1) {
    const colon = lines[i].indexOf(":");
    if (colon <= 0) return { error: `Serie ${i + 1}: usa el formato «Nombre: v1, v2, v3».` };
    const label = lines[i].slice(0, colon).trim();
    if (!label || label.length > multiSeriesLimits.labelMaxLength) {
      return { error: `Serie ${i + 1}: el nombre debe medir de 1 a ${multiSeriesLimits.labelMaxLength} caracteres.` };
    }
    const tokens = lines[i].slice(colon + 1).split(/[\s,;]+/).filter(Boolean);
    if (tokens.length < chartLimits.minItems || tokens.length > chartLimits.maxItems) {
      return { error: `Serie ${i + 1}: indica entre ${chartLimits.minItems} y ${chartLimits.maxItems} números.` };
    }
    const values: number[] = [];
    for (const token of tokens) {
      const n = Number(token);
      if (!Number.isFinite(n) || n < chartLimits.minValue || n > chartLimits.maxValue) {
        return { error: `Serie ${i + 1}: «${token}» debe ser un número entre 0 y ${chartLimits.maxValue.toLocaleString("es-MX")}.` };
      }
      values.push(n);
    }
    if (expectedCount === null) expectedCount = values.length;
    else if (values.length !== expectedCount) {
      return { error: `Serie ${i + 1}: todas las series deben tener la misma cantidad de datos (${expectedCount}).` };
    }
    const prevColor = previous?.[i]?.color;
    series.push({ label, values, ...(prevColor ? { color: prevColor } : {}) });
  }
  return { series };
}

/** Valida coherencia de `design.chartSeries` (solo en `groupedBar`/`multiLine` y mismo largo por serie). */
export function chartSeriesValidationError(
  style: string,
  series: readonly ChartSeriesItem[] | undefined,
): string | null {
  if (!series) return null;
  if (!isMultiSeriesStyle(style)) {
    return "chartSeries solo se admite en gráficas multi-serie (groupedBar, multiLine y dumbbellChart)";
  }
  if (style === "dumbbellChart" && series.length !== 2) {
    return `dumbbellChart requiere exactamente 2 series en chartSeries (recibió ${series.length}).`;
  }
  const expected = series[0]?.values.length ?? 0;
  for (let i = 1; i < series.length; i += 1) {
    if (series[i].values.length !== expected) {
      return `La serie ${i + 1} de chartSeries tiene ${series[i].values.length} valores y la primera define ${expected}.`;
    }
  }
  return null;
}

/** Resuelve el color de la serie `index` respetando `entry.color`, `chartColors`, `item.color` y la paleta base. */
function resolveSeriesColor(
  item: Pick<LayerData, "color" | "design">,
  entry: ChartSeriesItem,
  index: number,
): string {
  if (entry.color) return entry.color;
  const custom = item.design?.chartColors;
  if (custom?.length) return custom[index % custom.length];
  if (index === 0) return item.color;
  return defaultMultiSeriesColors[index % defaultMultiSeriesColors.length];
}

export type MultiSeriesLegendItem = {
  index: number;
  color: string;
  label: string;
  x: number;
  y: number;
  swatchSize: number;
  textWidth: number;
  fontSize: number;
};

/** Calcula la leyenda horizontal compartida en la parte inferior de `groupedBar` y `multiLine`. */
function buildBottomLegend(
  item: Pick<LayerData, "width" | "height" | "color" | "design">,
  series: readonly ChartSeriesItem[],
  colors: readonly string[],
): { items: MultiSeriesLegendItem[]; bandHeight: number } {
  const showLegend = item.design?.chartShowLegend !== false && item.height >= 90;
  if (!showLegend) return { items: [], bandHeight: 0 };
  const baseFont = item.design?.chartFontSize;
  const fontSize = baseFont !== undefined
    ? Math.max(10, Math.min(20, Math.round(baseFont * 0.88)))
    : Math.max(11, Math.min(18, Math.round(Math.min(item.width, item.height) * 0.05)));
  const meta = chartLegendLayout(series.map((s) => s.label), item.width, fontSize, 8);
  const colW = item.width / meta.perRow;
  const startY = item.height - meta.bandHeight + 8;
  const items: MultiSeriesLegendItem[] = series.map((s, i) => ({
    index: i,
    color: colors[i],
    label: s.label,
    x: (i % meta.perRow) * colW,
    y: startY + Math.floor(i / meta.perRow) * meta.rowHeight,
    swatchSize: meta.swatchSize,
    textWidth: Math.max(24, colW - meta.swatchSize - 12),
    fontSize: meta.fontSize,
  }));
  return { items, bandHeight: meta.bandHeight };
}

/** Calcula la geometría exacta de `groupedBar` (barras agrupadas verticales multi-serie). */
export function groupedBarGeometry(
  item: Pick<LayerData, "width" | "height" | "color" | "ink" | "design"> & { font?: LayerData["font"] },
) {
  const w = Math.max(40, item.width);
  const h = Math.max(40, item.height);
  const series = effectiveMultiSeries(item);
  const seriesCount = series.length;
  const catCount = series[0].values.length;
  const colors = series.map((s, idx) => resolveSeriesColor(item, s, idx));
  const rawMax = Math.max(...series.flatMap((s) => s.values), 0);
  const refValue = item.design?.chartRefValue;
  const rawScaleMax = refValue !== undefined ? Math.max(rawMax, refValue) : rawMax;
  const scaleMode = item.design?.chartScale ?? "linear";
  const format = item.design?.chartFormat ?? "number";
  const formatOpts = chartValueFormatOptions(item.design);
  const customFontSize = item.design?.chartFontSize;
  const fontFamily = item.font ? canvasFont(item.font) : undefined;
  const measureWidth = (text: string, size: number, bold = true) => measureChartTextWidth(text, size, fontFamily, bold);
  const legend = buildBottomLegend(item, series, colors);

  const labels = effectiveChartLabels(item) ?? (item.design?.chartSeries ? null : [...defaultMultiSeriesLabels]);
  const hasLabels = labels !== null;
  const showValues = Boolean(item.design?.chartShowValues);
  const innerH = Math.max(24, h - legend.bandHeight);
  const useNiceScale = Boolean(item.design?.chartShowGrid || item.design?.chartShowGridLabels);

  const gridAxis = barChartGridAxisReserve({
    showLabels: Boolean(item.design?.chartShowGridLabels), scaleMax: rawScaleMax, format, formatOpts,
    orientation: "vertical", width: w, height: innerH, customFontSize, scale: scaleMode, useNiceScale,
    tickStep: item.design?.chartTickStep, measureWidth,
  });
  const scaleMax = gridAxis.scaleMax;
  const plotX = gridAxis.leftPad;
  const plotW = Math.max(16, w - plotX);
  const slotW = plotW / Math.max(1, catCount);
  const valueFontSize = showValues
    ? (customFontSize !== undefined ? Math.max(9, Math.round(customFontSize * 0.85)) : Math.max(9, Math.min(18, Math.round(slotW / seriesCount * 0.42))))
    : 0;
  const labelFontSize = hasLabels
    ? (customFontSize !== undefined ? Math.max(9, Math.round(customFontSize * 0.92)) : Math.max(10, Math.min(18, Math.round(Math.min(innerH * 0.08, slotW * 0.3)))))
    : 0;
  const baselineThickness = Math.max(2, Math.min(4, Math.round(innerH * 0.015)));
  const valueBand = showValues ? Math.round(valueFontSize * 1.4) + 4 : 0;
  const labelBand = hasLabels ? Math.round(labelFontSize * 1.45) + 6 : 0;
  const plotY = Math.max(4, Math.round(innerH * 0.03)) + valueBand;
  const bottomPad = baselineThickness + 4 + labelBand;
  const plotH = Math.max(8, innerH - plotY - bottomPad);
  const baselineY = innerH - labelBand - baselineThickness / 2;
  const labelY = baselineY + baselineThickness / 2 + 5;

  const groupGap = catCount > 1 ? Math.max(8, Math.min(36, slotW * 0.24)) : 0;
  const groupW = Math.max(8, slotW - groupGap);
  const innerBarGap = seriesCount > 1 ? Math.max(2, Math.min(8, groupW * 0.06)) : 0;
  const barW = Math.max(3, (groupW - innerBarGap * (seriesCount - 1)) / seriesCount);
  const cut = Math.min(50, Math.max(0, item.design?.frameCut ?? 14)) / 100;

  const groups = Array.from({ length: catCount }, (_, catIdx) => {
    const groupX = plotX + catIdx * slotW + groupGap / 2;
    const bars = series.map((entry, sIdx) => {
      const value = entry.values[catIdx] ?? 0;
      const ratio = normalizeChartScaleValue(value, 0, scaleMax, scaleMode);
      const height = value <= 0 ? Math.min(plotH, 3) : Math.max(4, plotH * ratio);
      const x = groupX + sIdx * (barW + innerBarGap);
      const y = plotY + (plotH - height);
      return {
        seriesIndex: sIdx,
        value,
        x,
        y,
        width: barW,
        height,
        radius: Math.min(barW * cut, height / 2, barW / 2),
        color: colors[sIdx],
        valueText: showValues ? formatChartValue(value, format, formatOpts) : "",
      };
    });
    return {
      index: catIdx,
      label: labels?.[catIdx]?.trim() ?? "",
      centerX: groupX + groupW / 2,
      slotW,
      bars,
    };
  });

  const gridYs = item.design?.chartShowGrid || item.design?.chartShowGridLabels
    ? barChartGridPositions(plotY, plotH, "vertical", gridAxis.ticks.length ? gridAxis.ticks.map((t) => t.fraction) : undefined)
    : [];
  const refLabel = item.design?.chartRefLabel?.trim() ?? "";
  const refFontSize = Math.max(10, Math.min(18, Math.round(Math.min(innerH * 0.068, 16))));
  const refY = refValue !== undefined
    ? plotY + plotH * (1 - Math.max(0, Math.min(1, normalizeChartScaleValue(refValue, 0, scaleMax, scaleMode))))
    : null;
  const refLine = refY !== null
    ? {
      y: refY,
      color: item.design?.chartRefColor ?? "#dc2626",
      label: refLabel,
      fontSize: refFontSize,
      ...(refLabel
        ? placeChartRefPill({
          refY, label: refLabel, fontSize: refFontSize, areaX: plotX, areaW: plotW, minY: 0, maxY: baselineY - 2,
          valueBoxes: showValues
            ? groups.flatMap((g) => g.bars.map((b) => ({ x: b.x - 10, y: Math.max(0, b.y - valueFontSize * 1.28 - 2), width: b.width + 20, height: valueFontSize * 1.2 })))
            : [],
          shapeBoxes: groups.flatMap((g) => g.bars.map((b) => ({ x: b.x, y: b.y, width: b.width, height: b.height }))),
          measureWidth: (text, size) => measureWidth(text, size, true),
        })
        : { labelX: plotX, labelY: refY, pillWidth: 0, pillHeight: 0 }),
    }
    : null;

  return {
    groups, plotX, plotY, plotW, plotH, baselineY, baselineThickness, labelY, valueFontSize, labelFontSize,
    hasLabels, showValues, gridAxis, gridYs, refLine,
    legendItems: legend.items,
    textColor: chartAxisTextColor(item),
    legendTextColor: chartLegendTextColor(item),
    trackColor: item.design?.trackColor ?? "#e2e8f0",
  };
}

/** Genera trazado SVG suave (Catmull-Rom) acotado al área de dibujo `[minY, maxY]`. */
function smoothLinePath(points: readonly { x: number; y: number }[], minY: number, maxY: number): string {
  if (!points.length) return "";
  if (points.length === 1) return `M${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  const clampY = (y: number) => Math.max(minY, Math.min(maxY, y));
  const cmds = [`M${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`];
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    cmds.push(
      `C${(p1.x + (p2.x - p0.x) / 6).toFixed(2)} ${clampY(p1.y + (p2.y - p0.y) / 6).toFixed(2)} ` +
      `${(p2.x - (p3.x - p1.x) / 6).toFixed(2)} ${clampY(p2.y - (p3.y - p1.y) / 6).toFixed(2)} ` +
      `${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    );
  }
  return cmds.join(" ");
}

/** Calcula la geometría exacta de `multiLine` (varias series de línea compartiendo ejes y leyenda). */
export function multiLineGeometry(
  item: Pick<LayerData, "width" | "height" | "color" | "ink" | "design"> & { font?: LayerData["font"] },
) {
  const w = Math.max(40, item.width);
  const h = Math.max(40, item.height);
  const series = effectiveMultiSeries(item);
  const colors = series.map((s, idx) => resolveSeriesColor(item, s, idx));
  const allValues = series.flatMap((s) => s.values);
  const refValue = item.design?.chartRefValue;
  const rawMinData = refValue !== undefined ? Math.min(...allValues, refValue) : Math.min(...allValues);
  const rawMin = item.design?.chartMin !== undefined ? Math.min(item.design.chartMin, rawMinData) : 0;
  const rawMax = refValue !== undefined ? Math.max(...allValues, refValue, 0) : Math.max(...allValues, 0);
  const scaleMode = item.design?.chartScale ?? "linear";
  const format = item.design?.chartFormat ?? "number";
  const formatOpts = chartValueFormatOptions(item.design);
  const customFontSize = item.design?.chartFontSize;
  const fontFamily = item.font ? canvasFont(item.font) : undefined;
  const measureWidth = (text: string, size: number, bold = true) => measureChartTextWidth(text, size, fontFamily, bold);
  const legend = buildBottomLegend(item, series, colors);
  const labels = effectiveChartLabels(item) ?? (item.design?.chartSeries ? null : [...defaultMultiSeriesLabels]);
  const hasLabels = labels !== null;
  const showDots = item.design?.chartShowDots ?? true;
  const smooth = item.design?.chartSmooth ?? true;
  const strokeWeight = (item.design?.stroke ?? 100) / 100;
  const innerH = Math.max(24, h - legend.bandHeight);
  const strokeWidth = Math.max(2, Math.min(8, Math.min(w, innerH) * 0.015 * strokeWeight));
  const dotRadius = showDots ? Math.max(3, strokeWidth * 1.4) : 0;
  const useNiceScale = Boolean(item.design?.chartShowGrid || item.design?.chartShowGridLabels);
  const gridAxis = barChartGridAxisReserve({
    showLabels: Boolean(item.design?.chartShowGridLabels), scaleMin: rawMin, scaleMax: rawMax, format, formatOpts,
    orientation: "vertical", width: w, height: innerH, customFontSize, scale: scaleMode, useNiceScale,
    // Si la receta fijó `chartMin`, no baja el límite inferior por debajo de ese piso al redondear los ticks.
    lockMin: item.design?.chartMin !== undefined,
    tickStep: item.design?.chartTickStep,
    measureWidth,
  });
  const scaleMin = gridAxis.scaleMin;
  const scaleMax = gridAxis.scaleMax;
  const labelFontSize = hasLabels
    ? (customFontSize !== undefined ? Math.max(9, Math.round(customFontSize * 0.92)) : Math.max(10, Math.min(18, Math.round(innerH * 0.08))))
    : 0;
  const labelBand = hasLabels ? Math.round(labelFontSize * 1.45) + dotRadius + 6 : 0;
  const padRight = Math.max(dotRadius + 6, 18);
  // Cuando hay números de escala a la izquierda, añade aire extra para que el primer punto no roce las etiquetas.
  const plotX = gridAxis.leftPad > 0 ? gridAxis.leftPad + dotRadius + 6 : dotRadius + 6;
  const plotW = Math.max(16, w - plotX - padRight);
  const plotY = Math.max(dotRadius + 6, strokeWidth + 4);
  const plotH = Math.max(8, innerH - plotY - labelBand - Math.max(dotRadius + 4, 6));
  const bottomY = plotY + plotH;
  const labelY = bottomY + dotRadius + 6;
  const normalizedXs = sparklineNormalizedXs(series[0].values, item.design?.chartXValues);

  const lines = series.map((entry, sIdx) => {
    const points = entry.values.map((value, idx) => {
      const nx = normalizedXs[idx] ?? 0;
      const ny = scaleMax > scaleMin ? normalizeChartScaleValue(value, scaleMin, scaleMax, scaleMode) : 0.5;
      return {
        index: idx,
        value,
        x: plotX + nx * plotW,
        y: plotY + (1 - ny) * plotH,
      };
    });
    const path = smooth
      ? smoothLinePath(points, plotY, bottomY)
      : points.map((pt, idx) => `${idx === 0 ? "M" : "L"}${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`).join(" ");
    return { index: sIdx, label: entry.label, color: colors[sIdx], points, path };
  });

  const xLabels = hasLabels
    ? normalizedXs.map((nx, idx) => {
      const label = labels?.[idx]?.trim() ?? "";
      return {
        index: idx,
        x: plotX + nx * plotW,
        label,
        width: label ? measureWidth(label, labelFontSize, false) : 0,
        show: Boolean(label),
      };
    })
    : [];
  if (xLabels.length > 2 && item.design?.chartXValues?.length) {
    const mask = selectVisibleSparklineXLabels(xLabels);
    xLabels.forEach((lbl, idx) => { lbl.show = mask[idx]; });
  }

  const gridYs = item.design?.chartShowGrid || item.design?.chartShowGridLabels
    ? barChartGridPositions(plotY, plotH, "vertical", gridAxis.ticks.length ? gridAxis.ticks.map((t) => t.fraction) : undefined)
    : [plotY, plotY + plotH * 0.5, bottomY];
  const refLabel = item.design?.chartRefLabel?.trim() ?? "";
  const refFontSize = Math.max(10, Math.min(18, Math.round(Math.min(innerH * 0.068, 16))));
  const refY = refValue !== undefined
    ? plotY + plotH * (1 - Math.max(0, Math.min(1, normalizeChartScaleValue(refValue, scaleMin, scaleMax, scaleMode))))
    : null;
  const refLine = refY !== null
    ? {
      y: refY,
      color: item.design?.chartRefColor ?? "#dc2626",
      label: refLabel,
      fontSize: refFontSize,
      ...(refLabel
        ? placeChartRefPill({
          refY, label: refLabel, fontSize: refFontSize, areaX: plotX, areaW: plotW, minY: 2, maxY: bottomY - 2,
          valueBoxes: [],
          shapeBoxes: lines.flatMap((l) => sparklineShapeBoxes(l.points, strokeWidth, dotRadius)),
          measureWidth: (text, size) => measureWidth(text, size, true),
        })
        : { labelX: plotX, labelY: refY, pillWidth: 0, pillHeight: 0 }),
    }
    : null;

  return {
    lines, xLabels, plotX, plotY, plotW, plotH, bottomY, labelY, labelFontSize, strokeWidth, dotRadius, showDots,
    gridAxis, gridYs, refLine,
    legendItems: legend.items,
    textColor: chartAxisTextColor(item),
    legendTextColor: chartLegendTextColor(item),
    trackColor: item.design?.trackColor ?? "#cbd5e1",
  };
}
