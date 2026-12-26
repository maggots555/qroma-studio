import {
  chartAxisTextColor,
  chartLegendTextColor,
  contrastInkOnHex,
  customChartColors,
  effectiveChartLabels,
  largestRemainderPercents,
} from "./chartExtras";
import { chartLegendLayout } from "./chartLegendRows";
import { defaultGradientEnd } from "./designs";
import type { LayerData } from "./model";

/**
 * Geometría pura para `stackedBar` (barra apilada 100 % horizontal o vertical del grupo `Infografía`).
 * Reutiliza `chartValues`, `chartColors`, `chartLabels`, `chartShowValues`, `chartPercentSpace`,
 * `chartOrientation`, `chartLabelColor`, `chartFontSize` y `frameCut`.
 */

export const defaultStackedBarCut = 16;

export function isStackedBarStyle(style: string): style is "stackedBar" {
  return style === "stackedBar";
}

export type StackedBarSegment = {
  index: number;
  value: number;
  percent: number;
  percentText: string;
  label: string;
  color: string;
  textColor: string;
  x: number;
  y: number;
  width: number;
  height: number;
  showInlineText: boolean;
};

export type StackedBarLegendItem = {
  index: number;
  color: string;
  text: string;
  x: number;
  y: number;
  swatchSize: number;
  textWidth: number;
  fontSize: number;
};

export type StackedBarRow = {
  index: number;
  label: string;
  labelX: number;
  labelY: number;
  labelWidth: number;
  barX: number;
  barY: number;
  barW: number;
  barH: number;
  radius: number;
  segments: StackedBarSegment[];
};

const fallbackPalette = ["#1b8a7e", "#f4b92e", "#e8453c", "#172554", "#64748b", "#a855f7"];

/** Construye los segmentos proporcionales (suma exacta 100 %) de una sola barra dentro de su caja. */
function buildRowSegments(
  values: readonly number[],
  barX: number,
  barY: number,
  barW: number,
  barH: number,
  orientation: "horizontal" | "vertical",
  showValues: boolean,
  valueFontSize: number,
  percentUnit: string,
  labels: readonly string[] | null,
  customColors: readonly string[] | null,
  item: Pick<LayerData, "color" | "design">,
): StackedBarSegment[] {
  const total = values.reduce((sum, v) => sum + v, 0);
  const percents = largestRemainderPercents(values);
  const segments: StackedBarSegment[] = [];
  let cursor = 0;
  for (let i = 0; i < values.length; i += 1) {
    const frac = total > 0 ? values[i] / total : 1 / values.length;
    const isHighlight = item.design?.chartHighlightIndex === i;
    const color = customColors
      ? customColors[i % customColors.length]
      : isHighlight
        ? (item.design?.endColor ?? defaultGradientEnd)
        : (i === 0 ? item.color : fallbackPalette[i % fallbackPalette.length]);
    const segLen = (orientation === "horizontal" ? barW : barH) * frac;
    const x = orientation === "horizontal" ? barX + cursor : barX;
    const y = orientation === "horizontal" ? barY : barY + cursor;
    const width = orientation === "horizontal" ? segLen : barW;
    const height = orientation === "horizontal" ? barH : segLen;
    cursor += segLen;
    const percentText = `${percents[i]}${percentUnit}`;
    const showInlineText = showValues && (orientation === "horizontal" ? width >= valueFontSize * 2.5 : height >= valueFontSize * 1.4);
    segments.push({
      index: i,
      value: values[i],
      percent: percents[i],
      percentText,
      label: labels?.[i]?.trim() ?? "",
      color,
      textColor: contrastInkOnHex(color),
      x,
      y,
      width,
      height,
      showInlineText,
    });
  }
  return segments;
}

/**
 * Calcula segmentos proporcionales (suma exacta 100 %), modo comparativo multi-fila (`design.stackedRows`)
 * y leyenda compartida opcional (`design.chartShowLegend`, defecto `true` cuando hay `chartLabels`).
 */
