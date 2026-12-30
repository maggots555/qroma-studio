import { z, ZodError } from "zod";
import { pptxAutoAdvanceLimits, pptxTransitions } from "./deckSourcePlan";
import { mergeSeriesSlideMotion, recipeDocumentMotionSchema } from "./documentMotion";
import { foldDocumentMotion } from "./recipeMotionFields";
import { buildSeriesSlug, type DocumentSeries } from "./documentSeries";
import type { PaletteCheckAgreement } from "./paletteAgreement";
import { formatAggregatedSeriesErrors, formatSeriesSlideError } from "./recipeErrorContext";
export { formatAggregatedSeriesErrors } from "./recipeErrorContext";
import { normalizeRecipe } from "./recipeShape";
import { builtInSeriesTokens, mergeSeriesTokens, resolveSeriesTokens, seriesThemes } from "./seriesTokens";
import { speakerNotesLimit } from "./speakerNotes";

const MAX_SERIES_SLIDES = 12;

const tokenValueSchema = z.union([z.string(), z.number(), z.boolean()]);
const tokenMapSchema = z.record(z.string().min(1).max(64), tokenValueSchema);

const slideSchema = z.strictObject({
  name: z.string().trim().min(1).max(160).optional(),
  /** Base opcional propia de esta lámina (p. ej. `{ type: "qroma", path }` para remasterizar un carrusel). */
  base: z.record(z.string(), z.unknown()).optional(),
  theme: z.enum(seriesThemes).optional(),
  tokens: tokenMapSchema.optional(),
  changes: z.array(z.unknown()).default([]),
  palette: z.record(z.string(), z.unknown()).nullable().optional(),
  /** Colores hex adicionales (1 a 4) permitidos en esta lámina sin duplicar la paleta completa de la serie. */
  paletteExtend: z.array(z.string().trim().min(1).max(64)).min(1).max(4).optional(),
  /** Notas del orador de esta lámina (hasta 4000 caracteres); se guardan en su `.qroma` y se exportan al `.pptx`. */
  notes: z.string().max(speakerNotesLimit).nullable().optional(),
  /** Transición OOXML opcional propia de esta lámina al exportar a PowerPoint `.pptx`. */
  transition: z.enum(pptxTransitions).optional(),
  /** Segundos opcionales para avanzar automáticamente a la siguiente diapositiva en `.pptx`. */
  autoAdvanceSeconds: z.number().min(pptxAutoAdvanceLimits.min).max(pptxAutoAdvanceLimits.max).optional(),
  /** Ritmo global de animación opcional para esta lámina (se mezcla parcialmente sobre el de la serie; admite alias/tokens y `null` para restablecer). */
  motion: z.record(z.string(), z.unknown()).nullable().optional(),
});

const seriesSchema = z.strictObject({
  name: z.string().trim().min(1).max(160).optional(),
  /** Base compartida opcional: puede omitirse si cada lámina define su propio `slides[i].base`. */
  base: z.record(z.string(), z.unknown()).optional(),
  size: z.strictObject({ width: z.number(), height: z.number() }).optional(),
  palette: z.record(z.string(), z.unknown()).nullable().optional(),
  /** Paletas opcionales por tema (`dark`/`light`); se heredan cuando la lámina no fija `palette` propia. */
  themePalettes: z.strictObject({
    dark: z.record(z.string(), z.unknown()).nullable().optional(),
    light: z.record(z.string(), z.unknown()).nullable().optional(),
  }).optional(),
  tokens: tokenMapSchema.optional(),
  shared: z.array(z.unknown()).default([]),
  /** Capas continuas ubicadas en el lienzo panorámico completo (`0 .. ancho * láminas`). */
  panoramic: z.array(z.unknown()).default([]),
  /** Si es true, la hoja de contacto de `qroma_medir` une las láminas borde con borde sin márgenes. */
  stripPreview: z.boolean().optional(),
  /** Transición OOXML por defecto para todas las láminas al exportar a `.pptx` (si la lámina no fija una propia). */
  transition: z.enum(pptxTransitions).optional(),
  /** Tiempo de avance automático por defecto (segundos) para `.pptx` (si la lámina no fija uno propio). */
  autoAdvanceSeconds: z.number().min(pptxAutoAdvanceLimits.min).max(pptxAutoAdvanceLimits.max).optional(),
  /** Ritmo global de animación por defecto heredado por todas las láminas (admite alias/tokens y `null` para restablecer). */
  motion: z.record(z.string(), z.unknown()).nullable().optional(),
  slides: z.array(slideSchema).min(2).max(MAX_SERIES_SLIDES),
});

