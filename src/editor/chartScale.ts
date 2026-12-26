/**
 * Escala matemática compartida (`linear` o `log`) para `barChart` y `sparkline`.
 *
 * En modo `"log"` utiliza `log10(1 + x)` para datos no negativos (`x >= 0`), de modo que:
 * - el valor `0` se apoya exactamente en la línea base sin producir `-Infinity` ni `NaN`;
 * - series exponenciales (p. ej. `[1, 10, 100, 1000, 10000]`) conservan pasos legibles entre órdenes de magnitud;
 * - las marcas de escala (`chartShowGridLabels`) invierten exactamente la fórmula para mostrar valores reales.
 */

/** Escalas verticales/longitudinales admitidas en `barChart` y `sparkline`. */
export const chartScales = ["linear", "log"] as const;
export type ChartScale = (typeof chartScales)[number];

/** Etiquetas en español para el selector de escala en el inspector. */
export const chartScaleLabels: Record<ChartScale, string> = {
  linear: "Lineal",
  log: "Logarítmica (log₁₀)",
};

/** Transforma un valor no negativo al espacio de dibujo (`log10(1 + v)` en modo `"log"`). */
function projectValue(value: number, scale: ChartScale): number {
  const safe = Math.max(0, Number.isFinite(value) ? value : 0);
  return scale === "log" ? Math.log10(1 + safe) : safe;
}

/**
 * Normaliza `value` al intervalo `[0, 1]` dentro de `[minVal, maxVal]` según la escala elegida.
 * Si `maxVal <= minVal`, devuelve `0` (o el valor de respaldo que indique el llamador).
 */
export function normalizeChartScaleValue(
  value: number,
  minVal: number,
  maxVal: number,
  scale: ChartScale = "linear",
): number {
  const lo = projectValue(minVal, scale);
  const hi = projectValue(maxVal, scale);
  const span = hi - lo;
  if (!(span > 0)) return 0;
  return (projectValue(value, scale) - lo) / span;
}

/**
 * Convierte una fracción `0..1` de regreso al valor numérico real dentro de `[minVal, maxVal]`.
 * Se usa para etiquetar las líneas guía (`chartShowGridLabels`) con cifras reales en escala logarítmica.
 */
export function invertChartScaleValue(
  fraction: number,
  minVal: number,
  maxVal: number,
  scale: ChartScale = "linear",
): number {
  const lo = projectValue(minVal, scale);
  const hi = projectValue(maxVal, scale);
  const projected = lo + (hi - lo) * fraction;
  if (scale === "log") {
    return Math.max(0, 10 ** projected - 1);
  }
  return projected;
}
