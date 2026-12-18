import type { z } from "zod";
import { borderDashPattern } from "./badgeBorder";
import { defaultGradientEnd } from "./designs";
import type { LayerData } from "./model";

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

/** Comprueba si el estilo es una de las gráficas paramétricas con datos reales. */
export function isChartStyle(style: string): style is "barChart" | "sparkline" | "donutChart" {
  return isBarChartStyle(style) || isSparklineStyle(style) || isDonutChartStyle(style);
}

/** Devuelve los valores efectivos de la gráfica, recurriendo al ejemplo por defecto si aún no se fijaron. */
export function effectiveChartValues(
  item: Pick<LayerData, "style" | "design">,
): readonly number[] {
  const custom = item.design?.chartValues;
  if (custom && custom.length >= chartLimits.minItems) return custom;
  if (isDonutChartStyle(item.style)) return [42, 28, 18, 12];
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
  trackY: number;
  trackHeight: number;
};

/**
 * Calcula la geometría exacta de `barChart` en píxeles de la caja `width × height`:
 * separación proporcional entre barras, altura normalizada al valor máximo, piso mínimo visible,
 * redondeo superior (`frameCut`), borde opcional y barra destacada (`chartHighlightIndex`).
 */
export function barChartGeometry(
  item: Pick<LayerData, "width" | "height" | "style" | "color" | "ink" | "design">,
) {
  const w = Math.max(1, item.width);
  const h = Math.max(1, item.height);
  const values = effectiveChartValues(item);
  const count = values.length;
  const maxVal = Math.max(...values, 0);

  // Reserva espacio inferior para la línea base y un respiro superior para evitar cortes por borde o sombra.
  const baselineThickness = Math.max(2, Math.min(4, Math.round(h * 0.015)));
  const topPad = Math.max(2, Math.round(h * 0.03));
  const bottomPad = baselineThickness + Math.max(4, Math.round(h * 0.03));
  const plotHeight = Math.max(4, h - topPad - bottomPad);
  const baselineY = h - baselineThickness / 2;

  // Calcula separación proporcional entre barras (máximo ~32 % del ancho de cada ranura).
  const gap = count > 1 ? Math.max(4, Math.min(28, (w / count) * 0.28)) : 0;
  const barWidth = Math.max(4, (w - gap * (count - 1)) / count);
  const rawBorder = item.design?.badgeBorderWidth ?? 0;
  const strokeWidth = rawBorder > 0 ? Math.min(rawBorder, Math.min(barWidth, plotHeight) * 0.22) : 0;
  const inset = strokeWidth / 2;
  const cut = Math.min(50, Math.max(0, item.design?.frameCut ?? defaultBarChartCut)) / 100;
  const highlightIndex = item.design?.chartHighlightIndex;

  const bars: BarChartBar[] = values.map((value, index) => {
    const ratio = maxVal > 0 ? value / maxVal : 0;
    // Conserva una barra mínima visible (4 px) incluso en valores 0 para no perder su posición en la serie.
    const rawHeight = value <= 0 ? Math.min(plotHeight, 4) : Math.max(6, plotHeight * ratio);
    const height = Math.max(1, rawHeight - strokeWidth);
    const width = Math.max(1, barWidth - strokeWidth);
    const x = index * (barWidth + gap) + inset;
    const y = topPad + (plotHeight - rawHeight) + inset;
    const radius = Math.min(width * cut, height / 2, width / 2);
    return {
      index,
      value,
      x,
      y,
      width,
      height,
      radius,
      highlighted: highlightIndex === index,
      trackY: topPad,
      trackHeight: plotHeight,
    };
  });

  return {
    bars,
    baselineY,
    baselineThickness,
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
  item: Pick<LayerData, "width" | "height" | "style" | "color" | "design">,
) {
  const w = Math.max(1, item.width);
  const h = Math.max(1, item.height);
  const values = effectiveChartValues(item);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  // Cuando todos los valores son iguales, centra la línea horizontal a mitad del área de dibujo.
  const span = maxVal - minVal;

  const weight = (item.design?.stroke ?? 100) / 100;
  const strokeWidth = Math.max(2, Math.min(Math.min(w, h) * 0.14, Math.min(w, h) * 0.032 * weight));
  const showDots = item.design?.chartShowDots ?? true;
  const showArea = item.design?.chartShowArea ?? true;
  const smooth = item.design?.chartSmooth ?? true;
  const dotRadius = showDots ? Math.max(3.5, strokeWidth * 1.35) : 0;

  const padX = Math.max(dotRadius + 4, strokeWidth);
  const padTop = Math.max(dotRadius + 4, strokeWidth);
  const padBottom = Math.max(dotRadius + 6, strokeWidth + 2);
  const plotW = Math.max(1, w - padX * 2);
  const plotH = Math.max(1, h - padTop - padBottom);
  const bottomY = padTop + plotH;
  const highlightIndex = item.design?.chartHighlightIndex;

  const points: SparklinePoint[] = values.map((value, index) => {
    const nx = values.length > 1 ? index / (values.length - 1) : 0.5;
    const ny = span > 0 ? (value - minVal) / span : 0.5;
    return {
      index,
      value,
      x: padX + nx * plotW,
      y: padTop + (1 - ny) * plotH,
      highlighted: highlightIndex === index,
    };
  });

  const linePath = smooth
    ? smoothSvgPath(points, padTop, bottomY)
    : points.map((pt, idx) => `${idx === 0 ? "M" : "L"}${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`).join(" ");

  const first = points[0];
  const last = points[points.length - 1];
  const areaPath = first && last
    ? `${linePath} L${last.x.toFixed(2)} ${bottomY.toFixed(2)} L${first.x.toFixed(2)} ${bottomY.toFixed(2)} Z`
    : "";

  const gridYs = [padTop, padTop + plotH * 0.5, bottomY];

  return {
    points,
    linePath,
    areaPath,
    strokeWidth,
    dotRadius,
    showDots,
    showArea,
    smooth,
    gridYs,
    padX,
    plotW,
    plotH,
    padTop,
    bottomY,
    trackColor: item.design?.trackColor ?? defaultChartTrackColor,
    highlightColor: item.design?.endColor ?? defaultGradientEnd,
  };
}

/**
 * Valida dentro de `documentSchema` que los ajustes de datos (`chartValues`, `chartShowArea`,
 * `chartShowDots`, `chartSmooth`, `chartHighlightIndex`) solo se guarden en gráficas `barChart` o `sparkline`
 * y que el índice destacado exista dentro de la serie.
 */
export function validateChartDesign(
  item: LayerData,
  index: number,
  ctx: z.RefinementCtx,
) {
  const design = item.design;
  if (!design) return;
  const chartField = design.chartValues !== undefined ? "chartValues"
    : design.chartShowArea !== undefined ? "chartShowArea"
    : design.chartShowDots !== undefined ? "chartShowDots"
    : design.chartSmooth !== undefined ? "chartSmooth"
    : design.chartHighlightIndex !== undefined ? "chartHighlightIndex" : null;
  if (!chartField) return;
  if (item.kind !== "graphic" || item.assetId || !isChartStyle(item.style)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", chartField],
      message: "Usa los ajustes de datos de gráfica solo en estilos barChart, sparkline o donutChart sin imagen",
    });
    return;
  }
  if (design.chartHighlightIndex !== undefined) {
    const values = effectiveChartValues(item);
    if (design.chartHighlightIndex >= values.length) {
      ctx.addIssue({
        code: "custom",
        path: ["layers", index, "design", "chartHighlightIndex"],
        message: `El índice destacado (${design.chartHighlightIndex}) supera los ${values.length} valores de la gráfica`,
      });
    }
  }
}
