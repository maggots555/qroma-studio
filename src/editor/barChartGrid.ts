/**
 * Cálculo puro de posiciones de líneas guía (`design.chartShowGrid`) para gráficas de barras (`barChart`).
 *
 * Se comparte entre la variante vertical (`ChartArtwork.tsx`) y la horizontal (`HorizontalBarChartArtwork.tsx`)
 * para dibujar guías discretas al 25 %, 50 %, 75 % y 100 % sin depender de la línea base (0 %).
 */

/** Fracciones estándar de escala sobre el área útil del gráfico (omite 0 %, donde ya existe la línea base). */
export const defaultBarChartGridFractions = [0.25, 0.5, 0.75, 1] as const;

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