/**
 * Calcula el ancho de una lámina dentro de la serie (`size.width` o `base.width`) para proyectar
 * capas panorámicas continuas (`panoramic`) desde la tira completa al marco individual de cada lámina.
 */
function resolveSeriesSlideWidth(base: Record<string, unknown> | undefined, size?: { width: number; height: number }): number | null {
  if (size && Number.isFinite(size.width) && size.width > 0) return size.width;
  const raw = base?.width;
  return typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : null;
}

/** Extrae el nombre base sin extensión de una ruta `.qroma` para generar slugs fieles al archivo original. */
function qromaBaseFileName(base: Record<string, unknown>): string | undefined {
  if (base.type !== "qroma" || typeof base.path !== "string") return undefined;
  const trimmed = base.path.trim().replace(/\\/g, "/");
  const file = trimmed.slice(trimmed.lastIndexOf("/") + 1);
  const stem = file.replace(/\.qroma$/i, "").trim();
  return stem || undefined;
}

/**
 * Proyecta las capas `panoramic` sobre la lámina `slideIndex` desplazando `x` en `-slideIndex * slideWidth`.
 * Solo incluye una capa en la lámina cuando su caja horizontal (con holgura si tiene rotación) cruza ese tramo.
 */
export function projectPanoramicChanges(
  panoramic: readonly unknown[],
  slideIndex: number,
  slideWidth: number,
): unknown[] {
  if (!panoramic.length) return [];
  const winStart = slideIndex * slideWidth;
  const winEnd = winStart + slideWidth;
  const out: unknown[] = [];

  for (const rawChange of panoramic) {
    if (!rawChange || typeof rawChange !== "object" || Array.isArray(rawChange)) continue;
    const change = structuredClone(rawChange) as Record<string, unknown>;
    const set = change.set && typeof change.set === "object" && !Array.isArray(change.set)
      ? change.set as Record<string, unknown>
      : null;
    if (change.op !== "add" || !set || typeof set.x !== "number" || !Number.isFinite(set.x)) {
      out.push(change);
      continue;
    }
    const width = typeof set.width === "number" && Number.isFinite(set.width) ? Math.max(0, set.width) : 0;
    const height = typeof set.height === "number" && Number.isFinite(set.height) ? Math.max(0, set.height) : 0;
    const hasRotation = typeof set.rotation === "number" && Math.abs(set.rotation) > 0.01;
    // Con rotación reserva un margen igual a la diagonal máxima para no recortar capas que cruzan el borde inclinadas.
    const margin = hasRotation ? Math.hypot(width, height) : 0;
    const left = set.x - margin;
    const right = set.x + width + margin;
    if (right <= winStart || left >= winEnd) continue;
    set.x = Number((set.x - winStart).toFixed(4));
    out.push(change);
  }
  return out;
}

/** Indica si una receta de serie solicita la vista previa en tira panorámica sin márgenes (`stripPreview: true`). */
export function seriesWantsStripPreview(input: unknown): boolean {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  return (input as Record<string, unknown>).stripPreview === true;
}

/**
 * Devuelve el conjunto de nombres de capas creadas desde `shared` en una receta de serie.
 * Permite agrupar avisos repetidos de paleta (`PALETTE_COLOR` / `PALETTE_FONT`) que pertenecen a
 * encabezados o pies comunes sin afectar los avisos propios de cada lámina.
 */
export function seriesSharedLayerNames(input: unknown): Set<string> {
  const names = new Set<string>();
  const parsed = seriesSchema.safeParse(input);
  if (!parsed.success) return names;
  for (const rawChange of parsed.data.shared) {
    if (!rawChange || typeof rawChange !== "object" || Array.isArray(rawChange)) continue;
    const change = rawChange as Record<string, unknown>;
    if (change.op === "add" && typeof change.name === "string" && change.name.trim()) {
      names.add(change.name);
    }
  }
  return names;
}

