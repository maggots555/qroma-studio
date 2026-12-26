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

const fallbackPalette = ["#1b8a7e", "#f4b92e", "#e8453c", "#172554", "#64748b", "#a855f7"];

/** Calcula segmentos proporcionales (suma exacta 100 %) y leyenda opcional para `stackedBar`. */
export function stackedBarGeometry(
  item: Pick<LayerData, "width" | "height" | "color" | "ink" | "design">,
) {
  const w = Math.max(20, item.width);
  const h = Math.max(12, item.height);
  const rawValues = item.design?.chartValues?.length ? item.design.chartValues : [42, 33, 25];
  const values = rawValues.map((v) => Math.max(0, Number.isFinite(v) ? v : 0));
  const total = values.reduce((sum, v) => sum + v, 0);
  const percents = largestRemainderPercents(values);
  const percentUnit = item.design?.chartPercentSpace ? "\u00a0%" : "%";
  const orientation = item.design?.chartOrientation ?? "horizontal";
  const labels = effectiveChartLabels(item);
  const showValues = Boolean(item.design?.chartShowValues);
  const customColors = customChartColors(item);
  const textColor = chartAxisTextColor(item);
  const baseFont = item.design?.chartFontSize;
  const hasLegend = labels !== null && h >= 44;

  const legendFontSize = hasLegend
    ? (baseFont !== undefined ? Math.max(10, Math.min(20, Math.round(baseFont * 0.88))) : Math.max(11, Math.min(18, Math.round(Math.min(w, h) * 0.08))))
    : 0;
  // Estima primero si cada porcentaje cabe dentro de su segmento para no repetir "(74%)" en la leyenda inferior.
  const estLegendBand = hasLegend ? legendFontSize * 1.45 + 10 : 0;
  const estBarAreaH = Math.max(10, h - estLegendBand);
  const estBarShort = orientation === "horizontal" ? estBarAreaH : Math.max(16, Math.min(w, w * 0.65));
  const estValueFontSize = baseFont !== undefined
    ? Math.max(10, Math.min(28, Math.round(baseFont)))
    : Math.max(11, Math.min(22, Math.round(Math.min(orientation === "horizontal" ? w : estBarShort, orientation === "horizontal" ? estBarShort : estBarAreaH) * 0.36)));
  const legendTexts = hasLegend
    ? values.map((value, i) => {
      const lbl = labels?.[i]?.trim() ?? "";
      const pctText = `${percents[i]}${percentUnit}`;
      if (!lbl) return pctText;
      if (!showValues) return lbl;
      const frac = total > 0 ? value / total : 1 / values.length;
      const estFits = orientation === "horizontal"
        ? w * frac >= estValueFontSize * 2.5
        : estBarAreaH * frac >= estValueFontSize * 1.4;
      return estFits ? lbl : `${lbl} (${pctText})`;
    })
    : [];
  const legendMeta = hasLegend ? chartLegendLayout(legendTexts, w, legendFontSize, 10) : null;
  const legendBand = legendMeta ? legendMeta.bandHeight : 0;
  const barAreaH = Math.max(10, h - legendBand);
  const barThickness = orientation === "horizontal" ? barAreaH : Math.max(16, Math.min(w, w * 0.65));
  const barX = orientation === "horizontal" ? 0 : (w - barThickness) / 2;
  const barY = 0;
  const barW = orientation === "horizontal" ? w : barThickness;
  const barH = orientation === "horizontal" ? barThickness : barAreaH;
  const cut = item.design?.frameCut ?? defaultStackedBarCut;
  const radius = Math.min(barW, barH) * (Math.min(50, Math.max(0, cut)) / 100);
  const valueFontSize = baseFont !== undefined
    ? Math.max(10, Math.min(28, Math.round(baseFont)))
    : Math.max(11, Math.min(22, Math.round(Math.min(barW, barH) * 0.36)));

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

  const legendItems: StackedBarLegendItem[] = legendMeta
    ? (() => {
      const colW = w / legendMeta.perRow;
      const startY = barAreaH + 8;
      return segments.map((seg, i) => {
        // Garantiza coherencia final entre el porcentaje dibujado dentro de la barra y el texto de la leyenda.
        const resolvedText = seg.label
          ? (showValues && !seg.showInlineText ? `${seg.label} (${seg.percentText})` : seg.label)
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
    barX,
    barY,
    barW,
    barH,
    radius,
    valueFontSize,
    textColor,
    legendTextColor: chartLegendTextColor(item),
    segments,
    legendItems,
    strokeWidth: item.design?.badgeBorderWidth ?? 0,
    strokeColor: item.design?.badgeBorderColor ?? item.ink,
  };
}
