import { z } from "zod";
import { pptxAutoAdvanceLimits, pptxTransitions } from "./deckSourcePlan";

/** Límites compartidos para identificar y ordenar láminas pertenecientes a una misma serie. */
export const seriesOrderLimits = { min: 1, max: 999 } as const;

/**
 * Metadatos opcionales que vinculan un documento (plantilla o pieza) con una serie o carrusel.
 * Viajan dentro de `template.json` en cada archivo `.qroma` sin cambiar `schemaVersion: 1`.
 */
export const documentSeriesSchema = z.strictObject({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/)
    .describe("Clave opaca compartida por todas las láminas de la misma serie."),
  name: z.string().trim().min(1).max(160)
    .describe("Nombre visible de la serie o presentación."),
  order: z.number().int().min(seriesOrderLimits.min).max(seriesOrderLimits.max)
    .describe("Posición de la lámina dentro de la serie, empezando en 1."),
  transition: z.enum(pptxTransitions).optional()
    .describe("Transición OOXML opcional al entrar a esta diapositiva en PowerPoint."),
  autoAdvanceSeconds: z.number().min(pptxAutoAdvanceLimits.min).max(pptxAutoAdvanceLimits.max).optional()
    .describe("Segundos opcionales para avanzar automáticamente en PowerPoint."),
});

export type DocumentSeries = z.infer<typeof documentSeriesSchema>;

/** Mínimo de campos de documento necesarios para ordenar y agrupar láminas de una serie. */
export type SeriesMemberLike = {
  id: string;
  name: string;
  width: number;
  height: number;
  createdAt?: string;
  series?: DocumentSeries;
};

/** Grupo de documentos que comparten el mismo identificador de serie. */
export type DocumentSeriesGroup<T extends SeriesMemberLike = SeriesMemberLike> = {
  id: string;
  name: string;
  documents: T[];
};

const nameCollator = new Intl.Collator("es-MX");

/**
 * Genera una clave legible y segura para una serie nueva a partir de un nombre o semilla.
 * Cumple el formato aceptado por `documentSeriesSchema.id` (`a-z`, `A-Z`, `0-9`, `_`, `-`).
 */
export function buildSeriesSlug(name: string): string {
  const cleaned = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return cleaned || "serie";
}

/**
 * Deduce un nombre sugerido de serie limpiando numeración final como " 01", " - 2" o " (2)".
 * Se usa al duplicar una lámina suelta o al agrupar manualmente en la Biblioteca.
 */
export function inferSeriesName(docName: string): string {
  const trimmed = docName.trim();
  if (!trimmed) return "Nueva serie";
  // Retira sufijos entre paréntesis como "Carrusel (2)".
  const withoutParen = trimmed.replace(/\s*\(\d+\)$/, "").trim();
  // Retira numeración final como "Guía 01" o "Lámina - 3", pero conserva el texto si todo son dígitos.
  const withoutNumber = withoutParen.replace(/[\s._-]+\d+$/, "").trim();
  return (withoutNumber || withoutParen || trimmed).slice(0, 160);
}

/**
 * Compara dos láminas de una misma serie por su orden explícito; si empatan o falta la fecha,
 * usa la fecha de creación ascendente y finalmente el nombre en español.
 */
export function compareSeriesMembers(a: SeriesMemberLike, b: SeriesMemberLike): number {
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
 * Separa un listado de documentos en grupos de serie (ordenados por `series.order`)
 * y documentos sueltos sin vínculo de serie.
 */
export function groupDocumentsBySeries<T extends SeriesMemberLike>(documents: readonly T[]): {
  seriesGroups: DocumentSeriesGroup<T>[];
  standalone: T[];
} {
  const groups = new Map<string, DocumentSeriesGroup<T>>();
  const standalone: T[] = [];
  for (const doc of documents) {
    if (!doc.series) {
      standalone.push(doc);
      continue;
    }
    const existing = groups.get(doc.series.id);
    if (existing) {
      existing.documents.push(doc);
    } else {
      groups.set(doc.series.id, {
        id: doc.series.id,
        name: doc.series.name,
        documents: [doc],
      });
    }
  }
  const seriesGroups = [...groups.values()].map((group) => {
    const sorted = [...group.documents].sort(compareSeriesMembers);
    // Usa el nombre de la primera lámina ordenada como etiqueta estable del grupo.
    const name = sorted[0]?.series?.name ?? group.name;
    return { ...group, name, documents: sorted };
  });
  return { seriesGroups, standalone };
}

/**
 * Calcula el siguiente número de orden libre dentro de una serie.
 * Si la lista no contiene miembros de esa serie, devuelve 1.
 */
export function nextSeriesOrder(seriesId: string, documents: readonly SeriesMemberLike[]): number {
  let maxOrder = 0;
  for (const doc of documents) {
    if (doc.series?.id === seriesId && doc.series.order > maxOrder) {
      maxOrder = doc.series.order;
    }
  }
  return Math.min(seriesOrderLimits.max, maxOrder + 1);
}
