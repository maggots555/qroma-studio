import {
  buildSeriesSlug,
  compareSeriesMembers,
  inferSeriesName,
  seriesOrderLimits,
  type DocumentSeries,
  type SeriesMemberLike,
} from "./documentSeries";

/** Resultado individual de un archivo que no se pudo leer o guardar en el lote. */
export type BatchImportFailure = {
  fileName: string;
  error: string;
};

/** Entrada ya validada de un lote de archivos `.qroma` lista para mostrarse y guardarse. */
export type BatchCandidateMeta = {
  key: string;
  fileName: string;
  doc: SeriesMemberLike;
};

/** Decisión elegida por la persona al importar un lote de varios archivos `.qroma`. */
export type BatchSeriesMode = "preserve" | "group-missing" | "group-all";

const naturalCollator = new Intl.Collator("es-MX", { numeric: true, sensitivity: "base" });

/**
 * Ordena una lista de archivos por nombre natural en español para que `02-tema.qroma`
 * quede antes que `10-cierre.qroma`.
 */
export function orderBatchFiles<T extends { name: string }>(files: readonly T[]): T[] {
  return [...files].sort((a, b) => naturalCollator.compare(a.name, b.name));
}

/**
 * Decide si la acción `Importar .qroma` debe abrir un borrador único (flujo clásico)
 * o lanzar el diálogo de importación por lotes en la Biblioteca.
 */
export function planImportSelection(fileCount: number): "none" | "single" | "batch" {
  if (fileCount <= 0) return "none";
  return fileCount === 1 ? "single" : "batch";
}

/** Limpia la extensión `.qroma` y numeración inicial/final de un nombre de archivo o documento. */
function cleanBaseTitle(raw: string): string {
  const withoutExt = raw.trim().replace(/\.qroma$/i, "").trim();
  const withoutLeading = withoutExt.replace(/^\d+[\s._-]+/, "").trim();
  return inferSeriesName(withoutLeading || withoutExt);
}

/**
 * Sugiere un nombre de serie para un lote de archivos `.qroma`:
 * 1. Si todos comparten el mismo `series.name`, lo reutiliza.
 * 2. Si no, busca un prefijo común limpio entre sus nombres.
 * 3. Como respaldo, usa el nombre base limpio del primero o `"Serie importada"`.
 */
export function detectBatchSeriesName(entries: readonly { fileName: string; docName: string; series?: DocumentSeries }[]): string {
  if (!entries.length) return "Serie importada";
  const existingNames = new Set(entries.map((entry) => entry.series?.name).filter((name): name is string => Boolean(name)));
  if (existingNames.size === 1) return [...existingNames][0];

  const bases = entries.map((entry) => cleanBaseTitle(entry.docName || entry.fileName));
  let prefix = bases[0];
  for (let i = 1; i < bases.length; i += 1) {
    const current = bases[i];
    let pos = 0;
    const max = Math.min(prefix.length, current.length);
    while (pos < max && prefix[pos].toLowerCase() === current[pos].toLowerCase()) pos += 1;
    prefix = prefix.slice(0, pos).trim();
  }
  // Retira separadores sueltos al final del prefijo común (ej. "Guía -" -> "Guía").
  const trimmedPrefix = prefix.replace(/[\s._:-]+$/, "").trim();
  if (trimmedPrefix.length >= 3) return trimmedPrefix.slice(0, 160);
  return (bases[0] || "Serie importada").slice(0, 160);
}

/**
 * Ordena los elementos validados de un lote: si todos pertenecen a una misma serie
 * usa su `series.order`; en otro caso conserva el orden natural de archivo.
 */
export function sortBatchEntries<T extends { fileName: string; doc: SeriesMemberLike }>(entries: readonly T[]): T[] {
  const seriesIds = new Set(entries.map((entry) => entry.doc.series?.id));
  if (seriesIds.size === 1 && !seriesIds.has(undefined)) {
    return [...entries].sort((a, b) => compareSeriesMembers(a.doc, b.doc));
  }
  return [...entries].sort((a, b) => naturalCollator.compare(a.fileName, b.fileName));
}

/**
 * Indica el modo inicial recomendado al abrir el diálogo de lote:
 * - Si todos ya traen `series`, conserva sus vínculos (`preserve`).
 * - Si ninguno o solo algunos traen `series`, propone agrupar los sueltos (`group-missing`).
 */
export function defaultBatchSeriesMode(entries: readonly { doc: SeriesMemberLike }[]): BatchSeriesMode {
  const allHaveSeries = entries.length > 0 && entries.every((entry) => Boolean(entry.doc.series));
  return allHaveSeries ? "preserve" : "group-missing";
}

/**
 * Calcula los metadatos `series` finales para cada elemento del lote según el modo elegido:
 * - `"preserve"`: respeta exactamente lo que traía cada `.qroma`.
 * - `"group-missing"`: conserva `series` existentes y agrupa solo los documentos sueltos.
 * - `"group-all"`: unifica todo el lote en una nueva serie con orden consecutivo `1..N`.
 */
export function planBatchSeriesAssignment(
  entries: readonly { key: string; doc: SeriesMemberLike }[],
  options: {
    mode: BatchSeriesMode;
    seriesId: string;
    seriesName: string;
  },
): Map<string, DocumentSeries | undefined> {
  const result = new Map<string, DocumentSeries | undefined>();
  const cleanName = options.seriesName.trim().slice(0, 160) || "Serie importada";
  const safeId = buildSeriesSlug(options.seriesId || cleanName).slice(0, 100) || "serie";
  let nextOrder = 1;

  for (const entry of entries) {
    if (options.mode === "preserve") {
      result.set(entry.key, entry.doc.series);
      continue;
    }
    if (options.mode === "group-missing" && entry.doc.series) {
      result.set(entry.key, entry.doc.series);
      continue;
    }
    result.set(entry.key, {
      id: safeId,
      name: cleanName,
      order: Math.min(seriesOrderLimits.max, nextOrder),
    });
    nextOrder += 1;
  }
  return result;
}

/** Resume en una frase clara cuántos archivos se importaron y cuántos fallaron. */
export function formatBatchImportSummary(savedCount: number, failedCount: number): string {
  const savedLabel = savedCount === 1
    ? "Se importó 1 archivo a la Biblioteca."
    : `Se importaron ${savedCount} archivos a la Biblioteca.`;
  if (!failedCount) return savedLabel;
  const failedLabel = failedCount === 1 ? "1 archivo falló." : `${failedCount} archivos fallaron.`;
  return savedCount > 0 ? `${savedLabel} ${failedLabel}` : `No se pudo importar ningún archivo. ${failedLabel}`;
}
