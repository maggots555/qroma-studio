import { contrastInkOnHex, resolveChartValueText, type ChartValueFormatOptions, type ChartFormat } from "./chartExtras";
import { measureChartTextWidth } from "./chartRefLabel";
import type { SparklinePoint } from "./chartGeometry";
import { defaultGradientEnd } from "./designs";

/**
 * Cálculo puro de pastillas de pico y mínimo para gráficas de tendencia (`sparkline`).
 *
 * Permite destacar automáticamente el valor máximo y el mínimo de la serie cuando
 * `design.chartShowPeaks` está activo y no se muestran ya todas las cifras (`chartShowValues`).
 * Así el usuario y la IA comunican los puntos clave (ej. picos de actividad) sin saturar la curva.
 */

/** Pastilla calculada en píxeles locales para destacar el pico máximo o mínimo de `sparkline`. */
export type SparklinePeakCallout = {
  index: number;
  kind: "max" | "min";
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  text: string;
  bgColor: string;
  textColor: string;
  dotX: number;
  dotY: number;
};

/** Parámetros necesarios para ubicar las pastillas de pico/mínimo dentro de la caja de `sparkline`. */
export type SparklinePeakInput = {
  points: readonly SparklinePoint[];
  boxWidth: number;
  boxHeight: number;
  padTop: number;
  bottomY: number;
  dotRadius: number;
  hasLabels: boolean;
  labelY: number;
  baseColor: string;
  highlightColor?: string;
  format: ChartFormat;
  formatOptions: ChartValueFormatOptions;
  customValueLabels?: readonly string[];
  customFontSize?: number;
  fontFamily?: string;
};

/** Calcula el aire vertical extra (px) arriba y abajo de `sparkline` cuando `chartShowPeaks` está activo sin `chartShowValues`. */
export function sparklinePeakBand(
  showPeaks: boolean,
  showValues: boolean,
  boxHeight: number,
  dotRadius: number,
  customFontSize?: number,
): number {
  if (!showPeaks || showValues) return 0;
  const fontSize = customFontSize !== undefined
    ? Math.max(10, Math.min(22, Math.round(customFontSize * 0.88)))
    : Math.max(11, Math.min(16, Math.round(Math.min(boxHeight * 0.085, 15))));
  return fontSize + 10 + Math.max(8, dotRadius * 1.9 + 4) + 2;
}

/**
 * Calcula las etiquetas compactas del máximo y el mínimo global de una serie `sparkline`.
 * Si todos los valores son iguales (línea plana), devuelve un arreglo vacío para evitar ruido visual.
 */
export function sparklinePeakCallouts(input: SparklinePeakInput): SparklinePeakCallout[] {
  const { points, boxWidth, boxHeight, dotRadius, hasLabels, labelY, baseColor, highlightColor, format, formatOptions } = input;
  if (points.length < 2) return [];

  let maxIdx = 0;
  let minIdx = 0;
  for (let i = 1; i < points.length; i += 1) {
    if (points[i].value > points[maxIdx].value) maxIdx = i;
    if (points[i].value < points[minIdx].value) minIdx = i;
  }
  // Una serie constante no tiene pico ni valle que valga la pena resaltar.
  if (points[maxIdx].value === points[minIdx].value) return [];

  const fontSize = input.customFontSize !== undefined
    ? Math.max(10, Math.min(22, Math.round(input.customFontSize * 0.88)))
    : Math.max(11, Math.min(16, Math.round(Math.min(boxHeight * 0.085, 15))));
  const pillHeight = fontSize + 10;
  const maxAllowedBottom = hasLabels ? Math.max(pillHeight, labelY - 6) : boxHeight - 2;

  /** Construye una sola pastilla acotada a los bordes laterales y verticales de la caja. */
  const buildCallout = (index: number, kind: "max" | "min"): SparklinePeakCallout => {
    const pt = points[index];
    const valueText = resolveChartValueText(index, pt.value, format, formatOptions, input.customValueLabels);
    const labelPart = pt.label ? `${pt.label} · ` : "";
    const text = `${labelPart}${valueText}`;
    const textW = measureChartTextWidth(text, fontSize, input.fontFamily, true);
    const width = Math.min(boxWidth - 8, Math.max(40, Math.ceil(textW + 18)));
    const x = Math.max(4, Math.min(boxWidth - width - 4, pt.x - width / 2));

    // El pico se coloca encima del nodo y el mínimo debajo; con el aire reservado por sparklinePeakBand nunca pisan la curva.
    const offset = Math.max(8, dotRadius * 1.9 + 4);
    let y = kind === "max"
      ? pt.y - offset - pillHeight
      : pt.y + offset;
    if (kind === "max" && y < 2) {
      y = 2;
    } else if (kind === "min" && y + pillHeight > maxAllowedBottom) {
      y = Math.max(2, maxAllowedBottom - pillHeight);
    }
    y = Math.max(2, Math.min(boxHeight - pillHeight - 2, y));

    const bgColor = pt.solidColor ?? (kind === "max" ? (highlightColor ?? defaultGradientEnd) : baseColor);
    return {
      index,
      kind,
      x,
      y,
      width,
      height: pillHeight,
      fontSize,
      text,
      bgColor,
      textColor: contrastInkOnHex(bgColor),
      dotX: pt.x,
      dotY: pt.y,
    };
  };

  const maxCallout = buildCallout(maxIdx, "max");
  const minCallout = buildCallout(minIdx, "min");

  // Si ambas pastillas se enciman por tener una caja muy pequeña, conserva solo el pico máximo.
  const overlapsX = maxCallout.x < minCallout.x + minCallout.width && maxCallout.x + maxCallout.width > minCallout.x;
  const overlapsY = maxCallout.y < minCallout.y + minCallout.height && maxCallout.y + maxCallout.height > minCallout.y;
  if (overlapsX && overlapsY) return [maxCallout];

  return [maxCallout, minCallout];
}
