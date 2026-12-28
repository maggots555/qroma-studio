/**
 * Validación temprana en Node puro de los argumentos de `qroma_catalogo` antes de abrir Chromium.
 *
 * Evita levantar Playwright cuando hay una combinación inválida de selectores (`id`, `recurso`,
 * `recursos`, `parte`, `partes`) o de filtros (`categoria`, `buscar`, `limite`, `operaciones`, `grupos`),
 * devolviendo los mismos mensajes claros que `validateCatalogQueryFilters` en milisegundos.
 */

const validPhotoCategories = new Set([
  "tecnologia", "reparacion", "memes", "garabatos", "collage", "estilo-de-vida",
]);

/**
 * Valida los argumentos de `readCatalog` antes de lanzar el dibujante en Chromium.
 * @param {{
 *   id?: string,
 *   resource?: string,
 *   resources?: readonly string[],
 *   part?: string,
 *   parts?: readonly string[],
 *   category?: string,
 *   query?: string,
 *   limit?: number,
 *   operations?: readonly string[],
 *   groups?: readonly string[],
 *   compact?: boolean,
 * }} [args]
 */
export function validateCatalogArgsFast({
  id, resource, resources, part, parts, category, query, limit, operations, groups, compact = false,
} = {}) {
  const hasSpecificTarget = id !== undefined || resource !== undefined || resources !== undefined;
  const requestsPhotos = (!part && !parts) || part === "fotos" || Boolean(parts?.includes("fotos"));
  const requestsShapes = (!part && !parts) || part === "formas" || Boolean(parts?.includes("formas"));
  const requestsSchema = (!part && !parts) || part === "esquema" || Boolean(parts?.includes("esquema"));

  if (id && resource) throw Error("Elige una plantilla con id o un recurso, no las dos.");
  if (part && (id || resource)) throw Error("No combines parte con id o recurso.");
  if (compact && hasSpecificTarget) {
    throw Error("Usa compacto solo al consultar secciones del catálogo, no con id, recurso ni recursos.");
  }
  if (category !== undefined) {
    if (!validPhotoCategories.has(category)) {
      throw Error(`La categoría de fotos no existe. Usa: ${[...validPhotoCategories].join(", ")}.`);
    }
    if (hasSpecificTarget) throw Error("Usa categoria junto con la sección fotos, no con id, recurso ni recursos.");
    if (!requestsPhotos) throw Error("Usa categoria solo cuando consultes la sección fotos.");
  }
  if (query !== undefined) {
    if (typeof query !== "string" || !query.trim()) {
      throw Error("Indica al menos una palabra en buscar para filtrar fotos.");
    }
    if (hasSpecificTarget) throw Error("Usa buscar junto con la sección fotos, no con id, recurso ni recursos.");
    if (!requestsPhotos) throw Error("Usa buscar solo cuando consultes la sección fotos.");
  }
  if (limit !== undefined) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw Error("Usa limite entre 1 y 100 al filtrar fotos.");
    }
    if (hasSpecificTarget) throw Error("Usa limite junto con la sección fotos, no con id, recurso ni recursos.");
    if (!requestsPhotos) throw Error("Usa limite solo cuando consultes la sección fotos.");
  }
  if (operations !== undefined) {
    if (hasSpecificTarget) throw Error("Usa operaciones junto con la sección esquema, no con id, recurso ni recursos.");
    if (!requestsSchema) throw Error("Usa operaciones solo cuando consultes la sección esquema.");
    if (!Array.isArray(operations) || operations.length < 1 || operations.length > 20) {
      throw Error("Indica de 1 a 20 nombres en operaciones.");
    }
    if (operations.some((name) => typeof name !== "string" || !name.trim())) {
      throw Error("Cada elemento de operaciones debe ser el nombre exacto de una operación del esquema.");
    }
  }
  if (groups !== undefined) {
    if (hasSpecificTarget) throw Error("Usa grupos junto con la sección formas, no con id, recurso ni recursos.");
    if (!requestsShapes) throw Error("Usa grupos solo cuando consultes la sección formas.");
    if (!Array.isArray(groups) || groups.length < 1 || groups.length > 12) {
      throw Error("Indica de 1 a 12 nombres en grupos.");
    }
    if (groups.some((name) => typeof name !== "string" || !name.trim())) {
      throw Error("Cada elemento de grupos debe ser el nombre de un grupo de formas (ej. Gráficos, Pinceladas, Infografía).");
    }
  }
}
