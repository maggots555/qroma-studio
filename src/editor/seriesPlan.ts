import { copyTemplate, uid, type TemplateDocument } from "./model";
import { documentWithMotion, type DocumentMotion } from "./documentMotion";
import { buildSeriesSlug, inferSeriesName, nextSeriesOrder, seriesOrderLimits, type DocumentSeries } from "./documentSeries";

/**
 * Calcula el nombre sugerido para la siguiente lámina de una serie o carrusel.
 * Si el nombre termina en un número (ej. "Salud mental 01" o "Lámina 2"), lo incrementa
 * conservando ceros a la izquierda; si termina en " (N)", incrementa N; si no, agrega " (2)".
 */
export function nextSlideName(name: string): string {
  const trimmed = name.trim() || "Plantilla";
  // Caso 1: sufijo entre paréntesis como "Carrusel (2)" -> "Carrusel (3)".
  const parenMatch = /^(.*?)\s*\((\d+)\)$/.exec(trimmed);
  if (parenMatch) {
    const next = Number(parenMatch[2]) + 1;
    return `${parenMatch[1]} (${next})`.slice(0, 150);
  }
  // Caso 2: número al final como "Lámina 01" o "Guía - 2" -> conserva el relleno de ceros.
  const numberMatch = /^(.*?)(\d+)$/.exec(trimmed);
  if (numberMatch) {
    const digits = numberMatch[2];
    const next = String(Number(digits) + 1).padStart(digits.length, "0");
    return `${numberMatch[1]}${next}`.slice(0, 150);
  }
  return `${trimmed} (2)`.slice(0, 150);
}

/**
 * Decide la serie del documento original (si necesita vincularse) y de la nueva lámina duplicada.
 * - Si el original ya tiene `series`, no lo modifica y la copia hereda la serie con el siguiente `order`.
 * - Si el original ya está guardado (`revision > 0`) y aún no tiene `series`, crea una serie compartida
 *   (`order: 1` para el original y `order: 2` para la copia) para que ambas aparezcan juntas en la Biblioteca.
 * - Si el original es un borrador sin guardar (`revision === 0`) y no tiene `series`, no fuerza vínculo prematuro.
 */
export function planDuplicateSlideSeries(
  doc: TemplateDocument,
  existing: readonly TemplateDocument[] = [],
  newSeriesId?: string,
): { originalSeries?: DocumentSeries; copySeries?: DocumentSeries } {
  if (doc.series) {
    const order = existing.length
      ? Math.max(nextSeriesOrder(doc.series.id, existing), Math.min(seriesOrderLimits.max, doc.series.order + 1))
      : Math.min(seriesOrderLimits.max, doc.series.order + 1);
    return {
      copySeries: {
        id: doc.series.id,
        name: doc.series.name,
        order,
        // Conserva la transición y el avance automático configurados en la lámina origen.
        ...(doc.series.transition ? { transition: doc.series.transition } : {}),
        ...(doc.series.autoAdvanceSeconds !== undefined ? { autoAdvanceSeconds: doc.series.autoAdvanceSeconds } : {}),
      },
    };
  }
  if (doc.revision > 0) {
    const name = inferSeriesName(doc.name);
    const id = newSeriesId ?? `${buildSeriesSlug(name).slice(0, 48)}-${uid().slice(0, 8)}`;
    return {
      originalSeries: { id, name, order: 1 },
      copySeries: { id, name, order: 2 },
    };
  }
  return {};
}

/**
 * Clona el documento actual como una nueva plantilla independiente lista para continuar
 * la siguiente lámina de un carrusel, conservando fondo, tramas, paleta y estructura base.
 * Si recibe `copySeries` o el documento ya pertenece a una serie, la asigna a la copia.
 */
export function duplicateAsNextSlide(
  doc: TemplateDocument,
  existing: readonly TemplateDocument[] = [],
  overrideSeries?: DocumentSeries,
): TemplateDocument {
  const copy = copyTemplate(doc);
  const series = overrideSeries ?? (doc.series ? planDuplicateSlideSeries(doc, existing).copySeries : undefined);
  return {
    ...copy,
    name: nextSlideName(doc.name),
    ...(series ? { series } : {}),
  };
}

/**
 * Planifica qué láminas hermanas de la misma serie deben actualizarse al pulsar
 * «A toda la serie» en la barra de animación, devolviendo copias inmutables con el nuevo `doc.motion`.
 */
export function planApplyMotionToSeries(
  current: TemplateDocument,
  catalog: readonly TemplateDocument[],
  motion: DocumentMotion | null | undefined,
): { seriesName: string; totalSlides: number; targets: TemplateDocument[] } {
  const seriesId = current.series?.id;
  if (!seriesId || current.type !== "template") {
    return { seriesName: "", totalSlides: 1, targets: [] };
  }
  const siblings = catalog.filter(
    (item) => item.type === "template" && item.id !== current.id && item.series?.id === seriesId,
  );
  return {
    seriesName: current.series?.name ?? current.name,
    totalSlides: siblings.length + 1,
    targets: siblings.map((item) => documentWithMotion(item, motion)),
  };
}
