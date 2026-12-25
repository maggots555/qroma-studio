/**
 * Tokens de tema reutilizables para recetas en serie (`serie`).
 *
 * Permite declarar `tokens: { ... }` en la raíz de la serie y/o `theme: "dark" | "light"`
 * y `tokens: { ... }` en cada lámina, sustituyendo cualquier cadena `"$nombre"` dentro de
 * `shared`, `panoramic` y `slides[].changes`. Así, un carrusel que alterna láminas oscuras
 * y claras ya no obliga a repetir manualmente los cambios de color en encabezado, líneas,
 * barra de progreso y pie de página.
 */

/** Temas rápidos integrados para láminas de carrusel (valores hex editables con `tokens`). */
export const seriesThemePresets = {
  dark: {
    bg: "#141026",
    surface: "#1e1a36",
    ink: "#faf3e6",
    muted: "#cbd5e1",
    accent: "#f6d96b",
    track: "#3a315a",
    rule: "#faf3e6",
  },
  light: {
    bg: "#faf3e6",
    surface: "#ffffff",
    ink: "#141026",
    muted: "#3a2d28",
    accent: "#6d28d9",
    track: "#e6d8c3",
    rule: "#141026",
  },
} as const;

export const seriesThemes = ["dark", "light"] as const;
export type SeriesTheme = (typeof seriesThemes)[number];

/** Mapa de variables semánticas (`nombre` -> valor hex, texto o número). */
export type SeriesTokenMap = Record<string, string | number | boolean>;

// Reconoce exactamente una referencia "$clave" válida (sin espacios ni interpolaciones parciales como "$100").
const tokenRefPattern = /^\$([a-zA-Z_][a-zA-Z0-9_-]*)$/;
// Reconoce referencias "$clave" incrustadas dentro de texto (p. ej. "$numPad / $total" -> "02 / 12").
const inlineTokenPattern = /\$([a-zA-Z_][a-zA-Z0-9_-]*)\b/g;

/**
 * Construye los tokens automáticos de numeración para una lámina dentro de una serie (`0..total-1`):
 * - `num`: número desde 1 (entero, p. ej. `2`).
 * - `numPad`: número con ceros a la izquierda (p. ej. `"02"` o `"002"` si hay 100+).
 * - `total`: cantidad total de láminas de la serie (entero).
 * - `progreso`: porcentaje acumulado `1..100` listo para `progressBar` (`design.progress`).
 */
export function builtInSeriesTokens(index: number, total: number): SeriesTokenMap {
  const safeTotal = Math.max(1, Math.floor(total));
  const num = Math.max(1, Math.floor(index) + 1);
  const padWidth = Math.max(2, String(safeTotal).length);
  return {
    num,
    numPad: String(num).padStart(padWidth, "0"),
    total: safeTotal,
    progreso: Math.min(100, Math.round((num / safeTotal) * 100)),
  };
}

/**
 * Combina los tokens efectivos para una lámina siguiendo el orden de prioridad:
 * 1. Tokens automáticos de numeración (`num`, `numPad`, `total`, `progreso`), si se pasan.
 * 2. Preset de `slideTheme` (`"dark"` o `"light"`), si existe.
 * 3. Tokens globales de la serie (`seriesTokens`).
 * 4. Tokens propios de la lámina (`slideTokens`).
 */
export function mergeSeriesTokens(
  seriesTokens?: SeriesTokenMap,
  slideTheme?: SeriesTheme,
  slideTokens?: SeriesTokenMap,
  builtInTokens?: SeriesTokenMap,
): SeriesTokenMap {
  return {
    ...(builtInTokens ?? {}),
    ...(slideTheme ? seriesThemePresets[slideTheme] : {}),
    ...(seriesTokens ?? {}),
    ...(slideTokens ?? {}),
  };
}

/**
 * Reemplaza recursivamente referencias `"$token"` en objetos y arreglos de cambios de una serie.
 * - Una coincidencia exacta (`"$progreso"`) conserva su tipo original (número, booleano o texto).
 * - Dentro de frases (`"$numPad / $total"`), interpola solo los tokens que existan en `tokens`.
 * - Con `strictUnknown: false` no lanza error por cadenas literales como `"$precio"` cuando
 *   la serie no declaró `tokens` ni `theme`.
 */
export function resolveSeriesTokens<T>(
  value: T,
  tokens: SeriesTokenMap,
  contextLabel?: string,
  strictUnknown = Object.keys(tokens).length > 0,
): T {
  if (typeof value === "string") {
    const match = tokenRefPattern.exec(value);
    if (match) {
      const key = match[1];
      if (key in tokens) return tokens[key] as T;
      // Si nadie declaró tokens de usuario ni theme, no rompe literales que empiecen por "$" (p. ej. "$precio").
      if (!strictUnknown) return value;
      const where = contextLabel ? ` en «${contextLabel}»` : "";
      const available = Object.keys(tokens).join(", ");
      throw Error(`Token desconocido «$${key}»${where}. Tokens disponibles: ${available}.`);
    }
    if (value.includes("$")) {
      return value.replace(inlineTokenPattern, (full, key: string) =>
        key in tokens ? String(tokens[key]) : full,
      ) as T;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => resolveSeriesTokens(item, tokens, contextLabel, strictUnknown)) as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = resolveSeriesTokens(v, tokens, contextLabel, strictUnknown);
    }
    return out as T;
  }
  return value;
}
