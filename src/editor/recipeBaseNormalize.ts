// Claves que un modelo o usuario puede escribir por error en lugar de `color` dentro de base.blank.
const blankColorAliases = ["backgroundColor", "fill", "colour"] as const;

/** Lee un número finito positivo desde un número o una cadena numérica. */
function positiveNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return undefined;
}

/**
 * Normaliza las dimensiones y el color inicial de una base en blanco (`type: "blank"`).
 * Redondea ancho y alto a enteros y traduce alias comunes (`backgroundColor`, `fill`) a `color` en minúsculas.
 */
export function normalizeBlankBase(next: Record<string, unknown>) {
  const width = positiveNumber(next.width);
  const height = positiveNumber(next.height);
  if (width) next.width = Math.round(width);
  if (height) next.height = Math.round(height);
  // Si no se dio `color` directamente, busca alias habituales antes de limpiarlos del objeto estricto.
  if (next.color === undefined) {
    const alias = blankColorAliases.map((key) => next[key]).find((value) => typeof value === "string");
    if (typeof alias === "string") next.color = alias;
  }
  for (const key of blankColorAliases) delete next[key];
  if (typeof next.color === "string") {
    const trimmed = next.color.trim().toLowerCase();
    if (trimmed) next.color = trimmed;
    else delete next.color;
  }
}