/** Receta individual ya lista para pasar al mismo motor `composeDocument` / `measureComposition`. */
export type ExpandedSlideRecipe = {
  index: number;
  name: string;
  slug: string;
  sharedCount: number;
  series: DocumentSeries;
  recipe: Record<string, unknown>;
  /** Metadatos de herencia al remasterizar una lámina desde `.qroma` sin sobrescribir campos omitidos. */
  seriesMerge?: {
    preserveSlideName?: boolean;
    explicitSeriesName?: boolean;
    explicitTransition?: boolean;
    explicitAutoAdvance?: boolean;
  };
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
 * Calcula un hash FNV-1a corto (8 caracteres hex) para dar un `series.id` determinista
 * a la misma serie incluso al re-exportar láminas puntuales con `laminas: [n]`.
 */
function shortSeriesHash(seed: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/**
 * Valida con esquema estricto y expande una receta de serie (`base`, `palette`, `shared`, `slides`)
 * en recetas individuales compatibles con el motor único de Qroma, sin repetir capas comunes.
 * Recorre todas las láminas antes de fallar para reportar juntos los errores de esquema o tokens.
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

  const slideWidth = resolveSeriesSlideWidth(parsed.base ?? parsed.slides[0]?.base, parsed.size);
  if (parsed.panoramic.length > 0 && slideWidth === null) {
    throw Error("Serie inválida: las capas panoramic requieren base.width o size.width numérico.");
  }
  // Identidad estable de la serie para que todas las láminas exportadas queden vinculadas en sus archivos .qroma.
  const seriesName = parsed.name ?? "Serie";
  const seriesSlug = buildSeriesSlug(seriesName);
  const seriesSeed = parsed.slides.map((slide, idx) => slide.name ?? `Lámina ${idx + 1}`).join("|");
  const seriesId = `${seriesSlug.slice(0, 48)}-${shortSeriesHash(`${seriesName}|${seriesSeed}`)}`;

  const expanded: ExpandedSlideRecipe[] = [];
  const errors: string[] = [];
  parsed.slides.forEach((slide, index) => {
    const rawSlideBase = slide.base ?? parsed.base;
    const fallbackStem = rawSlideBase ? qromaBaseFileName(rawSlideBase) : undefined;
    const name = slide.name ?? fallbackStem ?? `Lámina ${String(index + 1).padStart(2, "0")}`;
    if (!rawSlideBase) {
      errors.push(formatSeriesSlideError(index + 1, name, Error("Falta base en la serie o en esta lámina."), parsed.shared.length));
      return;
    }
    const panoramicForSlide = slideWidth !== null
      ? projectPanoramicChanges(parsed.panoramic, index, slideWidth)
      : [];
    // Combina numeración automática ($num, $numPad, $total, $progreso), tema, tokens de serie y tokens de lámina.
    const hasUserTokens = Boolean(slide.theme || (parsed.tokens && Object.keys(parsed.tokens).length) || (slide.tokens && Object.keys(slide.tokens).length));
    const tokens = mergeSeriesTokens(
      parsed.tokens,
      slide.theme,
      slide.tokens,
      builtInSeriesTokens(index, parsed.slides.length),
    );
    // Concatena shared, las capas panorámicas proyectadas a esta lámina y finalmente los cambios propios.
    const rawCombined: Record<string, unknown> = {
      name,
      base: structuredClone(rawSlideBase),
      changes: [
        ...structuredClone(parsed.shared),
        ...panoramicForSlide,
        ...structuredClone(slide.changes),
      ],
    };
    if (parsed.size !== undefined) rawCombined.size = structuredClone(parsed.size);
    // Prioridad de paleta: la de la lámina > la del tema (`themePalettes`) > la general de la serie.
    const themePalette = slide.theme && parsed.themePalettes ? parsed.themePalettes[slide.theme] : undefined;
    const palette = slide.palette !== undefined ? slide.palette : (themePalette !== undefined ? themePalette : parsed.palette);
    if (palette !== undefined) rawCombined.palette = structuredClone(palette);
    if (slide.notes !== undefined) rawCombined.notes = slide.notes;
    // Mezcla parcialmente el ritmo de la serie con el de la lámina tras resolver tokens y normalizar alias por separado.
    let combined: Record<string, unknown>;
    try {
      combined = resolveSeriesTokens(rawCombined, tokens, name, hasUserTokens);
      const resolvedSeriesMotion = parsed.motion !== undefined
        ? resolveSeriesTokens(structuredClone(parsed.motion), tokens, name, hasUserTokens)
        : undefined;
      const resolvedSlideMotion = slide.motion !== undefined
        ? resolveSeriesTokens(structuredClone(slide.motion), tokens, name, hasUserTokens)
        : undefined;
      const normalizeMotionPart = (part: unknown): Record<string, unknown> | null | undefined => {
        if (part === undefined || part === null) return part;
        if (typeof part !== "object" || Array.isArray(part)) return part as Record<string, unknown>;
        const holder: Record<string, unknown> = { motion: part };
        foldDocumentMotion(holder);
        return holder.motion as Record<string, unknown>;
      };
      const mergedMotion = mergeSeriesSlideMotion(
        normalizeMotionPart(resolvedSeriesMotion),
        normalizeMotionPart(resolvedSlideMotion),
      );
      if (mergedMotion !== undefined) combined.motion = mergedMotion;
      // Valida temprano los colores de paletteExtend (ya resueltos los "$tokens") para fallar con mensaje claro.
      if (slide.paletteExtend?.length) {
        const resolvedExtend = resolveSeriesTokens(slide.paletteExtend, tokens, name, hasUserTokens);
        const hexPattern = /^#[0-9a-f]{6}$/i;
        if (!Array.isArray(resolvedExtend) || resolvedExtend.some((entry) => typeof entry !== "string" || !hexPattern.test(entry.trim()))) {
          throw Error("paletteExtend solo acepta colores hexadecimales #rrggbb (o tokens que resuelvan a ellos).");
        }
      }
    } catch (error) {
      errors.push(formatSeriesSlideError(index + 1, name, error, parsed.shared.length));
      return;
    }
    let normalized: Record<string, unknown>;
    try {
      normalized = normalizeRecipe(combined) as Record<string, unknown>;
      // Valida temprano el ritmo global ya normalizado y con tokens resueltos para reportar fallos por lámina.
      if (normalized.motion !== undefined) {
        recipeDocumentMotionSchema.nullable().parse(normalized.motion);
      }
    } catch (error) {
      errors.push(formatSeriesSlideError(index + 1, name, error, parsed.shared.length));
      return;
    }
    const slideTransition = slide.transition ?? parsed.transition;
    const slideAutoAdvance = slide.autoAdvanceSeconds ?? parsed.autoAdvanceSeconds;
    const isFromQroma = (normalized.base as Record<string, unknown> | undefined)?.type === "qroma";
    expanded.push({
      index,
      name,
      slug: slideFileSlug(name, index),
      sharedCount: parsed.shared.length,
      series: {
        id: seriesId,
        name: seriesName,
        order: index + 1,
        ...(slideTransition !== undefined ? { transition: slideTransition } : {}),
        ...(slideAutoAdvance !== undefined ? { autoAdvanceSeconds: slideAutoAdvance } : {}),
      },
      recipe: normalized,
      ...(isFromQroma ? {
        seriesMerge: {
          preserveSlideName: slide.name === undefined,
          explicitSeriesName: parsed.name !== undefined,
          explicitTransition: slideTransition !== undefined,
          explicitAutoAdvance: slideAutoAdvance !== undefined,
        },
      } : {}),
    });
  });
  // Acumula fallos de todas las láminas para que la persona o la IA corrijan todo en una sola pasada.
  if (errors.length) {
    throw Error(formatAggregatedSeriesErrors(errors));
  }
  return expanded;
}

/** Extrae listas válidas de colores hex y fuentes desde una paleta cruda de receta o serie. */
function readRawPalette(raw: unknown): PaletteCheckAgreement | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (!Array.isArray(record.colors) || !Array.isArray(record.fonts)) return null;
  const colors = record.colors.filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0);
  const fonts = record.fonts.filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0);
  if (!colors.length || !fonts.length) return null;
  return { colors, fonts };
}

