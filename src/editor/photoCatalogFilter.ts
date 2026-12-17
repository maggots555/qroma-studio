import { photoSearchMetadataText } from "./garabatoMetadata";
import { photoSampleGroups } from "./photoCatalog";

/** Categorías consultables al filtrar la sección `fotos` del catálogo (MCP, CLI y chat BYOK). */
export const photoCatalogCategories = [
  "tecnologia",
  "reparacion",
  "memes",
  "garabatos",
  "collage",
  "estilo-de-vida",
] as const;

export type PhotoCatalogCategory = (typeof photoCatalogCategories)[number];

// Relaciona cada grupo visible del selector de fotos con su categoría de consulta compacta.
// Lo usan `agentCatalog`, el MCP, la CLI y las pruebas unitarias para evitar descargar todo el catálogo cuando solo hace falta una familia.
const groupToCategory: Record<string, PhotoCatalogCategory> = {
  "Equipo de cómputo": "tecnologia",
  "Energía": "tecnologia",
  "Accesorios": "tecnologia",
  "Refacciones": "tecnologia",
  "Electrónica y entretenimiento": "tecnologia",
  "Pantallas dañadas": "reparacion",
  "Humedad y corrosión": "reparacion",
  "Polvo y desgaste": "reparacion",
  "Personas y manos": "reparacion",
  "Memes y reacciones": "memes",
  "Garabatos de reacción": "garabatos",
  "Garabato alto": "garabatos",
  "Garabato con moñito": "garabatos",
  "Detalles para collage": "collage",
  "Comercio y eventos": "collage",
  "Gastronomía": "estilo-de-vida",
  "Mascotas": "estilo-de-vida",
  "Salud, deporte y cultura": "estilo-de-vida",
  "Moda, viajes y hogar": "estilo-de-vida",
};

// Índice precalculado `id de foto -> categoría` para consultas rápidas en O(1) sin recorrer los grupos cada vez.
const photoCategoryIndex: ReadonlyMap<string, PhotoCatalogCategory> = (() => {
  const map = new Map<string, PhotoCatalogCategory>();
  for (const group of photoSampleGroups) {
    const category = groupToCategory[group.label];
    if (!category) continue;
    for (const photo of group.photos) {
      map.set(photo.id, category);
    }
  }
  return map;
})();

/** Comprueba si un texto corresponde a una categoría válida del catálogo de fotos. */
export function isPhotoCatalogCategory(value: unknown): value is PhotoCatalogCategory {
  return typeof value === "string" && (photoCatalogCategories as readonly string[]).includes(value);
}

/** Devuelve la categoría de una foto instalada por su `id`, o `undefined` si no pertenece al catálogo base. */
export function photoCategoryOf(id: string): PhotoCatalogCategory | undefined {
  return photoCategoryIndex.get(id);
}

/** Devuelve la categoría asignada a una etiqueta de grupo del selector, útil para verificar cobertura en pruebas. */
export function categoryForPhotoGroup(groupLabel: string): PhotoCatalogCategory | undefined {
  return groupToCategory[groupLabel];
}

/** Cuenta cuántas fotos instaladas tiene cada categoría para anunciarlo en la respuesta de `qroma_catalogo`. */
export function photoCategoryCounts(): Record<PhotoCatalogCategory, number> {
  const counts: Record<PhotoCatalogCategory, number> = {
    tecnologia: 0,
    reparacion: 0,
    memes: 0,
    garabatos: 0,
    collage: 0,
    "estilo-de-vida": 0,
  };
  for (const category of photoCategoryIndex.values()) {
    counts[category] += 1;
  }
  return counts;
}

/**
 * Filtra una lista de imágenes del catálogo conservando únicamente las que pertenecen a la categoría pedida.
 * Se aplica antes de analizar fichas de imagen (`photoCardMap`) para ahorrar tanto tiempo de lectura como tamaño de JSON.
 */
export function filterCatalogImagesByCategory<T extends { id: string }>(
  images: readonly T[],
  category: PhotoCatalogCategory,
): T[] {
  return images.filter((image) => photoCategoryIndex.get(image.id) === category);
}

