/**
 * Planificación pura para unir archivos `.qroma` en una sola presentación PDF o PowerPoint (`.pptx`).
 * No tiene importaciones relativas para poder ejecutarse directamente tanto en Node (`scripts/*.mjs`)
 * como en Vite/Astro y en las pruebas unitarias.
 */

/** Formatos de presentación exportables (espejo de `deckExportFormats` en `exportDeck.ts`). */
export const deckSourceExportFormats = ["pdf", "pptx"] as const;
export type DeckSourceExportFormat = (typeof deckSourceExportFormats)[number];

/** Formatos de imagen incrustada en PowerPoint. */
export type DeckPptxImageFormat = "jpeg" | "png";

/** Transiciones nativas soportadas entre láminas en video/GIF, vista previa y PowerPoint (`.pptx`). */
export const pptxTransitions = [
  "none",
  "fade",
  "push",
  "wipe",
  "slideUp",
  "slideDown",
  "zoom",
  "zoomOut",
  "fadeBlack",
] as const;
export type PptxTransition = (typeof pptxTransitions)[number];

/** Límites de calidad JPEG en porcentaje (espejo de `exportQualityLimits` en `exportFormat.ts`). */
export const deckSourceQualityLimits = { min: 60, max: 100, default: 92 } as const;

/** Tope sano de archivos `.qroma` en una sola exportación de presentación por CLI/MCP. */
export const maxDeckSourceFiles = 100;

/** Modo de ordenamiento al armar una presentación a partir de múltiples archivos `.qroma`. */
export const deckOrderModes = ["auto", "serie", "archivo", "explicito"] as const;
export type DeckOrderMode = (typeof deckOrderModes)[number];

/** Metadatos de serie guardados dentro de cada archivo `.qroma`. */
export type DeckSourceSeries = {
  id: string;
  name: string;
  order: number;
};

/** Entrada mínima de metadatos de un `.qroma` leído para decidir el orden y título de la presentación. */
export type DeckSourceMeta = {
  inputIndex: number;
  fileName: string;
  name: string;
  width: number;
  height: number;
  createdAt?: string;
  series?: DeckSourceSeries & { transition?: PptxTransition; autoAdvanceSeconds?: number };
};

const naturalCollator = new Intl.Collator("es-MX", { numeric: true, sensitivity: "base" });
const nameCollator = new Intl.Collator("es-MX");

/**
 * Compara dos láminas de una serie por `series.order`, luego `createdAt` ascendente y finalmente nombre.
 */
function compareDeckSeriesOrder(a: DeckSourceMeta, b: DeckSourceMeta): number {
  const orderA = a.series?.order ?? Number.MAX_SAFE_INTEGER;
  const orderB = b.series?.order ?? Number.MAX_SAFE_INTEGER;
  if (orderA !== orderB) return orderA - orderB;
  const timeA = a.createdAt ? Date.parse(a.createdAt) : Number.NaN;
  const timeB = b.createdAt ? Date.parse(b.createdAt) : Number.NaN;
  const safeA = Number.isFinite(timeA) ? timeA : 0;
  const safeB = Number.isFinite(timeB) ? timeB : 0;
  if (safeA !== safeB) return safeA - safeB;
  return nameCollator.compare(a.name, b.name);
}

/**
 * Valida y expande el selector `formato` (`pdf`, `pptx` o `ambos`) en la lista de formatos a emitir.
 */
export function parseDeckExportFormats(raw: unknown): DeckSourceExportFormat[] {
  if (raw === "pdf") return ["pdf"];
  if (raw === "pptx") return ["pptx"];
  if (raw === "ambos") return [...deckSourceExportFormats];
  throw Error("Formato de presentación inválido. Usa pdf, pptx o ambos.");
}

/**
 * Normaliza la calidad JPEG (60 a 100) usada dentro de PDF/PPTX, aplicando el valor por defecto si se omite.
 */
export function resolveDeckQuality(raw: unknown): number {
  if (raw === undefined) return deckSourceQualityLimits.default;
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    throw Error(`La calidad debe ser un número entre ${deckSourceQualityLimits.min} y ${deckSourceQualityLimits.max}.`);
  }
  const rounded = Math.round(raw);
  if (rounded < deckSourceQualityLimits.min || rounded > deckSourceQualityLimits.max) {
    throw Error(`La calidad debe estar entre ${deckSourceQualityLimits.min} y ${deckSourceQualityLimits.max}.`);
  }
  return rounded;
}

/** Valida el formato de imagen incrustada dentro de PowerPoint (`jpeg` o `png`). */
export function resolvePptxImageFormat(raw: unknown): DeckPptxImageFormat {
  if (raw === undefined) return "jpeg";
  if (raw === "jpeg" || raw === "png") return raw;
  throw Error("Formato de imagen para PowerPoint inválido. Usa jpeg o png.");
}

/** Límites sanos en segundos para avance automático opcional por diapositiva en PowerPoint (`.pptx`). */
export const pptxAutoAdvanceLimits = { min: 0.5, max: 300 } as const;