/**
 * Calcula, para cada índice de lámina (`0..n-1`), la unión de paletas permitida en cada capa
 * `panoramic` que cruza dos o más láminas distintas.
 *
 * Reutiliza `projectPanoramicChanges` como fuente única del cruce geométrico:
 * - Si la capa aparece en una sola lámina, no crea override (sigue su propia paleta).
 * - Si cruza 2+ láminas y todas tienen paleta, une sus colores y fuentes (un color ajeno a
 *   ambas láminas sigue disparando `PALETTE_COLOR`).
 * - Si alguna lámina cruzada no define paleta (`null`), el override es `null` (sin restricción).
 */
export function resolveSeriesPanoramicPalettes(
  input: unknown,
): Map<number, Map<string, PaletteCheckAgreement | null>> {
  const result = new Map<number, Map<string, PaletteCheckAgreement | null>>();
  const parsed = seriesSchema.safeParse(input);
  if (!parsed.success || !parsed.data.panoramic.length) return result;
  const slideWidth = resolveSeriesSlideWidth(parsed.data.base ?? parsed.data.slides[0]?.base, parsed.data.size);
  if (slideWidth === null) return result;

  const slidePalettes = parsed.data.slides.map((slide) => {
    const themePalette = slide.theme && parsed.data.themePalettes ? parsed.data.themePalettes[slide.theme] : undefined;
    const raw = slide.palette !== undefined ? slide.palette : (themePalette !== undefined ? themePalette : parsed.data.palette);
    if (!raw) return null;
    // Resuelve primero los tokens de tema/serie/lámina para que la unión panorámica compare colores hex reales y no literales "$token".
    const tokens = mergeSeriesTokens(parsed.data.tokens, slide.theme, slide.tokens);
    try {
      return readRawPalette(resolveSeriesTokens(raw, tokens, slide.name));
    } catch {
      return null;
    }
  });

  for (const rawChange of parsed.data.panoramic) {
    if (!rawChange || typeof rawChange !== "object" || Array.isArray(rawChange)) continue;
    const name = (rawChange as Record<string, unknown>).name;
    if (typeof name !== "string" || !name.trim()) continue;
    // Detecta todas las láminas que esta capa panorámica realmente cruza usando el mismo recorte de proyección.
    const spanned: number[] = [];
    for (let idx = 0; idx < parsed.data.slides.length; idx += 1) {
      if (projectPanoramicChanges([rawChange], idx, slideWidth).length > 0) spanned.push(idx);
    }
    if (spanned.length < 2) continue;

    let override: PaletteCheckAgreement | null = null;
    if (spanned.every((idx) => slidePalettes[idx] !== null)) {
      const colors: string[] = [];
      const colorSet = new Set<string>();
      const fonts: string[] = [];
      const fontSet = new Set<string>();
      for (const idx of spanned) {
        const pal = slidePalettes[idx]!;
        for (const color of pal.colors) {
          const normalized = color.trim().toLowerCase();
          if (!colorSet.has(normalized)) {
            colorSet.add(normalized);
            colors.push(color);
          }
        }
        for (const font of pal.fonts) {
          if (!fontSet.has(font)) {
            fontSet.add(font);
            fonts.push(font);
          }
        }
      }
      override = { colors, fonts };
    }

    for (const idx of spanned) {
      let byName = result.get(idx);
      if (!byName) {
        byName = new Map();
        result.set(idx, byName);
      }
      byName.set(name, override);
    }
  }
  return result;
}

