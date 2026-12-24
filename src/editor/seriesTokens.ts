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

/**
 * Combina los tokens efectivos para una lámina siguiendo el orden de prioridad:
 * 1. Preset de `slideTheme` (`"dark"` o `"light"`), si existe.
 * 2. Tokens globales de la serie (`seriesTokens`).
 * 3. Tokens propios de la lámina (`slideTokens`).
 */
export function mergeSeriesTokens(
  seriesTokens?: SeriesTokenMap,
  slideTheme?: SeriesTheme,
  slideTokens?: SeriesTokenMap,
): SeriesTokenMap {
  return {
    ...(slideTheme ? seriesThemePresets[slideTheme] : {}),
    ...(seriesTokens ?? {}),
    ...(slideTokens ?? {}),
  };
}

/**
 * Reemplaza recursivamente referencias `"$token"` en objetos y arreglos de cambios de una serie.
 * Lanza un error claro en español si se referencia un token que no existe en la lámina.
 */
export function resolveSeriesTokens<T>(
  value: T,
  tokens: SeriesTokenMap,
  contextLabel?: string,
): T {
  const hasTokens = Object.keys(tokens).length > 0;
  if (typeof value === "string") {
    const match = tokenRefPattern.exec(value);
    if (!match) return value;
    const key = match[1];
    if (key in tokens) return tokens[key] as T;
    // Si nadie declaró tokens ni theme, no rompe cadenas literales que empiecen por "$" (p. ej. "$precio").
    if (!hasTokens) return value;
    const where = contextLabel ? ` en «${contextLabel}»` : "";
    const available = Object.keys(tokens).join(", ");
    throw Error(`Token desconocido «$${key}»${where}. Tokens disponibles: ${available}.`);
  }
  if (Array.isArray(value)) {
    return value.map((item) => resolveSeriesTokens(item, tokens, contextLabel)) as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = resolveSeriesTokens(v, tokens, contextLabel);
    }
    return out as T;
  }
  return value;
}
