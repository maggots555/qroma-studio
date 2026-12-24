import { compareSeriesMembers } from "./documentSeries";
import type { TemplateDocument } from "./model";

/** Formatos de presentación descargables para una lámina o una serie completa. */
export const deckExportFormats = ["pdf", "pptx"] as const;
export type DeckExportFormat = (typeof deckExportFormats)[number];

/** Metadatos compartidos entre el navegador, el CLI y el MCP para exportar presentaciones. */
export const deckExportFormatMeta: Record<DeckExportFormat, {
  label: string;
  extension: string;
  mime: string;
}> = {
  pdf: { label: "PDF", extension: "pdf", mime: "application/pdf" },
  pptx: {
    label: "PowerPoint",
    extension: "pptx",
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  },
};

/** Arma un nombre de archivo seguro para la presentación descargada. */
export function deckExportFileName(baseName: string, format: DeckExportFormat): string {
  const cleaned = baseName
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 120) || "Presentación";
  return `${cleaned}.${deckExportFormatMeta[format].extension}`;
}

/**
 * Calcula el nombre base del archivo de presentación de una serie.
 * Usa `"Serie"` como respaldo (igual que `seriesComposition.ts`) y añade `-laminas-...`
 * cuando solo se exporta un subconjunto, evitando sobrescribir la presentación completa.
 */
export function seriesDeckBaseName(
  seriesName: string | undefined,
  selectedSlides?: readonly number[],
  totalSlides?: number,
): string {
  const cleaned = (seriesName ?? "")
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 100) || "Serie";
  if (selectedSlides?.length && totalSlides && selectedSlides.length < totalSlides) {
    const suffix = `-laminas-${[...selectedSlides].sort((a, b) => a - b).join("-")}`;
    return `${cleaned}${suffix}`;
  }
  return cleaned;
}

/**
 * Decide qué láminas iniciales debe mostrar el diálogo de exportación de presentación.
 * Si el documento pertenece a una serie con más láminas en la Biblioteca, reúne la serie ordenada;
 * si es suelto, devuelve solo el documento actual.
 */
export function planDeckExportSlides(
  current: TemplateDocument,
  catalog: readonly TemplateDocument[],
): { title: string; isSeries: boolean; slides: TemplateDocument[] } {
  if (!current.series) {
    return { title: current.name, isSeries: false, slides: [current] };
  }
  const byId = new Map<string, TemplateDocument>();
  for (const doc of catalog) {
    if (doc.series?.id === current.series.id) byId.set(doc.id, doc);
  }
  // Garantiza que la versión abierta (posiblemente con cambios recientes sin guardar) sea la que se exporta.
  byId.set(current.id, current);
  const slides = [...byId.values()].sort(compareSeriesMembers);
  return {
    title: current.series.name,
    isSeries: slides.length > 1,
    slides,
  };
}

/**
 * Reordena una lista de IDs moviendo un elemento una posición arriba o abajo.
 * Devuelve la misma lista si el movimiento se sale de los extremos.
 */
export function moveSlideOrder(ids: readonly string[], index: number, delta: -1 | 1): string[] {
  const target = index + delta;
  if (index < 0 || index >= ids.length || target < 0 || target >= ids.length) return [...ids];
  const next = [...ids];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);
  return next;
}