/**
 * Resuelve, por índice de lámina (`0..n-1`), los colores hex extra declarados en `slides[].paletteExtend`
 * (resolviendo también `"$tokens"`). Permite sumar 1 a 4 tintes de alto contraste en una lámina oscura o
 * de acento sin duplicar la paleta entera ni alterar el límite de 8 colores de `doc.palette`.
 */
export function resolveSeriesSlideExtendedColors(input: unknown): Map<number, string[]> {
  const result = new Map<number, string[]>();
  const parsed = seriesSchema.safeParse(input);
  if (!parsed.success) return result;
  const hexPattern = /^#[0-9a-f]{6}$/i;
  parsed.data.slides.forEach((slide, index) => {
    if (!slide.paletteExtend?.length) return;
    const tokens = mergeSeriesTokens(parsed.data.tokens, slide.theme, slide.tokens);
    let resolved: unknown;
    try {
      resolved = resolveSeriesTokens(slide.paletteExtend, tokens, slide.name);
    } catch {
      return;
    }
    if (!Array.isArray(resolved)) return;
    const colors = resolved
      .filter((entry): entry is string => typeof entry === "string" && hexPattern.test(entry.trim()))
      .map((entry) => entry.trim().toLowerCase());
    if (colors.length) result.set(index, colors);
  });
  return result;
}

/**
 * Filtra un subconjunto de láminas ya expandidas de una serie a partir de sus números humanos (desde 1),
 * conservando su índice y slug originales (por ejemplo la lámina 4 sigue siendo `04-nombre`) y ordenadas.
 * Valida que no haya números repetidos ni fuera del rango real de la serie.
 */
export function selectSeriesSlides(
  expanded: readonly ExpandedSlideRecipe[],
  onlySlides?: readonly number[],
): ExpandedSlideRecipe[] {
  if (onlySlides === undefined) return [...expanded];
  if (!Array.isArray(onlySlides) || onlySlides.length === 0) {
    throw Error(`Indica al menos una lámina entre 1 y ${expanded.length}.`);
  }
  const selected = new Set<number>();
  for (const slideNumber of onlySlides) {
    if (!Number.isInteger(slideNumber) || slideNumber < 1 || slideNumber > expanded.length) {
      throw Error(`Lámina inválida (${String(slideNumber)}). Indica números enteros entre 1 y ${expanded.length}.`);
    }
    if (selected.has(slideNumber)) {
      throw Error(`La lámina ${slideNumber} está repetida en laminas.`);
    }
    selected.add(slideNumber);
  }
  // Conserva el orden natural de la serie para que los archivos y la hoja de contacto salgan siempre ordenados.
  return expanded.filter((item) => selected.has(item.index + 1));
}
