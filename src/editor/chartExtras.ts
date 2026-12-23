import { defaultGradientEnd } from "./designs";
import type { LayerData } from "./model";
import { parseHexRgb } from "./photoDuotone";

/**
 * Utilidades puras de colores por serie, etiquetas cortas y formato de valores para las gráficas
 * paramétricas (`barChart`, `donutChart` y `sparkline`).
 *
 * Mantiene desacopladas las reglas de parseo, contraste automático y formato numérico para que el
 * lienzo Konva, el inspector, las recetas JSON y el acuerdo de paleta compartan exactamente los mismos datos.
 */

/** Longitud máxima de cada etiqueta corta en `design.chartLabels` para conservar legibilidad en la gráfica. */
export const chartLabelMaxLength = 24;

/** Cantidad máxima de elementos permitidos en series, colores y etiquetas de gráficas. */
export const chartSeriesMaxItems = 12;

/** Formatos numéricos disponibles para valores mostrados en `barChart` y `sparkline`. */
export const chartFormats = ["number", "percent", "currency"] as const;
export type ChartFormat = (typeof chartFormats)[number];

/** Etiquetas en español para el selector de formato numérico en el inspector. */
export const chartFormatLabels: Record<ChartFormat, string> = {
  number: "Número (42)",
  percent: "Porcentaje (42%)",
  currency: "Moneda ($42)",
};

/** Límites en píxeles del anuncio para el tamaño manual de etiquetas y valores (`design.chartFontSize`). */
export const chartFontSizeLimits = { min: 8, max: 64 } as const;

/** Color de texto neutro por defecto para etiquetas y valores fuera de los sectores cuando no se eligió `chartLabelColor`. */
export const defaultChartLabelColor = "#334155";

const hexColorPattern = /^#[0-9a-f]{6}$/i;

/**
 * Devuelve la lista de colores personalizados por dato (`design.chartColors`) si tiene al menos un color válido,
 * o `null` cuando la gráfica usa su esquema automático (`color` / `endColor` / `trackColor`).
 */
export function customChartColors(
  item: Pick<LayerData, "design">,
): readonly string[] | null {
  const list = item.design?.chartColors;
  return list && list.length > 0 ? list : null;
}

/**
 * Resuelve el color sólido de un dato específico (`index`) cuando la gráfica define `chartColors`
 * o destaca el índice con `chartHighlightIndex`.
 *
 * - Si existe `chartColors`, cada elemento toma `chartColors[index % chartColors.length]`
 *   (rotando de forma predecible si hay menos colores que valores).
 * - Si no existe `chartColors` y el dato está destacado, usa `design.endColor ?? defaultGradientEnd`.
 * - En otro caso devuelve `null` para que la gráfica use su relleno base o degradado habitual.
 */
export function resolveChartItemSolidColor(
  item: Pick<LayerData, "design">,
  index: number,
  highlighted: boolean,
): string | null {
  const palette = customChartColors(item);
  if (palette) return palette[index % palette.length];
  if (highlighted) return item.design?.endColor ?? defaultGradientEnd;
  return null;
}

/**
 * Devuelve el arreglo de etiquetas limpias si al menos una contiene texto visible, o `null` si está vacío.
 */
export function effectiveChartLabels(
  item: Pick<LayerData, "design">,
): readonly string[] | null {
  const labels = item.design?.chartLabels;
  if (!labels || !labels.length) return null;
  return labels.some((entry) => entry.trim().length > 0) ? labels : null;
}

/** Indica si la gráfica debe dibujar al menos una etiqueta o un valor numérico dentro de su caja. */
export function hasChartTextAnnotations(
  item: Pick<LayerData, "design">,
): boolean {
  return Boolean(item.design?.chartShowValues) || effectiveChartLabels(item) !== null;
}

/** Devuelve el color efectivo para etiquetas y valores de ejes en `barChart` y `sparkline`. */
export function chartAxisTextColor(item: Pick<LayerData, "design">): string {
  return item.design?.chartLabelColor ?? defaultChartLabelColor;
}

/**
 * Formatea un número de la serie de forma compacta para mostrarlo sobre una barra o un nodo:
 * enteros exactos hasta 999, sufijo `k` para miles y `M` para millones.
 * Según `format` (`number`, `percent` o `currency`) agrega `%` o `$` conservando el signo negativo delante.
 */
export function formatChartValue(value: number, format: ChartFormat = "number"): string {
  if (!Number.isFinite(value)) return format === "percent" ? "0%" : format === "currency" ? "$0" : "0";
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  let body: string;
  if (abs >= 1_000_000) {
    const scaled = abs / 1_000_000;
    body = `${Number.isInteger(scaled) ? scaled : Number(scaled.toFixed(1))}M`;
  } else if (abs >= 10_000) {
    body = `${Math.round(abs / 1_000)}k`;
  } else if (abs >= 1_000) {
    const scaled = abs / 1_000;
    body = `${Number.isInteger(scaled) ? scaled : Number(scaled.toFixed(1))}k`;
  } else {
    body = Number.isInteger(abs) ? String(abs) : Number(abs.toFixed(1)).toString();
  }
  if (format === "percent") return `${sign}${body}%`;
  if (format === "currency") return `${sign}$${body}`;
  return `${sign}${body}`;
}

