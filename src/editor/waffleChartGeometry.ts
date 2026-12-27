import {
  chartAxisTextColor,
  chartLegendTextColor,
  customChartColors,
  effectiveChartLabels,
  largestRemainderPercents,
} from "./chartExtras";
import { effectiveChartValues } from "./chartGeometry";
import { measureChartTextWidth } from "./chartRefLabel";
import { defaultGradientEnd } from "./designs";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";

/**
 * Geometría pura para `waffleChart` (cuadrícula editorial 10×10 = 100 celdas del grupo `Infografía`).
 *
 * Reparte exactamente 100 celdas mediante el método de mayor resto (`largestRemainderPercents`)
 * para que las proporciones siempre sumen 100 %. Rellena de abajo hacia arriba (lectura editorial)
 * y soporta leyenda horizontal opcional conswatch, etiqueta y porcentaje exacto.
 */

export const defaultWaffleChartValues: readonly number[] = [64, 36];
export const defaultWaffleTrackColor = "#e2e8f0";

const defaultWafflePalette = ["#b83a4b", "#264c5e", "#c98a2c", "#3f6e5c", "#64748b", "#7c3aed"];

/** Comprueba si el estilo corresponde a la gráfica de cuadrícula 10×10 (`waffleChart`). */
export function isWaffleChartStyle(style: string): style is "waffleChart" {
  return style === "waffleChart";
}

/** Aviso informativo cuando `chartValues` de un `waffleChart` no suma 100 y se reescala a 100 celdas. */
export type WaffleNormalizedWarning = {
  layer: string;
  index: number;
  code: "WAFFLE_NORMALIZED";
  severity: "info";
  /** Suma real recibida en `design.chartValues` (redondeada a 2 decimales). */
  sum: number;
  /** Total de celdas al que se normalizó proporcionalmente la cuadrícula (siempre 100). */
  normalizedTo: 100;
};

/**
 * Revisa si un `waffleChart` visible recibió `design.chartValues` cuya suma difiere de `100`.
 * El motor normaliza automáticamente para no romper el dibujo, pero avisa de forma informativa
 * para que nadie publique una cifra absoluta pensando que ya sumaba 100.
 */
export function waffleNormalizedWarningsForLayer(item: LayerData, index: number): WaffleNormalizedWarning[] {
  if (!item.visible || item.opacity <= 0 || item.kind !== "graphic" || item.assetId) return [];
  if (!isWaffleChartStyle(item.style) || !item.design?.chartValues?.length) return [];
  const rawSum = item.design.chartValues.reduce((acc, value) => acc + value, 0);
  if (Math.abs(rawSum - 100) <= 1e-6) return [];
  const sum = Math.round(rawSum * 100) / 100;
  return [{
    layer: item.name,
    index,
    code: "WAFFLE_NORMALIZED",
    severity: "info",
    sum,
    normalizedTo: 100,
  }];
}

/** Celda individual de la matriz 10×10 lista para dibujarse en Konva. */
export type WaffleTile = {
  index: number;
  x: number;
  y: number;
  size: number;
  radius: number;
  color: string;
  segmentIndex: number;
};

/** Elemento de leyenda inferior para `waffleChart`. */
export type WaffleLegendItem = {
  index: number;
  x: number;
  y: number;
  swatchSize: number;
  fontSize: number;
  text: string;
  textWidth: number;
  color: string;
};

/**
 * Calcula la geometría exacta de `waffleChart` dentro de `width × height`:
 * 100 celdas cuadradas centradas con relleno inferior→superior, colores por categoría y leyenda adaptativa.
 */
