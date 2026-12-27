import { defaultGradientEnd } from "./designs";
import type { LayerData } from "./model";
import { stackedRowsValidationError } from "./stackedBarRows";
import { parseHexRgb } from "./photoDuotone";

/**
 * Utilidades puras de colores por serie, etiquetas cortas y formato de valores para las gráficas
 * paramétricas (`barChart`, `donutChart` y `sparkline`).
 *
 * Mantiene desacopladas las reglas de parseo, contraste automático y formato numérico para que el
 * lienzo Konva, el inspector, las recetas JSON y el acuerdo de paleta compartan exactamente los mismos datos.
 */

/** Longitud máxima de cada etiqueta en `design.chartLabels` y `chartValueLabels` (holgada para leyendas en español). */
export const chartLabelMaxLength = 36;

/** Cantidad máxima de elementos permitidos en series, colores y etiquetas de gráficas. */
export const chartSeriesMaxItems = 12;

/** Límites permitidos para el paso manual del eje lineal (`design.chartTickStep`). */
export const chartTickStepLimits = { min: 0.01, max: 1_000_000 } as const;

/** Límites permitidos para los decimales fijos mostrados en `barChart` y `sparkline` (`design.chartDecimals`). */
export const chartDecimalsLimits = { min: 0, max: 2 } as const;

/** Longitud máxima para `design.chartPrefix` y `design.chartSuffix` (ej. `"+"`, `"~"`, `" °C"`, `" pts"`). */
export const chartAffixMaxLength = 8;

/** Longitud máxima para la etiqueta de la línea de referencia (`design.chartRefLabel`). */
export const chartRefLabelMaxLength = 32;

/** Longitud máxima del texto central principal dentro del agujero de `donutChart`. */
export const donutCenterTextMaxLength = 24;

/** Longitud máxima del subtítulo central secundario dentro del agujero de `donutChart`. */
export const donutCenterSubtextMaxLength = 32;

/** Color por defecto para la línea horizontal de referencia en `barChart` y `sparkline`. */
export const defaultChartRefColor = "#dc2626";

/** Lista única de campos `design.chart*` usados para validar y limpiar al cambiar de estilo. */
export const chartDesignKeys = [
  "chartValues",
  "chartSeries",
  "chartColors",
  "chartLabels",
  "chartValueLabels",
  "chartShowValues",
  "chartShowGrid",
  "chartShowGridLabels",
  "chartLabelColor",
  "chartFontSize",
  "chartFormat",
  "chartScale",
  "chartMin",
  "chartMax",
  "chartTickStep",
  "chartValueMode",
  "chartPercentSpace",
  "chartDecimals",
  "chartCompact",
  "chartPrefix",
  "chartSuffix",
  "chartRefValue",
  "chartRefLabel",
  "chartRefColor",
  "chartShowArea",
  "chartShowDots",
  "chartSmooth",
  "chartShowPeaks",
  "chartOrientation",
  "chartCenterText",
  "chartCenterSubtext",
  "chartShowLegend",
  "chartLegendColor",
  "chartXValues",
  "stackedRows",
  "chartCallouts",
  "pictogramShape",
  "patternFill",
  "chartHighlightIndex",
] as const;

/** Opciones de formato de valores compartidas por `barChartGeometry` y `sparklineGeometry`. */
export type ChartValueFormatOptions = {
  decimals?: number;
  compact?: boolean;
  prefix?: string;
  suffix?: string;
  percentSpace?: boolean;
};

/** Formatos numéricos disponibles para valores mostrados en `barChart` y `sparkline`. */
export const chartFormats = ["number", "percent", "currency"] as const;
export type ChartFormat = (typeof chartFormats)[number];

/** Modos de etiqueta visible dentro de los segmentos de `stackedBar`. */
export const chartValueModes = ["percent", "value", "both"] as const;
export type ChartValueMode = (typeof chartValueModes)[number];

/** Etiquetas en español para el selector de modo de valor de `stackedBar` en el inspector. */
export const chartValueModeLabels: Record<ChartValueMode, string> = {
  percent: "Porcentaje (65%)",
  value: "Valor real (39.7 h)",
  both: "Valor y % (39.7 h · 65%)",
};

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

/** Indica si la gráfica debe dibujar al menos una etiqueta, valor o texto central dentro de su caja. */
export function hasChartTextAnnotations(
  item: Pick<LayerData, "design">,
): boolean {
  return Boolean(item.design?.chartShowValues)
    || Boolean(item.design?.chartShowGridLabels)
    || Boolean(item.design?.chartShowPeaks)
    || Boolean(item.design?.chartRefLabel?.trim())
    || Boolean(item.design?.chartCenterText?.trim())
    || Boolean(item.design?.chartCenterSubtext?.trim())
    || effectiveChartLabels(item) !== null;
}