export function stackedBarGeometry(
  item: Pick<LayerData, "width" | "height" | "color" | "ink" | "design">,
) {
  const w = Math.max(20, item.width);
  const h = Math.max(12, item.height);
  const multiRows = item.design?.stackedRows?.length ? item.design.stackedRows : null;
  const fallbackValues = item.design?.chartValues?.length ? item.design.chartValues : [42, 33, 25];
  const rowSpecs = multiRows
    ? multiRows.map((row) => ({ label: row.label, values: row.values.map((v) => Math.max(0, Number.isFinite(v) ? v : 0)) }))
    : [{ label: "", values: fallbackValues.map((v) => Math.max(0, Number.isFinite(v) ? v : 0)) }];

  const firstValues = rowSpecs[0].values;
  const firstPercents = largestRemainderPercents(firstValues);
  const percentUnit = item.design?.chartPercentSpace ? "\u00a0%" : "%";
  const orientation = multiRows ? "horizontal" : (item.design?.chartOrientation ?? "horizontal");
  const labels = effectiveChartLabels(item);
  const showValues = Boolean(item.design?.chartShowValues);
  const customColors = customChartColors(item);
  const textColor = chartAxisTextColor(item);
  const baseFont = item.design?.chartFontSize;
  // Permite apagar la leyenda en barras apiladas con `chartShowLegend: false` (por defecto visible si hay etiquetas).
  const hasLegend = labels !== null && h >= 44 && item.design?.chartShowLegend !== false;

  const legendFontSize = hasLegend
    ? (baseFont !== undefined ? Math.max(10, Math.min(20, Math.round(baseFont * 0.88))) : Math.max(11, Math.min(18, Math.round(Math.min(w, h) * 0.08))))
    : 0;
  // Estima primero la leyenda para reservar su altura antes de distribuir una o varias barras.
  const estLegendBand = hasLegend ? legendFontSize * 1.45 + 10 : 0;
  const estBarAreaH = Math.max(10, h - estLegendBand);
  const rowGap = multiRows ? Math.max(8, Math.min(24, Math.round(estBarAreaH / (rowSpecs.length * 4)))) : 0;
  const estSingleBarH = multiRows
    ? Math.max(10, (estBarAreaH - rowGap * (rowSpecs.length - 1)) / rowSpecs.length)
    : estBarAreaH;
  const estBarShort = orientation === "horizontal" ? estSingleBarH : Math.max(16, Math.min(w, w * 0.65));
  const estValueFontSize = baseFont !== undefined
    ? Math.max(10, Math.min(28, Math.round(baseFont)))
    : Math.max(11, Math.min(22, Math.round(Math.min(orientation === "horizontal" ? w : estBarShort, orientation === "horizontal" ? estBarShort : estBarAreaH) * 0.36)));

  const rowLabelFontSize = multiRows
    ? (baseFont !== undefined ? Math.max(11, Math.min(26, Math.round(baseFont))) : Math.max(12, Math.min(22, Math.round(estSingleBarH * 0.42))))
    : 0;
  const maxRowLabelChars = multiRows ? Math.max(...rowSpecs.map((r) => r.label.length), 1) : 0;
  const rowLabelColW = multiRows
    ? Math.min(w * 0.32, Math.max(48, Math.ceil(maxRowLabelChars * rowLabelFontSize * 0.64 + 12)))
    : 0;
  const rowLabelGap = multiRows ? 12 : 0;
  const availBarW = Math.max(16, w - rowLabelColW - rowLabelGap);

  const estFirstTotal = firstValues.reduce((sum, v) => sum + v, 0);
  const legendTexts = hasLegend
    ? firstValues.map((value, i) => {
      const lbl = labels?.[i]?.trim() ?? "";
      const pctText = `${firstPercents[i]}${percentUnit}`;
      if (!lbl) return pctText;
      if (!showValues) return lbl;
      // En modo multi-fila los porcentajes pueden ocultarse en distintas filas; la leyenda muestra solo el nombre del sector.
      if (multiRows) return lbl;
      const frac = estFirstTotal > 0 ? value / estFirstTotal : 1 / firstValues.length;
      const estFits = orientation === "horizontal"
        ? availBarW * frac >= estValueFontSize * 2.5
        : estBarAreaH * frac >= estValueFontSize * 1.4;
      return estFits ? lbl : `${lbl} (${pctText})`;
    })
    : [];

  const legendMeta = hasLegend ? chartLegendLayout(legendTexts, w, legendFontSize, 10) : null;
  const legendBand = legendMeta ? legendMeta.bandHeight : 0;
  const barAreaH = Math.max(10, h - legendBand);
  const singleBarH = multiRows
    ? Math.max(10, (barAreaH - rowGap * (rowSpecs.length - 1)) / rowSpecs.length)
    : barAreaH;
  const barThickness = orientation === "horizontal" ? singleBarH : Math.max(16, Math.min(w, w * 0.65));
  const barW = orientation === "horizontal" ? availBarW : barThickness;
  const barX0 = multiRows
    ? rowLabelColW + rowLabelGap
    : (orientation === "horizontal" ? 0 : (w - barThickness) / 2);
  const cut = item.design?.frameCut ?? defaultStackedBarCut;
  const radius = Math.min(barW, singleBarH) * (Math.min(50, Math.max(0, cut)) / 100);
  const valueFontSize = baseFont !== undefined
    ? Math.max(10, Math.min(28, Math.round(baseFont)))
    : Math.max(11, Math.min(22, Math.round(Math.min(barW, singleBarH) * 0.36)));

  const rows: StackedBarRow[] = rowSpecs.map((spec, rowIdx) => {
    const rowY = multiRows ? rowIdx * (singleBarH + rowGap) : 0;
    const rowBarH = orientation === "horizontal" ? singleBarH : barAreaH;
    const segments = buildRowSegments(
      spec.values, barX0, rowY, barW, rowBarH, orientation, showValues, valueFontSize, percentUnit, labels, customColors, item,
    );
    return {
      index: rowIdx,
      label: spec.label,
      labelX: 0,
      labelY: rowY,
      labelWidth: Math.max(0, rowLabelColW - 4),
      barX: barX0,
      barY: rowY,
      barW,
      barH: rowBarH,
      radius,
      segments,
    };
  });

  const primaryRow = rows[0];
  const segments = primaryRow.segments;

  const legendItems: StackedBarLegendItem[] = legendMeta
    ? (() => {
      const colW = w / legendMeta.perRow;
      const startY = barAreaH + 8;
      return segments.map((seg, i) => {
        const resolvedText = seg.label
          ? (!multiRows && showValues && !seg.showInlineText ? `${seg.label} (${seg.percentText})` : seg.label)
          : seg.percentText;
        return {
          index: seg.index,
          color: seg.color,
          text: resolvedText,
          x: (i % legendMeta.perRow) * colW,
          y: startY + Math.floor(i / legendMeta.perRow) * legendMeta.rowHeight,
          swatchSize: legendMeta.swatchSize,
          textWidth: Math.max(24, colW - legendMeta.swatchSize - 12),
          fontSize: legendMeta.fontSize,
        };
      });
    })()
    : [];

  return {
    barX: primaryRow.barX,
    barY: primaryRow.barY,
    barW: primaryRow.barW,
    barH: primaryRow.barH,
    radius,
    valueFontSize,
    rowLabelFontSize,
    textColor,
    legendTextColor: chartLegendTextColor(item),
    rows,
    segments,
    legendItems,
    strokeWidth: item.design?.badgeBorderWidth ?? 0,
    strokeColor: item.design?.badgeBorderColor ?? item.ink,
  };
}
