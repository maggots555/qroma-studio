import {
  chartAxisTextColor,
  chartLegendTextColor,
  chartValueFormatOptions,
  contrastInkOnHex,
  customChartColors,
  effectiveChartLabels,
  formatChartValue,
  largestRemainderPercents,
  type ChartValueMode,
} from "./chartExtras";
import { chartLegendLayout } from "./chartLegendRows";
import { measureChartTextWidth } from "./chartRefLabel";
import { defaultGradientEnd } from "./designs";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";

/**
 * Geometría pura para `stackedBar` (barra apilada 100 % horizontal o vertical del grupo `Infografía`).
 * Reutiliza `chartValues`, `chartColors`, `chartLabels`, `chartShowValues`, `chartValueMode`,
 * `chartFormat`, `chartDecimals`, `chartPrefix`, `chartSuffix`, `chartPercentSpace`,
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
  /** Texto efectivo mostrado dentro del segmento según `design.chartValueMode` (`percent`, `value` o `both`). */
  displayText: string;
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

/** Formatea el texto visible de un segmento de `stackedBar` según el modo elegido (`percent`, `value` o `both`). */
function formatSegmentDisplayText(
  value: number,
  percentText: string,
  valueMode: ChartValueMode,
  item: Pick<LayerData, "design">,
): string {
  if (valueMode === "percent") return percentText;
  const formattedValue = formatChartValue(value, item.design?.chartFormat ?? "number", chartValueFormatOptions(item.design));
  return valueMode === "value" ? formattedValue : `${formattedValue} (${percentText})`;
}

/** Construye los segmentos proporcionales (suma exacta 100 %) de una sola barra dentro de su caja. */
function buildRowSegments(
  values: readonly number[],
  barX: number,
  barY: number,
  barW: number,
  barH: number,
  orientation: "horizontal" | "vertical",
  showValues: boolean,
  valueMode: ChartValueMode,
  decimals: number,
  valueFontSize: number,
  fontFamily: string | undefined,
  percentUnit: string,
  labels: readonly string[] | null,
  customColors: readonly string[] | null,
  item: Pick<LayerData, "color" | "design">,
): StackedBarSegment[] {
  const total = values.reduce((sum, v) => sum + v, 0);
  const percents = largestRemainderPercents(values, decimals);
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
    const pctBody = decimals > 0 ? percents[i].toFixed(decimals) : String(percents[i]);
    const percentText = `${pctBody}${percentUnit}`;
    const displayText = formatSegmentDisplayText(values[i], percentText, valueMode, item);
    // Mide el texto real en píxeles para que etiquetas largas (p. ej. "39.7 h (65%)") no se desborden en segmentos angostos.
    const measuredW = showValues ? measureChartTextWidth(displayText, valueFontSize, fontFamily, true) + 12 : 0;
    const showInlineText = showValues && (orientation === "horizontal" ? width >= Math.max(valueFontSize * 2.5, measuredW) : height >= valueFontSize * 1.4 && width >= measuredW * 0.85);
    segments.push({
      index: i,
      value: values[i],
      percent: percents[i],
      percentText,
      displayText,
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
 * Calcula segmentos proporcionales (suma exacta 100 %), modo comparativo multi-fila (`design.stackedRows`),
 * modo de etiqueta visible (`design.chartValueMode`) y leyenda compartida opcional (`design.chartShowLegend`).
 */
export function stackedBarGeometry(
  item: Pick<LayerData, "width" | "height" | "color" | "ink" | "design"> & { font?: LayerData["font"] },
) {
  const w = Math.max(20, item.width);
  const h = Math.max(12, item.height);
  const multiRows = item.design?.stackedRows?.length ? item.design.stackedRows : null;
  const fallbackValues = item.design?.chartValues?.length ? item.design.chartValues : [42, 33, 25];
  const rowSpecs = multiRows
    ? multiRows.map((row) => ({ label: row.label, values: row.values.map((v) => Math.max(0, Number.isFinite(v) ? v : 0)) }))
    : [{ label: "", values: fallbackValues.map((v) => Math.max(0, Number.isFinite(v) ? v : 0)) }];

  const valueMode: ChartValueMode = item.design?.chartValueMode ?? "percent";
  const decimals = item.design?.chartDecimals ?? 0;
  const fontFamily = item.font ? canvasFont(item.font) : undefined;
  const firstValues = rowSpecs[0].values;
  const firstPercents = largestRemainderPercents(firstValues, decimals);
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
      const pctBody = decimals > 0 ? firstPercents[i].toFixed(decimals) : String(firstPercents[i]);
      const pctText = `${pctBody}${percentUnit}`;
      const dispText = formatSegmentDisplayText(value, pctText, valueMode, item);
      if (!lbl) return dispText;
      if (!showValues) return lbl;
      // En modo multi-fila los valores pueden ocultarse en distintas filas; la leyenda muestra solo el nombre del sector.
      if (multiRows) return lbl;
      const frac = estFirstTotal > 0 ? value / estFirstTotal : 1 / firstValues.length;
      const measuredW = measureChartTextWidth(dispText, estValueFontSize, fontFamily, true) + 12;
      const estFits = orientation === "horizontal"
        ? availBarW * frac >= Math.max(estValueFontSize * 2.5, measuredW)
        : estBarAreaH * frac >= estValueFontSize * 1.4 && estBarShort >= measuredW * 0.85;
      return estFits ? lbl : `${lbl} (${dispText})`;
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
      spec.values, barX0, rowY, barW, rowBarH, orientation, showValues, valueMode, decimals, valueFontSize, fontFamily, percentUnit, labels, customColors, item,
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
          ? (!multiRows && showValues && !seg.showInlineText ? `${seg.label} (${seg.displayText})` : seg.label)
          : seg.displayText;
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