/**
 * Valida que los campos exclusivos de un tipo de gráfica (`chartOrientation`, `chartShowPeaks`,
 * `chartCenterText`, `chartCenterSubtext`) solo se guarden en el estilo que los dibuja.
 * Devuelve un `{ field, message }` en español cuando hay incompatibilidad, o `null` si todo está correcto.
 */
export function extendedChartFieldError(
  style: string,
  design: NonNullable<LayerData["design"]>,
): { field: string; message: string } | null {
  const refField = design.chartRefValue !== undefined ? "chartRefValue"
    : design.chartRefLabel !== undefined ? "chartRefLabel"
    : design.chartRefColor !== undefined ? "chartRefColor" : null;
  if (refField && style !== "barChart" && style !== "sparkline" && style !== "groupedBar" && style !== "multiLine") {
    return { field: refField, message: "La línea de referencia horizontal solo se admite en barChart, sparkline, groupedBar y multiLine" };
  }
  if (design.chartOrientation !== undefined && style !== "barChart" && style !== "stackedBar") {
    return { field: "chartOrientation", message: "La orientación solo se admite en barChart y stackedBar" };
  }
  if (design.patternFill !== undefined && style !== "barChart") {
    return { field: "patternFill", message: "patternFill solo se admite en gráficas de barras (barChart)" };
  }
  if (design.chartShowGrid !== undefined && style !== "barChart" && style !== "groupedBar" && style !== "multiLine" && style !== "dumbbellChart") {
    return { field: "chartShowGrid", message: "chartShowGrid solo se admite en barChart, groupedBar, multiLine y dumbbellChart" };
  }
  if (design.chartShowGridLabels !== undefined && style !== "barChart" && style !== "groupedBar" && style !== "multiLine" && style !== "dumbbellChart") {
    return { field: "chartShowGridLabels", message: "chartShowGridLabels solo se admite en barChart, groupedBar, multiLine y dumbbellChart" };
  }
  if (design.chartShowPeaks !== undefined && style !== "sparkline") {
    return { field: "chartShowPeaks", message: "chartShowPeaks solo se admite en gráficas de tendencia (sparkline)" };
  }
  if (design.chartXValues !== undefined && style !== "sparkline" && style !== "multiLine") {
    return { field: "chartXValues", message: "chartXValues solo se admite en sparkline y multiLine" };
  }
  if (design.chartShowLegend !== undefined && style !== "donutChart" && style !== "stackedBar" && style !== "groupedBar" && style !== "multiLine" && style !== "waffleChart" && style !== "dumbbellChart") {
    return { field: "chartShowLegend", message: "chartShowLegend solo se admite en donutChart, stackedBar, groupedBar, multiLine, waffleChart y dumbbellChart" };
  }
  const stackedError = stackedRowsValidationError(style, design.stackedRows);
  if (stackedError) {
    return { field: "stackedRows", message: stackedError };
  }
  if (design.chartLegendColor !== undefined && style !== "donutChart" && style !== "stackedBar" && style !== "pictogramChart" && style !== "groupedBar" && style !== "multiLine" && style !== "waffleChart" && style !== "dumbbellChart") {
    return { field: "chartLegendColor", message: "chartLegendColor solo se admite en gráficas con leyenda exterior (donutChart, stackedBar, pictogramChart, groupedBar, multiLine, waffleChart y dumbbellChart)" };
  }
  if (design.pictogramShape !== undefined && style !== "pictogramChart") {
    return { field: "pictogramShape", message: "pictogramShape solo se admite en gráficas pictóricas (pictogramChart)" };
  }
  if (design.chartCenterText !== undefined && style !== "donutChart" && style !== "progressRing") {
    return { field: "chartCenterText", message: "chartCenterText solo se admite en donutChart y progressRing" };
  }
  if (design.chartCenterSubtext !== undefined && style !== "donutChart" && style !== "progressRing") {
    return { field: "chartCenterSubtext", message: "chartCenterSubtext solo se admite en donutChart y progressRing" };
  }
  if (design.chartValueLabels !== undefined && style !== "barChart" && style !== "sparkline" && style !== "funnelChart") {
    return { field: "chartValueLabels", message: "chartValueLabels solo se admite en barChart, sparkline y funnelChart" };
  }
  if (design.chartScale !== undefined && style !== "barChart" && style !== "sparkline" && style !== "groupedBar" && style !== "multiLine" && style !== "funnelChart") {
    return { field: "chartScale", message: "chartScale solo se admite en barChart, sparkline, groupedBar, multiLine y funnelChart" };
  }
  if (design.chartCallouts !== undefined && style !== "barChart" && style !== "sparkline" && style !== "multiLine") {
    return { field: "chartCallouts", message: "chartCallouts solo se admite en barChart, sparkline y multiLine" };
  }
  if (design.chartMin !== undefined && style !== "sparkline" && style !== "multiLine" && style !== "dumbbellChart") {
    return { field: "chartMin", message: "chartMin solo se admite en sparkline, multiLine y dumbbellChart" };
  }
  if (design.chartMax !== undefined && style !== "barChart") {
    return { field: "chartMax", message: "chartMax solo se admite en gráficas de barras (barChart)" };
  }
  if (design.chartTickStep !== undefined && style !== "barChart" && style !== "groupedBar" && style !== "multiLine" && style !== "dumbbellChart") {
    return { field: "chartTickStep", message: "chartTickStep solo se admite en barChart, groupedBar, multiLine y dumbbellChart" };
  }
  if (design.chartCompact !== undefined && style !== "barChart" && style !== "sparkline" && style !== "funnelChart" && style !== "stackedBar" && style !== "groupedBar" && style !== "multiLine" && style !== "dumbbellChart") {
    return { field: "chartCompact", message: "chartCompact solo se admite en gráficas con valores numéricos (barChart, sparkline, funnelChart, stackedBar, groupedBar, multiLine y dumbbellChart)" };
  }
  if (design.chartValueMode !== undefined && style !== "stackedBar") {
    return { field: "chartValueMode", message: "chartValueMode solo se admite en barras apiladas (stackedBar)" };
  }
  return null;
}

