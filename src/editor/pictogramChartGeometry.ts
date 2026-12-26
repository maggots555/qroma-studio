import {
  chartAxisTextColor,
  chartLegendTextColor,
  customChartColors,
  effectiveChartLabels,
  largestRemainderPercents,
} from "./chartExtras";
import { chartLegendLayout } from "./chartLegendRows";
import { defaultGradientEnd } from "./designs";
import type { LayerData } from "./model";

/**
 * Geometría pura para `pictogramChart` (gráfica pictórica / matriz de íconos del grupo `Infografía`).
 *
 * Reparte `density` íconos (4 a 50, defecto `10`) entre las categorías de `chartValues`
 * usando el método de mayor resto (Hamilton), de modo que el total pintado coincide exactamente
 * con la proporción de los datos.
 */

export const pictogramShapes = ["person", "circle", "square", "star"] as const;
export type PictogramShape = (typeof pictogramShapes)[number];

export const pictogramShapeLabels: Record<PictogramShape, string> = {
  person: "Persona",
  circle: "Círculo",
  square: "Cuadrado",
  star: "Estrella",
};

/** Rango efectivo de íconos totales permitidos en `pictogramChart` (`design.density`). */
export const pictogramDensityLimits = { min: 4, max: 50 } as const;
export const defaultPictogramCount = 10;
export const defaultPictogramTrack = "#dcd2be";

export function isPictogramChartStyle(style: string): style is "pictogramChart" {
  return style === "pictogramChart";
}

/** Rutas SVG normalizadas en una caja de `100 × 100` para cada figura pictórica. */
export const pictogramSvgPaths: Record<PictogramShape, string> = {
  person: "M50 8A14 14 0 1 1 50 36A14 14 0 1 1 50 8Z M28 50Q28 40 38 40H62Q72 40 72 50V66Q72 72 66 72H62V92Q62 96 56 96H44Q38 96 38 92V72H34Q28 72 28 66Z",
  circle: "M50 10A40 40 0 1 1 50 90A40 40 0 1 1 50 10Z",
  square: "M24 12H76Q88 12 88 24V76Q88 88 76 88H24Q12 88 12 76V24Q12 12 24 12Z",
  star: "M50 6L62.5 34.5L93.5 37.5L70 58L77 88.5L50 72.5L23 88.5L30 58L6.5 37.5L37.5 34.5Z",
};

/** Reparte exactamente `totalIcons` enteros entre las series proporcionales a `values`. */
export function distributeIconCounts(values: readonly number[], totalIcons: number): number[] {
  const safe = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const sum = safe.reduce((acc, v) => acc + v, 0);
  if (!(sum > 0)) return safe.map((_, i) => (i === 0 ? totalIcons : 0));
  const exact = safe.map((v) => (v / sum) * totalIcons);
  const floors = exact.map((x) => Math.floor(x));
  const remainder = totalIcons - floors.reduce((acc, x) => acc + x, 0);
  const ranked = exact
    .map((x, index) => ({ index, frac: x - floors[index], positive: safe[index] > 0 }))
    .filter((entry) => entry.positive)
    .sort((a, b) => (b.frac !== a.frac ? b.frac - a.frac : a.index - b.index));
  for (let i = 0; i < remainder && i < ranked.length; i += 1) {
    floors[ranked[i].index] += 1;
  }
  return floors;
}

export type PictogramCell = {
  index: number;
  seriesIndex: number;
  x: number;
  y: number;
  size: number;
  color: string;
};

export type PictogramLegendItem = {
  index: number;
  color: string;
  text: string;
  x: number;
  y: number;
  swatchSize: number;
  textWidth: number;
  fontSize: number;
};

/**
 * Elige la cantidad de columnas más cercana a `targetRatio` evitando filas huérfanas
 * cuando existe una cuadrícula rectangular exacta (ej. `10×5` para 50, `5×2` para 10).
 */
export function choosePictogramCols(totalIcons: number, targetRatio: number): number {
  if (totalIcons <= 5) return totalIcons;
  const idealCols = Math.max(2, Math.min(totalIcons, Math.sqrt(totalIcons * Math.max(0.25, targetRatio))));
  let bestCols = Math.round(idealCols);
  let bestScore = Number.POSITIVE_INFINITY;
  for (let cols = 2; cols <= totalIcons; cols += 1) {
    const rows = Math.ceil(totalIcons / cols);
    const ratio = cols / rows;
    const aspectPenalty = Math.abs(Math.log(ratio / Math.max(0.25, targetRatio)));
    // Penaliza huecos en la última fila para preferir divisores limpios cuando la proporción es razonable.
    const emptySlots = rows * cols - totalIcons;
    const remainderPenalty = (emptySlots / totalIcons) * 2.2;
    const score = aspectPenalty + remainderPenalty;
    if (score < bestScore) {
      bestScore = score;
      bestCols = cols;
    }
  }
  return bestCols;
}

