/**
 * Utilidades puras para mapear posiciones horizontales proporcionales (`design.chartXValues`)
 * en gráficas `sparkline` (por ejemplo, `[2004, 2012, 2026]` colocando `2012` al 36.4 %
 * en vez del 50 % equidistante por índice).
 */

/**
 * Comprueba si `chartXValues` es una serie válida para usar escala X proporcional:
 * misma longitud que `values`, números finitos y estrictamente crecientes.
 */
export function hasValidSparklineXValues(
  values: readonly number[],
  xValues: readonly number[] | undefined,
): xValues is readonly number[] {
  if (!xValues || xValues.length !== values.length || xValues.length < 2) return false;
  for (let i = 0; i < xValues.length; i += 1) {
    const val = xValues[i];
    if (!Number.isFinite(val)) return false;
    if (i > 0 && val <= xValues[i - 1]) return false;
  }
  return true;
}

/**
 * Devuelve la fracción horizontal `[0..1]` de cada punto de una `sparkline`.
 * Si `xValues` es válida y estrictamente creciente, respeta la proporción real del eje X;
 * si no, mantiene el reparto uniforme por índice (`i / (n - 1)`).
 */
export function sparklineNormalizedXs(
  values: readonly number[],
  xValues?: readonly number[],
): number[] {
  const n = values.length;
  if (n <= 1) return [0.5];
  if (!hasValidSparklineXValues(values, xValues)) {
    return values.map((_, index) => index / (n - 1));
  }
  const minX = xValues[0];
  const span = xValues[n - 1] - minX;
  if (!(span > 0)) return values.map((_, index) => index / (n - 1));
  return xValues.map((x) => (x - minX) / span);
}

/** Parsea una lista de valores X separados por comas o espacios (vacío limpia la escala proporcional). */
export function parseSparklineXValuesInput(
  raw: string,
  expectedLength: number,
): { xValues: number[] } | { error: string } {
  if (!raw.trim()) return { xValues: [] };
  const tokens = raw.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
  const nums = tokens.map((t) => Number(t));
  if (nums.some((n) => !Number.isFinite(n))) {
    return { error: "Usa solo números válidos separados por comas." };
  }
  if (nums.length !== expectedLength) {
    return { error: `Indica exactamente ${expectedLength} valores X (uno por cada dato).` };
  }
  for (let i = 1; i < nums.length; i += 1) {
    if (nums[i] <= nums[i - 1]) {
      return { error: "Los valores X deben ir en orden estrictamente creciente." };
    }
  }
  return { xValues: nums };
}

/**
 * Decide qué etiquetas del eje X pueden mostrarse sin encimarse cuando `chartXValues` agrupa puntos
 * muy cerca entre sí (p. ej. `2020` y `2026` en un rango `1900..2026`).
 * Siempre conserva el primer y el último valor no vacío para anclar los extremos del rango.
 */
export function selectVisibleSparklineXLabels(
  items: readonly { x: number; label: string; width: number }[],
  minGap = 6,
): boolean[] {
  const visible = items.map(() => false);
  const nonEmpty = items
    .map((item, index) => ({ ...item, index }))
    .filter((item) => item.label.trim().length > 0);
  if (!nonEmpty.length) return visible;

  const first = nonEmpty[0];
  const last = nonEmpty[nonEmpty.length - 1];
  visible[first.index] = true;
  if (last.index === first.index) return visible;

  visible[last.index] = true;
  let leftBound = first.x + first.width / 2;
  const rightLimit = last.x - last.width / 2;

  for (let i = 1; i < nonEmpty.length - 1; i += 1) {
    const item = nonEmpty[i];
    const itemLeft = item.x - item.width / 2;
    const itemRight = item.x + item.width / 2;
    if (itemLeft >= leftBound + minGap && itemRight <= rightLimit - minGap) {
      visible[item.index] = true;
      leftBound = itemRight;
    }
  }
  return visible;
}