/** Devuelve el color efectivo para etiquetas y valores de ejes en `barChart` y `sparkline`. */
export function chartAxisTextColor(item: Pick<LayerData, "design">): string {
  return item.design?.chartLabelColor ?? defaultChartLabelColor;
}

/**
 * Devuelve el color efectivo de la leyenda exterior en `donutChart`, `stackedBar` y `pictogramChart`.
 * Usa `design.chartLegendColor` si está definido y hereda `chartLabelColor` en caso contrario.
 */
export function chartLegendTextColor(item: Pick<LayerData, "design">): string {
  return item.design?.chartLegendColor ?? chartAxisTextColor(item);
}

/** Devuelve el nombre del primer campo `chart*` presente en `design`, o `null` si no hay ninguno. */
export function firstChartDesignField(design: LayerData["design"]): (typeof chartDesignKeys)[number] | null {
  if (!design) return null;
  for (const key of chartDesignKeys) {
    if (design[key] !== undefined) return key;
  }
  return null;
}

/** Devuelve una copia de `design` sin ningún campo `chart*` (útil al cambiar una gráfica a otra forma). */
export function stripChartDesignFields(design: LayerData["design"]): NonNullable<LayerData["design"]> {
  const next: Record<string, unknown> = { ...(design ?? {}) };
  for (const key of chartDesignKeys) {
    delete next[key];
  }
  return next as NonNullable<LayerData["design"]>;
}

/**
 * Formatea una cantidad usando decimales fijos opcionales (`0..2`) o el modo compacto automático
 * cuando `decimals` es `undefined`.
 */
function formatNumberBody(abs: number, decimals: number | undefined): string {
  if (decimals !== undefined) {
    const safeDecimals = Math.max(chartDecimalsLimits.min, Math.min(chartDecimalsLimits.max, Math.round(decimals)));
    return abs.toFixed(safeDecimals);
  }
  return Number.isInteger(abs) ? String(abs) : Number(abs.toFixed(1)).toString();
}

/**
 * Formatea un número de la serie para mostrarlo sobre una barra o un nodo:
 * enteros exactos hasta 999, sufijo `k` para miles y `M` para millones.
 * Respeta `format` (`number`, `percent`, `currency`), decimales fijos (`decimals`: `0..2`),
 * prefijo (`prefix`) y sufijo (`suffix`) opcionales.
 * Si `value` es negativo y `prefix` es `"+"`, evita producir `"-+"` y muestra solo `"-"`.
 */
