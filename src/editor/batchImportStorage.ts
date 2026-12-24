import {
  orderBatchFiles,
  sortBatchEntries,
  type BatchImportFailure,
} from "./batchImport";
import { transact } from "./database";
import { archiveErrors } from "./documentArchive";
import { documentSeriesSchema, type DocumentSeries } from "./documentSeries";
import { remapLayerAssetRefs } from "./layerAssetRefs";
import { uid, type TemplateDocument } from "./model";
import { assets, readQromaArchive } from "./storage";

/** Archivo `.qroma` ya leído y validado en memoria, listo para confirmarse en la Biblioteca. */
export type StagedBatchItem = {
  key: string;
  fileName: string;
  doc: TemplateDocument;
  embedded: Map<string, Blob>;
};

/**
 * Valida uno por uno los archivos `.qroma` seleccionados sin escribir todavía en IndexedDB.
 * Así la persona puede revisar qué archivos están bien, cuáles fallaron y elegir cómo agruparlos.
 */
export async function inspectBatchQroma(
  files: readonly File[],
  onProgress?: (done: number, total: number) => void,
): Promise<{ valid: StagedBatchItem[]; failed: BatchImportFailure[] }> {
  const ordered = orderBatchFiles(files);
  const valid: StagedBatchItem[] = [];
  const failed: BatchImportFailure[] = [];

  for (let i = 0; i < ordered.length; i += 1) {
    const file = ordered[i];
    try {
      const { doc, embedded } = await readQromaArchive(file);
      valid.push({
        key: uid(),
        fileName: file.name,
        doc,
        embedded,
      });
    } catch (error) {
      failed.push({
        fileName: file.name,
        error: error instanceof Error ? error.message : "No se pudo leer el archivo .qroma.",
      });
    }
    onProgress?.(i + 1, ordered.length);
  }
  return { valid: sortBatchEntries(valid), failed };
}

/**
 * Guarda en IndexedDB los archivos validados de un lote con claves de imagen independientes.
 * Si falla el guardado del documento, retira sus imágenes recién escritas para no dejar datos huérfanos.
 */
export async function commitBatchQroma(
  items: readonly StagedBatchItem[],
  seriesMap: ReadonlyMap<string, DocumentSeries | undefined>,
  onProgress?: (done: number, total: number) => void,
): Promise<{ saved: TemplateDocument[]; failed: BatchImportFailure[] }> {
  const saved: TemplateDocument[] = [];
  const failed: BatchImportFailure[] = [];

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const writtenAssetIds: string[] = [];
    try {
      const mapping = new Map([...item.embedded.keys()].map((id) => [id, uid()]));
      const assignedSeries = seriesMap.get(item.key);
      const nextSeries = assignedSeries ? documentSeriesSchema.parse(assignedSeries) : undefined;
      const candidate: TemplateDocument = {
        ...item.doc,
        id: uid(),
        revision: 1,
        type: item.doc.type === "piece" ? "piece" : "template",
        source: item.doc.type === "piece" ? item.doc.source : null,
        createdAt: item.doc.createdAt ?? new Date().toISOString(),
        layers: item.doc.layers.map((layer) => remapLayerAssetRefs(layer, mapping)),
      };
      if (nextSeries) candidate.series = nextSeries;
      else delete candidate.series;

      // Primero escribe las imágenes con claves nuevas; después confirma el documento.
      for (const [id, blob] of item.embedded) {
        const mappedId = mapping.get(id)!;
        await assets.put(mappedId, blob);
        writtenAssetIds.push(mappedId);
      }

      const stored = await transact<TemplateDocument>(["documents"], "readwrite", (tx, done) => {
        tx.objectStore("documents").add(candidate);
        done(candidate);
      });
      saved.push(stored);
    } catch (error) {
      // Si el documento no se confirmó en IndexedDB, limpia las imágenes que se acababan de subir.
      for (const assetId of writtenAssetIds) {
        await assets.remove?.(assetId).catch(() => {});
      }
      failed.push({
        fileName: item.fileName,
        error: error instanceof Error ? error.message : "No se pudo guardar en la Biblioteca.",
      });
    }
    onProgress?.(i + 1, items.length);
  }
  return { saved, failed };
}

/**
 * Asigna, actualiza o retira los metadatos `series` de un documento ya guardado en la Biblioteca,
 * comprobando su revisión vigente y su estado de archivo en la misma transacción.
 */
export function updateDocumentSeries(
  doc: TemplateDocument,
  series: DocumentSeries | undefined,
): Promise<TemplateDocument> {
  const validated = series ? documentSeriesSchema.parse(series) : undefined;
  return transact<TemplateDocument>(["documents", "templateArchive"], "readwrite", (tx, done, fail) => {
    const docs = tx.objectStore("documents");
    const archive = tx.objectStore("templateArchive");
    const currentReq = docs.get(doc.id);
    const stateReq = archive.get(doc.id);
    stateReq.onsuccess = () => {
      if (stateReq.result) return fail(Error(archiveErrors[`${doc.type}_unavailable`]));
      const current = currentReq.result as TemplateDocument | undefined;
      if (!current || current.revision !== doc.revision) return fail();
      const next: TemplateDocument = { ...current, revision: current.revision + 1 };
      if (validated) next.series = validated;
      else delete next.series;
      docs.put(next);
      done(next);
    };
  });
}
