import { openAgentArchive, type AgentArchive } from "./agentArchive";
import { documentSeriesSchema, type DocumentSeries } from "./documentSeries";
import type { TemplateDocument } from "./model";
import type { ExpandedSlideRecipe } from "./seriesComposition";

/**
 * Resolución en caché de múltiples archivos `.qroma` y herencia limpia de metadatos al remasterizar
 * series completas en una sola llamada (`slides[i].base = { type: "qroma", path }`).
 *
 * Extraído de `agentRender.ts` para conservar ese módulo exactamente en `<= 500` líneas.
 */

/** Opciones opcionales de fusión cuando una lámina hereda identidad/metadatos de su `.qroma` de origen. */
export type SlideSeriesMergeOptions = {
  preserveSlideName?: boolean;
  explicitSeriesName?: boolean;
  explicitTransition?: boolean;
  explicitAutoAdvance?: boolean;
};

/**
 * Combina el `doc.series` original del `.qroma` con el plan de la serie expandida, conservando
 * `id`, `name`, `transition` y `autoAdvanceSeconds` heredados cuando la receta no los sobrescribió.
 * También preserva `doc.name` original si la lámina no especificó `slide.name`.
 */
export function mergeRemasteredSlideMetadata(
  doc: TemplateDocument,
  series: DocumentSeries,
  archiveDoc?: TemplateDocument,
  merge?: SlideSeriesMergeOptions,
): void {
  if (merge?.preserveSlideName && archiveDoc?.name) {
    doc.name = archiveDoc.name;
  }
  const prev = archiveDoc?.series;
  const merged: DocumentSeries = {
    id: !merge?.explicitSeriesName && prev?.id ? prev.id : series.id,
    name: !merge?.explicitSeriesName && prev?.name ? prev.name : series.name,
    order: series.order,
    ...(series.transition !== undefined && (merge?.explicitTransition || !prev?.transition)
      ? { transition: series.transition }
      : prev?.transition !== undefined
        ? { transition: prev.transition }
        : {}),
    ...(series.autoAdvanceSeconds !== undefined && (merge?.explicitAutoAdvance || prev?.autoAdvanceSeconds === undefined)
      ? { autoAdvanceSeconds: series.autoAdvanceSeconds }
      : prev?.autoAdvanceSeconds !== undefined
        ? { autoAdvanceSeconds: prev.autoAdvanceSeconds }
        : {}),
  };
  doc.series = documentSeriesSchema.parse(merged);
}

/** Extrae el `path` de `recipe.base` cuando la lámina parte de un archivo `.qroma`. */
function recipeQromaPath(recipe: Record<string, unknown>): string | undefined {
  const base = recipe.base;
  if (!base || typeof base !== "object" || Array.isArray(base)) return undefined;
  const rec = base as Record<string, unknown>;
  return rec.type === "qroma" && typeof rec.path === "string" && rec.path.trim() ? rec.path : undefined;
}

/**
 * Crea un resolutor con caché por URL para `measureSeries` que abre cada `.qroma` único una sola vez
 * y reserva tanto `initialReservedIds` (p. ej. imágenes locales) como los `assetId` incrustados
 * de cada paquete para evitar colisiones entre láminas distintas de la misma serie.
 */
export function createSeriesArchiveResolver(
  defaultArchiveUrl?: string,
  slideArchiveUrls?: Record<string, string>,
  initialReservedIds?: ReadonlySet<string>,
) {
  const cache = new Map<string, { archive: AgentArchive; originalLayerIds: ReadonlySet<string> }>();
  const reservedIds = new Set<string>(initialReservedIds);

  return async function resolveForSlide(item: ExpandedSlideRecipe): Promise<{
    archive?: AgentArchive;
    originalLayerIds?: ReadonlySet<string>;
  }> {
    const rawPath = recipeQromaPath(item.recipe);
    if (!rawPath) return {};
    const url = slideArchiveUrls?.[rawPath] ?? defaultArchiveUrl;
    if (!url) return {};
    const existing = cache.get(url);
    if (existing) return existing;
    const archive = await openAgentArchive(url, true, reservedIds);
    for (const id of archive.embeddedIds) reservedIds.add(id);
    const entry = {
      archive,
      originalLayerIds: new Set(archive.doc.layers.map(({ id }) => id)),
    };
    cache.set(url, entry);
    return entry;
  };
}
