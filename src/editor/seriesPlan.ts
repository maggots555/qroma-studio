import { copyTemplate, type TemplateDocument } from "./model";
import { nextSeriesOrder, seriesOrderLimits } from "./documentSeries";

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
 * Clona el documento actual como una nueva plantilla independiente lista para continuar
 * la siguiente lámina de un carrusel, conservando fondo, tramas, paleta y estructura base.
 * Si el documento ya pertenece a una serie, conserva `series.id` y `series.name` con el siguiente `order`.
 */
export function duplicateAsNextSlide(
  doc: TemplateDocument,
  existing: readonly TemplateDocument[] = [],
): TemplateDocument {
  const copy = copyTemplate(doc);
  const series = doc.series
    ? {
        id: doc.series.id,
        name: doc.series.name,
        order: existing.length
          ? Math.max(nextSeriesOrder(doc.series.id, existing), Math.min(seriesOrderLimits.max, doc.series.order + 1))
          : Math.min(seriesOrderLimits.max, doc.series.order + 1),
      }
    : undefined;
  return {
    ...copy,
    name: nextSlideName(doc.name),
    ...(series ? { series } : {}),
  };
}
