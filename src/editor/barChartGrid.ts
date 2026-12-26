import { formatChartValue, type ChartFormat, type ChartValueFormatOptions } from "./chartExtras";
import { invertChartScaleValue, type ChartScale } from "./chartScale";

/**
 * Cálculo puro de posiciones y números de escala para las líneas guía (`chartShowGrid` y
 * `chartShowGridLabels`) de gráficas de barras (`barChart`).
 *
 * Se comparte entre la variante vertical (`ChartArtwork.tsx`) y la horizontal (`HorizontalBarChartArtwork.tsx`)
 * para dibujar guías discretas al 25 %, 50 %, 75 % y 100 % sin depender de la línea base (0 %).
 */

/** Fracciones estándar de escala sobre el área útil del gráfico (omite 0 %, donde ya existe la línea base). */
export const defaultBarChartGridFractions = [0.25, 0.5, 0.75, 1] as const;

/** Marca individual de escala asociada a una línea guía (valor real y texto formateado). */
export type BarChartGridTick = {
  fraction: number;
  value: number;
  label: string;
};

/** Reserva geométrica compartida por `barChart` vertical y horizontal cuando `chartShowGridLabels` está activo. */
export type BarChartGridAxis = {
  fontSize: number;
  /** Ancho reservado a la izquierda del área de barras en orientación vertical (0 si está apagado o en horizontal). */
  leftPad: number;
  /** Alto reservado debajo del área de barras en orientación horizontal (0 si está apagado o en vertical). */
  bottomBand: number;
  ticks: BarChartGridTick[];
};

/**
 * Devuelve las coordenadas en píxeles de las líneas guía horizontales (en `barChart` vertical)
 * o verticales (en `barChart` horizontal).
 *
 * - En `vertical`, `0 %` está abajo (`start + length`) y `100 %` arriba (`start`).
 * - En `horizontal`, `0 %` está a la izquierda (`start`) y `100 %` a la derecha (`start + length`).
 */
export function barChartGridPositions(
  start: number,
  length: number,
  orientation: "vertical" | "horizontal",
  fractions: readonly number[] = defaultBarChartGridFractions,
): number[] {
  if (!(length > 0)) return [];
  return fractions
    .filter((f) => f > 0 && f <= 1)
    .map((fraction) => (orientation === "vertical" ? start + length * (1 - fraction) : start + length * fraction));
}

/** Calcula el tamaño discreto de tipografía para los números de escala de las guías. */
export function barChartGridLabelFontSize(refBoxSize: number, customFontSize?: number): number {
  if (customFontSize !== undefined) {
    return Math.max(8, Math.min(20, Math.round(customFontSize * 0.68)));
  }
  return Math.max(9, Math.min(13, Math.round(refBoxSize * 0.048)));
}

/**
 * Calcula los valores y textos formateados de las líneas guía usando las mismas opciones
 * (`chartFormat`, `chartDecimals`, `chartPrefix`, `chartSuffix`, `chartPercentSpace`) que las barras.
 */
export function barChartGridTicks(
  scaleMax: number,
  format: ChartFormat = "number",
  formatOpts?: ChartValueFormatOptions,
  fractions: readonly number[] = defaultBarChartGridFractions,
  scale: ChartScale = "linear",
): BarChartGridTick[] {
  if (!(scaleMax > 0)) return [];
  return fractions
    .filter((f) => f > 0 && f <= 1)
    .map((fraction) => {
      const value = invertChartScaleValue(fraction, 0, scaleMax, scale);
      // En escala log10(1+x), ajusta valores a menos de 2 % de una potencia de 10 (9 → 10, 99 → 100, 999 → 1k) para etiquetas limpias.
      let cleanValue = value;
      if (formatOpts?.decimals === undefined) {
        if (scale === "log" && value >= 8) {
          const power = 10 ** Math.round(Math.log10(value + 1));
          cleanValue = Math.abs((value + 1) / power - 1) < 0.02 ? power : Math.round(value);
        } else {
          cleanValue = Math.round(value * 100) / 100;
        }
      }
      return {
        fraction,
        value: cleanValue,
        label: formatChartValue(cleanValue, format, formatOpts),
      };
    });
}

/**
 * Calcula las marcas de escala y el margen exacto (`leftPad` en vertical, `bottomBand` en horizontal)
 * para evitar cualquier colisión con barras, valores o etiquetas de categoría.
 */
export function barChartGridAxisReserve(params: {
  showLabels: boolean;
  scaleMax: number;
  format: ChartFormat;
  formatOpts?: ChartValueFormatOptions;
  orientation: "vertical" | "horizontal";
  width: number;
  height: number;
  customFontSize?: number;
  scale?: ChartScale;
  measureWidth: (text: string, size: number, bold?: boolean) => number;
}): BarChartGridAxis {
  if (!params.showLabels || !(params.scaleMax > 0)) {
    return { fontSize: 0, leftPad: 0, bottomBand: 0, ticks: [] };
  }
  const refSize = params.orientation === "vertical" ? params.height : Math.min(params.width, params.height * 1.4);
  const fontSize = barChartGridLabelFontSize(refSize, params.customFontSize);
  const ticks = barChartGridTicks(params.scaleMax, params.format, params.formatOpts, defaultBarChartGridFractions, params.scale ?? "linear");
  if (!ticks.length) {
    return { fontSize: 0, leftPad: 0, bottomBand: 0, ticks: [] };
  }
  if (params.orientation === "vertical") {
    const widest = Math.max(...ticks.map((tick) => params.measureWidth(tick.label, fontSize, false)), 0);
    // Acota la columna de escala al 24 % del ancho para no aplastar las barras en cajas muy angostas.
    const leftPad = Math.min(Math.round(params.width * 0.24), Math.max(24, Math.ceil(widest + 10)));
    return { fontSize, leftPad, bottomBand: 0, ticks };
  }
  const bottomBand = Math.round(fontSize * 1.4) + 6;
  return { fontSize, leftPad: 0, bottomBand, ticks };
}