/** Valida el tiempo de avance automático en segundos (`0.5..300`) o devuelve `undefined` si se omite. */
export function resolvePptxAutoAdvanceSeconds(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    throw Error(`El avance automático debe ser un número entre ${pptxAutoAdvanceLimits.min} y ${pptxAutoAdvanceLimits.max} segundos.`);
  }
  if (raw < pptxAutoAdvanceLimits.min || raw > pptxAutoAdvanceLimits.max) {
    throw Error(`El avance automático debe estar entre ${pptxAutoAdvanceLimits.min} y ${pptxAutoAdvanceLimits.max} segundos.`);
  }
  return Math.round(raw * 10) / 10;
}

/** Índice insensible a mayúsculas para resolver nombres canónicos de transición sin perder camelCase. */
const pptxTransitionByLowerKey = new Map<string, PptxTransition>(
  pptxTransitions.map((transition) => [transition.toLowerCase(), transition]),
);

/**
 * Valida y normaliza la transición de diapositiva opcional (`none`, `fade`, `push`, `wipe`,
 * `slideUp`, `slideDown`, `zoom`, `zoomOut` o `fadeBlack`), aceptando también entradas en
 * minúsculas desde consola y devolviendo siempre el nombre canónico camelCase.
 */
export function resolvePptxTransition(raw: unknown): PptxTransition {
  if (raw === undefined) return "none";
  if (typeof raw === "string") {
    const matched = pptxTransitionByLowerKey.get(raw.trim().toLowerCase());
    if (matched) return matched;
  }
  throw Error("Transición inválida. Usa none, fade, push, wipe, slideUp, slideDown, zoom, zoomOut o fadeBlack.");
}

/** Comprueba que la cantidad de archivos `.qroma` esté dentro del rango admitido. */
export function validateDeckSourceCount(count: number): void {
  if (!Number.isInteger(count) || count < 1) {
    throw Error("Indica al menos un archivo .qroma para exportar la presentación.");
  }
  if (count > maxDeckSourceFiles) {
    throw Error(`Demasiados archivos .qroma (${count}). El máximo por exportación es ${maxDeckSourceFiles}.`);
  }
}

/**
 * Ordena las láminas leídas de varios `.qroma`:
 * - `"explicito"`: respeta exactamente el orden en que llegaron (`inputIndex`).
 * - `"serie"`: ordena por `series.order` (luego `createdAt`, luego nombre).
 * - `"archivo"`: ordena por nombre natural de archivo (`02-...` antes de `10-...`).
 * - `"auto"`: si todos comparten un mismo `series.id` usa `"serie"`; si `preferExplicit` es true usa `"explicito"`; si no, `"archivo"`.
 */
export function orderDeckSourceEntries<T extends DeckSourceMeta>(
  entries: readonly T[],
  mode: DeckOrderMode = "auto",
  preferExplicit = false,
): { ordered: T[]; orderBy: Exclude<DeckOrderMode, "auto"> } {
  const seriesIds = new Set(entries.map((entry) => entry.series?.id));
  const allSameSeries = entries.length > 0 && seriesIds.size === 1 && !seriesIds.has(undefined);

  const effective: Exclude<DeckOrderMode, "auto"> = mode !== "auto"
    ? mode
    : allSameSeries
      ? "serie"
      : preferExplicit
        ? "explicito"
        : "archivo";

  const copy = [...entries];
  if (effective === "explicito") {
    copy.sort((a, b) => a.inputIndex - b.inputIndex);
  } else if (effective === "serie") {
    copy.sort(compareDeckSeriesOrder);
  } else {
    copy.sort((a, b) => naturalCollator.compare(a.fileName, b.fileName));
  }
  return { ordered: copy, orderBy: effective };
}

/**
 * Elige el título de la presentación: usa el explícito, luego el `series.name` compartido,
 * luego el nombre de carpeta opcional y finalmente `"Presentación"`.
 */
export function resolveDeckOutputTitle(
  explicitTitle: string | undefined,
  entries: readonly DeckSourceMeta[],
  fallbackFolderName?: string,
): string {
  const cleanExplicit = (explicitTitle ?? "").trim();
  if (cleanExplicit) return cleanExplicit.slice(0, 120);
  const seriesNames = new Set(entries.map((entry) => entry.series?.name).filter((name): name is string => Boolean(name)));
  if (seriesNames.size === 1) return [...seriesNames][0].slice(0, 120);
  const cleanFolder = (fallbackFolderName ?? "").trim();
  if (cleanFolder) return cleanFolder.slice(0, 120);
  return "Presentación";
}

/**
 * Decide si una composición parcial de serie (`laminas`) con `actualizar: true` y `formato`
 * debe re-empaquetar el PDF/PPTX completo leyendo todos los `.qroma` de la carpeta destino,
 * en lugar de generar una presentación incompleta con solo las láminas recién renderizadas.
 */
export function shouldRepackDirectoryDeckOnPartialUpdate({
  update,
  deckFormat,
  selectedSlides,
  totalSlideCount,
}: {
  update: boolean;
  deckFormat?: string;
  selectedSlides?: readonly number[];
  totalSlideCount?: number;
}): boolean {
  if (!update || !deckFormat) return false;
  if (!Array.isArray(selectedSlides) || selectedSlides.length === 0) return false;
  // Si se actualizó un subconjunto menor al total de la serie (o el total no viene en la entrada),
  // re-empaquetamos toda la carpeta para mantener el PDF/PPTX sincronizado con las demás láminas.
  return totalSlideCount === undefined || selectedSlides.length < totalSlideCount;
}
