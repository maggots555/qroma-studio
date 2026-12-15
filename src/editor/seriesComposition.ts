import { z, ZodError } from "zod";
import { normalizeRecipe } from "./recipeShape";

const MAX_SERIES_SLIDES = 12;

const slideSchema = z.strictObject({
  name: z.string().trim().min(1).max(160).optional(),
  changes: z.array(z.unknown()).default([]),
  palette: z.record(z.string(), z.unknown()).nullable().optional(),
});

const seriesSchema = z.strictObject({
  name: z.string().trim().min(1).max(160).optional(),
  base: z.record(z.string(), z.unknown()),
  size: z.strictObject({ width: z.number(), height: z.number() }).optional(),
  palette: z.record(z.string(), z.unknown()).nullable().optional(),
  shared: z.array(z.unknown()).default([]),
  slides: z.array(slideSchema).min(2).max(MAX_SERIES_SLIDES),
});

/** Receta individual ya lista para pasar al mismo motor `composeDocument` / `measureComposition`. */
export type ExpandedSlideRecipe = {
  index: number;
  slug: string;
  recipe: Record<string, unknown>;
};

/**
 * Genera un nombre de archivo seguro y ordenado para una lámina (ej. "01-portada-salud-mental").
 * Elimina acentos, espacios y caracteres especiales para evitar rutas problemáticas en cualquier sistema.
 * Si el nombre ya comienza con el número de esta lámina (ej. "01-portada" o "1. Portada" en el índice 0),
 * retira el prefijo repetido para no producir nombres como "01-01-portada".
 */
export function slideFileSlug(name: string, index: number): string {
  const slideNumber = index + 1;
  const prefix = String(slideNumber).padStart(2, "0");
  const normalized = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  // Solo retira el prefijo numérico inicial cuando coincide con el índice de la lámina actual;
  // así conserva años ("2026-guia") o capítulos con otra numeración ("01-tema" en la lámina 02).
  const leadingMatch = /^0*(\d+)(?:-(.*))?$/.exec(normalized);
  const withoutDuplicatePrefix =
    leadingMatch && Number(leadingMatch[1]) === slideNumber ? (leadingMatch[2] ?? "") : normalized;
  const clean = withoutDuplicatePrefix.slice(0, 48).replace(/-+$/g, "");
  return clean ? `${prefix}-${clean}` : `${prefix}-lamina`;
}

/**
 * Valida con esquema estricto y expande una receta de serie (`base`, `palette`, `shared`, `slides`)
 * en recetas individuales compatibles con el motor único de Qroma, sin repetir capas comunes.
 * Rechaza campos desconocidos y acepta entre 2 y 12 láminas por serie.
 */
export function expandSeriesRecipe(input: unknown): ExpandedSlideRecipe[] {
  let parsed: z.infer<typeof seriesSchema>;
  try {
    parsed = seriesSchema.parse(input);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues.map((issue) => {
        const where = issue.path.length ? `${issue.path.join(".")}: ` : "";
        return `${where}${issue.message}`;
      }).join(" ");
      throw Error(`Serie inválida: ${detail}`);
    }
    throw error;
  }

  return parsed.slides.map((slide, index) => {
    const name = slide.name ?? `Lámina ${String(index + 1).padStart(2, "0")}`;
    // Se construye una receta estándar concatenando los cambios compartidos antes de los propios de la lámina.
    const combined: Record<string, unknown> = {
      name,
      base: structuredClone(parsed.base),
      changes: [...structuredClone(parsed.shared), ...structuredClone(slide.changes)],
    };
    if (parsed.size !== undefined) combined.size = structuredClone(parsed.size);
    // La paleta de la lámina (si viene) prevalece sobre la paleta general de la serie.
    const palette = slide.palette !== undefined ? slide.palette : parsed.palette;
    if (palette !== undefined) combined.palette = structuredClone(palette);
    const normalized = normalizeRecipe(combined) as Record<string, unknown>;
    return {
      index,
      slug: slideFileSlug(name, index),
      recipe: normalized,
    };
  });
}