/**
 * Normaliza un texto para búsqueda insensible a mayúsculas y acentos
 * (por ejemplo `"Moñito · café"` → `"monito cafe"`).
 */
function normalizeCatalogSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Verbos o preposiciones de dirección frecuentes en frases naturales ("mira derecha", "hacia izquierda").
// Solo se descartan cuando acompañan a otro término real para que buscar "mira" siga encontrando "mirada".
const directionFillerTerms = new Set(["mira", "mirando", "hacia", "viendo"]);

/**
 * Extrae los términos normalizados de una consulta de búsqueda.
 * Si la consulta combina un conector de dirección ("mira", "hacia") con otro término (ej. "mira derecha"),
 * descarta el conector para evitar falsos negativos sin afectar búsquedas aisladas como "mira".
 */
function querySearchTerms(query: string): string[] {
  const raw = normalizeCatalogSearch(query).split(" ").filter(Boolean);
  if (raw.length <= 1) return raw;
  const meaningful = raw.filter((term) => !directionFillerTerms.has(term));
  return meaningful.length ? meaningful : raw;
}

/**
 * Extrae las cláusulas de una consulta de búsqueda separadas por coma (`,`) o barra vertical (`|`).
 * Cada cláusula exige coincidencia de todos sus términos (AND interno) y las cláusulas se combinan con OR,
 * lo que permite buscar varios temas o emociones en una sola llamada (ej. `"orgullo, dinero, calma frente"`).
 */
function querySearchClauses(query: string): string[][] {
  return query
    .split(/[,|]+/)
    .map((part) => querySearchTerms(part))
    .filter((terms) => terms.length > 0);
}

/**
 * Comprueba si todos los términos de `terms` coinciden con el inicio de alguna palabra del índice
 * (`id`, `label` y metadatos de emoción/dirección), evitando falsos positivos como `"ira"` dentro de `"estiramiento"`.
 */
function matchesImageTokens(image: { id: string; label: string }, terms: readonly string[]): boolean {
  const tokens = normalizeCatalogSearch(`${image.id} ${image.label} ${photoSearchMetadataText(image.id)}`)
    .split(" ")
    .filter(Boolean);
  return terms.every((term) => tokens.some((token) => token.startsWith(term)));
}

/**
 * Comprueba si una imagen del catálogo coincide con `query`, comparando cada término como inicio de palabra
 * contra `id`, `label` y metadatos de emoción y dirección visual.
 * Acepta múltiples cláusulas separadas por `,` o `|` (OR entre cláusulas, AND dentro de cada una).
 */
export function photoMatchesQuery(image: { id: string; label: string }, query: string): boolean {
  if (!query.trim()) return true;
  const clauses = querySearchClauses(query);
  // Si el texto traía solo signos sin letras ni números (ej. "!!!" o ",,,"), no coincide con nada.
  if (!clauses.length) return false;
  return clauses.some((terms) => matchesImageTokens(image, terms));
}

/**
 * Filtra imágenes del catálogo cuyo `id`, `label` o metadatos de emoción/orientación coincidan con `query`
 * (inicio de palabra, sin distinguir mayúsculas ni acentos). Si `query` incluye varias cláusulas separadas
 * por `,` o `|` (ej. `"orgullo, dinero, calma frente"`), agrupa los resultados en el orden de cada cláusula
 * sin repetir `id`, útil para consultar varios temas de una serie en una sola llamada.
 */
export function filterCatalogImagesByQuery<T extends { id: string; label: string }>(
  images: readonly T[],
  query: string,
): T[] {
  if (!query.trim()) return [...images];
  const clauses = querySearchClauses(query);
  if (!clauses.length) return [];
  if (clauses.length === 1) {
    return images.filter((image) => matchesImageTokens(image, clauses[0]));
  }
  const seen = new Set<string>();
  const ordered: T[] = [];
  for (const terms of clauses) {
    for (const image of images) {
      if (seen.has(image.id) || !matchesImageTokens(image, terms)) continue;
      seen.add(image.id);
      ordered.push(image);
    }
  }
  return ordered;
}