/**
 * Reparte porcentajes enteros para `donutChart` usando el método de mayor resto (Hamilton),
 * de modo que los sectores positivos siempre sumen exactamente 100 % sin quedarse en 99 % ni pasar a 101 %.
 * Los valores en 0 conservan 0 %. En caso de empate exacto se respeta el índice menor para ser determinista.
 */
export function largestRemainderPercents(values: readonly number[]): number[] {
  const safe = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const total = safe.reduce((sum, v) => sum + v, 0);
  if (!(total > 0)) return safe.map(() => 0);

  const exact = safe.map((v) => (v / total) * 100);
  const floors = exact.map((pct) => Math.floor(pct));
  let remainder = 100 - floors.reduce((sum, pct) => sum + pct, 0);

  // Ordena los índices por su parte fraccionaria descendente para asignar los puntos porcentuales faltantes.
  const ranked = exact
    .map((pct, index) => ({ index, frac: pct - floors[index], positive: safe[index] > 0 }))
    .filter((entry) => entry.positive)
    .sort((a, b) => (b.frac !== a.frac ? b.frac - a.frac : a.index - b.index));

  for (let i = 0; i < remainder && i < ranked.length; i += 1) {
    floors[ranked[i].index] += 1;
  }
  return floors;
}

/** Formatea una fracción `0..1` de `donutChart` como porcentaje entero legible (por ejemplo `"44%"`). */
export function formatDonutPercent(fraction: number): string {
  const pct = Math.max(0, Math.min(100, Math.round(fraction * 100)));
  return `${pct}%`;
}

/**
 * Elige tinta blanca o carbón oscuro según la luminancia relativa WCAG del color de fondo `#rrggbb`.
 * Se usa para que los porcentajes pintados dentro de un sector de `donutChart` siempre sean legibles.
 */
export function contrastInkOnHex(hex: string): string {
  const [r, g, b] = parseHexRgb(hex);
  const toLinear = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return luminance > 0.36 ? "#0f172a" : "#ffffff";
}

/** Recorta una etiqueta si supera el máximo permitido por el contrato v1, conservando el texto útil. */
export function sanitizeChartLabel(raw: string): string {
  const clean = raw.trim().replace(/\s+/g, " ");
  return clean.length > chartLabelMaxLength ? clean.slice(0, chartLabelMaxLength).trimEnd() : clean;
}

/** Convierte una lista de etiquetas en texto separado por comas para el campo del inspector. */
export function formatChartLabelsInput(labels: readonly string[] | undefined): string {
  return labels?.length ? labels.join(", ") : "";
}

/**
 * Parsea una cadena de etiquetas separadas por comas, punto y coma o saltos de línea (ej. `"Ene, Feb, Mar"`).
 * Devuelve `{ labels }` (`[]` si se borró el texto para apagar las etiquetas) o `{ error }` si excede los límites.
 */
export function parseChartLabelsInput(raw: string): { labels: string[] } | { error: string } {
  if (!raw.trim()) return { labels: [] };
  const parts = raw.split(/[,;\n]+/).map((token) => token.trim());
  // Elimina un separador final suelto (p. ej. "Ene, Feb, ") mientras el usuario escribe.
  while (parts.length > 0 && parts[parts.length - 1] === "") parts.pop();
  if (parts.length > chartSeriesMaxItems) {
    return { error: `Usa como máximo ${chartSeriesMaxItems} etiquetas.` };
  }
  const tooLong = parts.find((label) => label.length > chartLabelMaxLength);
  if (tooLong) {
    return { error: `Cada etiqueta puede tener hasta ${chartLabelMaxLength} caracteres.` };
  }
  return { labels: parts };
}

/**
 * Parsea una cadena de colores hex separados por comas o espacios (ej. `"#bc91be, #634161, #74814e"`).
 * Devuelve el arreglo normalizado si todos los elementos son hex válidos, o `null` si alguno no lo es.
 */
export function parseChartColorsString(raw: string): string[] | null {
  const tokens = raw.split(/[\s,;]+/).map((token) => token.trim()).filter(Boolean);
  if (!tokens.length || tokens.length > chartSeriesMaxItems) return null;
  if (!tokens.every((token) => hexColorPattern.test(token))) return null;
  return tokens;
}

/**
 * Genera una lista inicial editable de colores por dato a partir del estado actual de la gráfica,
 * para que al activar «Colores por dato» en el inspector cada barra o sector conserve su aspecto inicial.
 */
export function seedChartColorsForSeries(
  count: number,
  baseColor: string,
  endColor: string,
  existing?: readonly string[],
): string[] {
  const safeCount = Math.max(1, Math.min(chartSeriesMaxItems, count));
  if (existing && existing.length > 0) {
    return Array.from({ length: safeCount }, (_, index) => existing[index % existing.length]);
  }
  // Paleta inicial variada y armónica partiendo del color principal y el color destacado de la gráfica.
  const presets = [baseColor, endColor, "#22c55e", "#f59e0b", "#a855f7", "#ec4899"];
  return Array.from({ length: safeCount }, (_, index) => presets[index % presets.length]);
}