/** Calcula la matriz de íconos, el color asignado a cada figura y la leyenda opcional de `pictogramChart`. */
export function pictogramChartGeometry(
  item: Pick<LayerData, "width" | "height" | "color" | "ink" | "design">,
) {
  const w = Math.max(24, item.width);
  const h = Math.max(24, item.height);
  const rawValues = item.design?.chartValues?.length ? item.design.chartValues : [40, 60];
  const totalIcons = Math.max(
    pictogramDensityLimits.min,
    Math.min(pictogramDensityLimits.max, Math.round(item.design?.density ?? defaultPictogramCount)),
  );
  const counts = distributeIconCounts(rawValues, totalIcons);
  const percents = largestRemainderPercents(rawValues);
  const percentUnit = item.design?.chartPercentSpace ? "\u00a0%" : "%";
  const shape: PictogramShape = item.design?.pictogramShape ?? "person";
  const customColors = customChartColors(item);
  const trackColor = item.design?.trackColor ?? defaultPictogramTrack;
  const labels = effectiveChartLabels(item);
  const showValues = Boolean(item.design?.chartShowValues);
  const textColor = chartAxisTextColor(item);
  const hasLegend = labels !== null || showValues;

  const seriesColors = rawValues.map((_, i) => {
    if (customColors) return customColors[i % customColors.length];
    if (i === 0) return item.color;
    if (rawValues.length === 2 && i === 1) return trackColor;
    if (item.design?.chartHighlightIndex === i) return item.design?.endColor ?? defaultGradientEnd;
    return ["#f4b92e", "#e8453c", "#172554", "#64748b"][i % 4];
  });

  const legendFontSize = hasLegend
    ? (item.design?.chartFontSize !== undefined
      ? Math.max(10, Math.min(20, Math.round(item.design.chartFontSize * 0.9)))
      : Math.max(11, Math.min(18, Math.round(Math.min(w, h) * 0.085))))
    : 0;
  const legendTexts = hasLegend
    ? rawValues.map((_, i) => {
      const label = labels?.[i]?.trim() ?? "";
      const pct = `${percents[i]}${percentUnit}`;
      return label ? (showValues ? `${label} (${pct})` : label) : pct;
    })
    : [];
  const legendMeta = hasLegend ? chartLegendLayout(legendTexts, w, legendFontSize, 12) : null;
  const legendBand = legendMeta ? legendMeta.bandHeight : 0;
  const gridH = Math.max(20, h - legendBand);

  // Elige una distribución equilibrada que prioriza cuadrículas exactas sin fila coja.
  const targetRatio = w / Math.max(1, gridH);
  const cols = choosePictogramCols(totalIcons, targetRatio);
  const rows = Math.ceil(totalIcons / cols);
  const cellW = w / cols;
  const cellH = gridH / rows;
  const iconSize = Math.max(8, Math.min(cellW, cellH) * 0.8);
  const padX = (w - cols * cellW) / 2;
  const padY = (gridH - rows * cellH) / 2;

  const assignments: number[] = [];
  counts.forEach((count, seriesIndex) => {
    for (let k = 0; k < count; k += 1) assignments.push(seriesIndex);
  });

  const cells: PictogramCell[] = assignments.slice(0, totalIcons).map((seriesIndex, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    return {
      index: idx,
      seriesIndex,
      x: padX + col * cellW + (cellW - iconSize) / 2,
      y: padY + row * cellH + (cellH - iconSize) / 2,
      size: iconSize,
      color: seriesColors[seriesIndex] ?? trackColor,
    };
  });

  const legendItems: PictogramLegendItem[] = legendMeta
    ? (() => {
      const colW = w / legendMeta.perRow;
      const startY = gridH + 10;
      return rawValues.map((_, i) => ({
        index: i,
        color: seriesColors[i] ?? trackColor,
        text: legendTexts[i] ?? `${percents[i]}${percentUnit}`,
        x: (i % legendMeta.perRow) * colW,
        y: startY + Math.floor(i / legendMeta.perRow) * legendMeta.rowHeight,
        swatchSize: legendMeta.swatchSize,
        textWidth: Math.max(24, colW - legendMeta.swatchSize - 12),
        fontSize: legendMeta.fontSize,
      }));
    })()
    : [];

  return {
    shape,
    path: pictogramSvgPaths[shape],
    cols,
    rows,
    counts,
    cells,
    legendItems,
    textColor,
    legendTextColor: chartLegendTextColor(item),
  };
}