export function waffleChartGeometry(
  item: Pick<LayerData, "width" | "height" | "style" | "color" | "ink" | "design"> & { font?: LayerData["font"] },
) {
  const w = Math.max(40, item.width);
  const h = Math.max(40, item.height);
  const values = effectiveChartValues(item);
  const tilePercents = largestRemainderPercents(values, 0);
  const decimals = item.design?.chartDecimals ?? 0;
  const displayPercents = largestRemainderPercents(values, decimals);
  const percentUnit = item.design?.chartPercentSpace ? "\u00a0%" : "%";
  const labels = effectiveChartLabels(item);
  const customColors = customChartColors(item);
  const showValues = Boolean(item.design?.chartShowValues);
  const showLegend = item.design?.chartShowLegend ?? Boolean(labels || showValues);
  const fontFamily = item.font ? canvasFont(item.font) : undefined;
  const measureWidth = (text: string, size: number, bold = false) => measureChartTextWidth(text, size, fontFamily, bold);
  const customFontSize = item.design?.chartFontSize;
  const endColor = item.design?.endColor ?? defaultGradientEnd;
  const highlightIndex = item.design?.chartHighlightIndex;
  const trackColor = item.design?.trackColor ?? defaultWaffleTrackColor;

  const segmentColors = values.map((_, idx) => {
    if (customColors) return customColors[idx % customColors.length];
    if (highlightIndex === idx) return endColor;
    if (idx === 0) return item.color;
    return values.length === 2 && idx === 1 ? trackColor : defaultWafflePalette[idx % defaultWafflePalette.length];
  });

  // Prepara la leyenda inferior antes de dimensionar la matriz para no recortar nunca las etiquetas.
  const legendItemsRaw = showLegend
    ? values.map((_, idx) => {
      const label = labels?.[idx]?.trim() ?? `Serie ${idx + 1}`;
      const pctBody = decimals > 0 ? displayPercents[idx].toFixed(decimals) : String(displayPercents[idx]);
      const text = showValues ? `${label} (${pctBody}${percentUnit})` : label;
      return { index: idx, text, color: segmentColors[idx] };
    })
    : [];

  const legendFontSize = showLegend
    ? (customFontSize !== undefined ? Math.max(9, Math.min(20, Math.round(customFontSize * 0.85))) : Math.max(10, Math.min(16, Math.round(h * 0.068))))
    : 0;
  const swatchSize = Math.max(8, Math.round(legendFontSize * 0.78));
  const rowH = Math.round(legendFontSize * 1.45);
  const itemWidths = legendItemsRaw.map((entry) => Math.ceil(measureWidth(entry.text, legendFontSize, false)) + swatchSize + 8);

  // Distribuye los elementos de leyenda en una o más filas centradas.
  const rows: { items: { rawIdx: number; width: number }[]; width: number }[] = [];
  if (showLegend && legendItemsRaw.length) {
    const colGap = 18;
    let current: { items: { rawIdx: number; width: number }[]; width: number } = { items: [], width: 0 };
    for (let i = 0; i < legendItemsRaw.length; i += 1) {
      const nextW = current.items.length ? current.width + colGap + itemWidths[i] : itemWidths[i];
      if (current.items.length && nextW > w - 8) {
        rows.push(current);
        current = { items: [{ rawIdx: i, width: itemWidths[i] }], width: itemWidths[i] };
      } else {
        current.items.push({ rawIdx: i, width: itemWidths[i] });
        current.width = nextW;
      }
    }
    if (current.items.length) rows.push(current);
  }
  const legendBand = rows.length ? rows.length * rowH + 12 : 0;

  // Dimensiona la matriz cuadrada 10×10 dentro del espacio restante sobre la leyenda.
  const gridAvailH = Math.max(24, h - legendBand);
  const side = Math.max(24, Math.min(w, gridAvailH));
  const gap = Math.max(2, Math.min(8, Math.round(side * 0.018)));
  const cellSize = Math.max(2, (side - gap * 9) / 10);
  const actualSide = cellSize * 10 + gap * 9;
  const originX = (w - actualSide) / 2;
  const originY = (gridAvailH - actualSide) / 2;
  const cutPct = Math.max(0, Math.min(50, item.design?.frameCut ?? 22)) / 100;
  const radius = Math.min(cellSize / 2, cellSize * cutPct);

  // Construye el mapa de 100 celdas llenando de abajo hacia arriba (fila 9 -> fila 0).
  const assignments: number[] = [];
  for (let segIdx = 0; segIdx < tilePercents.length; segIdx += 1) {
    for (let n = 0; n < tilePercents[segIdx] && assignments.length < 100; n += 1) {
      assignments.push(segIdx);
    }
  }
  while (assignments.length < 100) assignments.push(Math.max(0, values.length - 1));

  const tiles: WaffleTile[] = [];
  for (let idx = 0; idx < 100; idx += 1) {
    const col = idx % 10;
    const rowFromBottom = Math.floor(idx / 10);
    const row = 9 - rowFromBottom;
    const segmentIndex = assignments[idx];
    tiles.push({
      index: idx,
      x: originX + col * (cellSize + gap),
      y: originY + row * (cellSize + gap),
      size: cellSize,
      radius,
      color: segmentColors[segmentIndex],
      segmentIndex,
    });
  }

  const legendItems: WaffleLegendItem[] = [];
  const legendStartY = gridAvailH + 8;
  rows.forEach((row, rIdx) => {
    let cursorX = (w - row.width) / 2;
    row.items.forEach((slot) => {
      const entry = legendItemsRaw[slot.rawIdx];
      legendItems.push({
        index: entry.index,
        x: cursorX,
        y: legendStartY + rIdx * rowH,
        swatchSize,
        fontSize: legendFontSize,
        text: entry.text,
        textWidth: Math.max(16, slot.width - swatchSize - 8),
        color: entry.color,
      });
      cursorX += slot.width + 18;
    });
  });

  return {
    tiles,
    legendItems,
    legendTextColor: chartLegendTextColor(item),
    textColor: chartAxisTextColor(item),
    trackColor,
    segmentColors,
  };
}