export function formatChartValue(
  value: number,
  format: ChartFormat = "number",
  options: ChartValueFormatOptions = {},
): string {
  const decimals = options.decimals;
  const prefix = options.prefix ?? "";
  const suffix = options.suffix ?? "";
  const percentUnit = options.percentSpace ? "\u00a0%" : "%";
  if (!Number.isFinite(value)) {
    const zeroBody = decimals !== undefined ? (0).toFixed(Math.max(0, Math.min(2, Math.round(decimals)))) : "0";
    const core = format === "percent" ? `${zeroBody}${percentUnit}` : format === "currency" ? `$${zeroBody}` : zeroBody;
    return `${prefix === "+" ? "" : prefix}${core}${suffix}`;
  }
  const negative = value < 0;
  const sign = negative ? "-" : "";
  const abs = Math.abs(value);
  let body: string;
  if (options.compact === false) {
    // Desactiva sufijos `k`/`M` y agrega separador de miles fijo para notación consistente (ej. `1,000.0` junto a `620.0`).
    const fixedBody = formatNumberBody(abs, decimals);
    const [intPart, fracPart] = fixedBody.split(".");
    const groupedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    body = fracPart !== undefined ? `${groupedInt}.${fracPart}` : groupedInt;
  } else if (abs >= 1_000_000) {
    const scaled = abs / 1_000_000;
    body = `${formatNumberBody(scaled, decimals)}M`;
  } else if (abs >= 10_000) {
    body = decimals !== undefined ? `${formatNumberBody(abs / 1_000, decimals)}k` : `${Math.round(abs / 1_000)}k`;
  } else if (abs >= 1_000) {
    const scaled = abs / 1_000;
    body = `${formatNumberBody(scaled, decimals)}k`;
  } else {
    body = formatNumberBody(abs, decimals);
  }
  // Cuando el prefijo es "+" y el número es negativo (o 0 exacto), se evita "-+" o "+0" engañoso.
  const effectivePrefix = prefix === "+" ? (value > 0 ? "+" : "") : prefix;
  const signedPrefix = prefix === "+" ? `${sign}${effectivePrefix}` : `${effectivePrefix}${sign}`;
  if (format === "percent") return `${signedPrefix}${body}${percentUnit}${suffix}`;
  if (format === "currency") return `${signedPrefix}$${body}${suffix}`;
  return `${signedPrefix}${body}${suffix}`;
}

/** Extrae las opciones de formato numérico (`decimals`, `prefix`, `suffix`) desde `item.design`. */
export function chartValueFormatOptions(design: LayerData["design"]): ChartValueFormatOptions {
  return {
    ...(design?.chartDecimals !== undefined ? { decimals: design.chartDecimals } : {}),
    ...(design?.chartCompact !== undefined ? { compact: design.chartCompact } : {}),
    ...(design?.chartPrefix ? { prefix: design.chartPrefix } : {}),
    ...(design?.chartSuffix ? { suffix: design.chartSuffix } : {}),
    ...(design?.chartPercentSpace ? { percentSpace: true } : {}),
  };
}

/**
 * Reparte porcentajes usando el método de mayor resto (Hamilton), con precisión configurable
 * (`decimals` de `0` a `2`), de modo que los sectores positivos siempre sumen exactamente
 * `100`, `100.0` o `100.00` sin quedarse cortos ni pasarse.
 * Los valores en 0 conservan 0. En caso de empate exacto se respeta el índice menor para ser determinista.
 */
export function largestRemainderPercents(values: readonly number[], decimals = 0): number[] {
  const safeDecimals = Math.max(chartDecimalsLimits.min, Math.min(chartDecimalsLimits.max, Math.round(decimals)));
  const factor = 10 ** safeDecimals;
  const targetUnits = 100 * factor;
  const safe = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const total = safe.reduce((sum, v) => sum + v, 0);
  if (!(total > 0)) return safe.map(() => 0);

  // Escala los porcentajes a unidades enteras (1, 10 o 100 por punto porcentual) para evitar errores flotantes.
  const exact = safe.map((v) => (v / total) * targetUnits);
  const floors = exact.map((units) => Math.floor(units));
  const remainder = targetUnits - floors.reduce((sum, units) => sum + units, 0);

  // Ordena los índices por su parte fraccionaria descendente para asignar las unidades faltantes.
  const ranked = exact
    .map((units, index) => ({ index, frac: units - floors[index], positive: safe[index] > 0 }))
    .filter((entry) => entry.positive)
    .sort((a, b) => (b.frac !== a.frac ? b.frac - a.frac : a.index - b.index));

  for (let i = 0; i < remainder && i < ranked.length; i += 1) {
    floors[ranked[i].index] += 1;
  }
  return floors.map((units) => (safeDecimals === 0 ? units : units / factor));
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

/**
 * Devuelve el texto visible del valor para una barra o nodo (`index`).
 * Si `customLabels[index]` trae texto no vacío (p. ej. `"2 meses"`), se usa en lugar del número
 * formateado sin alterar la escala numérica real de `chartValues`.
 */
export function resolveChartValueText(
  index: number,
  value: number,
  format: ChartFormat,
  options: ChartValueFormatOptions,
  customLabels?: readonly string[],
): string {
  const override = customLabels?.[index]?.trim();
  return override ? override : formatChartValue(value, format, options);
}
