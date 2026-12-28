import { isPhotoCatalogCategory, photoCatalogCategories, type PhotoCatalogCategory } from "./photoCatalogFilter";

/**
 * Validadores y filtros puros para las consultas a `qroma_catalogo` (`categoria`, `buscar`, `limite` y `operaciones`).
 *
 * Centraliza las reglas compartidas entre `agentRender.ts`, MCP (`qroma-mcp.mjs`), CLI (`qroma-arte.mjs`)
 * y el agente local BYOK (`aiAgent.ts`) para reducir el peso de las respuestas sin duplicar validaciones.
 */

export const catalogPhotoLimitRange = { min: 1, max: 100 } as const;
export const catalogOperationFilterRange = { min: 1, max: 20 } as const;
export const catalogShapeGroupFilterRange = { min: 1, max: 12 } as const;
// A partir de este umbral, un listado general compacto de `fotos` sin `buscar` omite `tags` para mantener el JSON ligero.
export const compactPhotoTagsThreshold = 20;

export type CatalogQueryInput = {
  id?: string;
  resource?: string;
  resources?: readonly string[];
  part?: string;
  parts?: readonly string[];
  category?: PhotoCatalogCategory;
  query?: string;
  limit?: number;
  operations?: readonly string[];
  groups?: readonly string[];
  compact?: boolean;
};

/** Resultado de validar y normalizar los filtros opcionales de una consulta al catálogo. */
export type NormalizedCatalogFilters = {
  query?: string;
  limit?: number;
  operations?: string[];
  groups?: string[];
};

/**
 * Valida las combinaciones permitidas de `compacto`, `categoria`, `buscar`, `limite`, `operaciones` y `grupos`
 * respecto a los selectores principales (`id`, `recurso`, `recursos`, `parte`, `partes`), y devuelve
 * los valores normalizados listos para filtrar `fotos`, `formas` y `esquema`.
 */
export function validateCatalogQueryFilters(input: CatalogQueryInput): NormalizedCatalogFilters {
  const { id, resource, resources, part, parts, category, query, limit, operations, groups, compact } = input;
  const hasSpecificTarget = id !== undefined || resource !== undefined || resources !== undefined;
  const requestsPhotos = (!part && !parts) || part === "fotos" || Boolean(parts?.includes("fotos"));
  const requestsShapes = (!part && !parts) || part === "formas" || Boolean(parts?.includes("formas"));
  const requestsSchema = (!part && !parts) || part === "esquema" || Boolean(parts?.includes("esquema"));

  if (compact && hasSpecificTarget) {
    throw Error("Usa compacto solo al consultar secciones del catálogo, no con id, recurso ni recursos.");
  }
  if (category !== undefined) {
    if (!isPhotoCatalogCategory(category)) {
      throw Error(`La categoría de fotos no existe. Usa: ${photoCatalogCategories.join(", ")}.`);
    }
    if (hasSpecificTarget) throw Error("Usa categoria junto con la sección fotos, no con id, recurso ni recursos.");
    if (!requestsPhotos) throw Error("Usa categoria solo cuando consultes la sección fotos.");
  }

  let normalizedQuery: string | undefined;
  if (query !== undefined) {
    normalizedQuery = typeof query === "string" ? query.trim() : "";
    if (!normalizedQuery) throw Error("Indica al menos una palabra en buscar para filtrar fotos.");
    if (hasSpecificTarget) throw Error("Usa buscar junto con la sección fotos, no con id, recurso ni recursos.");
    if (!requestsPhotos) throw Error("Usa buscar solo cuando consultes la sección fotos.");
  }

  let normalizedLimit: number | undefined;
  if (limit !== undefined) {
    if (!Number.isInteger(limit) || limit < catalogPhotoLimitRange.min || limit > catalogPhotoLimitRange.max) {
      throw Error(`Usa limite entre ${catalogPhotoLimitRange.min} y ${catalogPhotoLimitRange.max} al filtrar fotos.`);
    }
    if (hasSpecificTarget) throw Error("Usa limite junto con la sección fotos, no con id, recurso ni recursos.");
    if (!requestsPhotos) throw Error("Usa limite solo cuando consultes la sección fotos.");
    normalizedLimit = limit;
  }

  let normalizedOperations: string[] | undefined;
  if (operations !== undefined) {
    if (hasSpecificTarget) throw Error("Usa operaciones junto con la sección esquema, no con id, recurso ni recursos.");
    if (!requestsSchema) throw Error("Usa operaciones solo cuando consultes la sección esquema.");
    if (!Array.isArray(operations) || operations.length < catalogOperationFilterRange.min
      || operations.length > catalogOperationFilterRange.max) {
      throw Error(`Indica de ${catalogOperationFilterRange.min} a ${catalogOperationFilterRange.max} nombres en operaciones.`);
    }
    const cleaned = operations.map((name) => (typeof name === "string" ? name.trim() : ""));
    if (cleaned.some((name) => !name)) {
      throw Error("Cada elemento de operaciones debe ser el nombre exacto de una operación del esquema.");
    }
    normalizedOperations = [...new Set(cleaned)];
  }

  let normalizedGroups: string[] | undefined;
  if (groups !== undefined) {
    if (hasSpecificTarget) throw Error("Usa grupos junto con la sección formas, no con id, recurso ni recursos.");
    if (!requestsShapes) throw Error("Usa grupos solo cuando consultes la sección formas.");
    if (!Array.isArray(groups) || groups.length < catalogShapeGroupFilterRange.min
      || groups.length > catalogShapeGroupFilterRange.max) {
      throw Error(`Indica de ${catalogShapeGroupFilterRange.min} a ${catalogShapeGroupFilterRange.max} nombres en grupos.`);
    }
    const cleaned = groups.map((name) => (typeof name === "string" ? name.trim() : ""));
    if (cleaned.some((name) => !name)) {
      throw Error("Cada elemento de grupos debe ser el nombre de un grupo de formas (ej. Gráficos, Pinceladas, Infografía).");
    }
    normalizedGroups = [...new Set(cleaned)];
  }

  return { query: normalizedQuery, limit: normalizedLimit, operations: normalizedOperations, groups: normalizedGroups };
}

/**
 * Recorta un arreglo de imágenes a `limit` elementos (cuando se solicitó) e informa el total disponible
 * y si hubo recorte (`truncated: true`) para que el cliente sepa que existen más fotos.
 */
export function applyCatalogPhotoLimit<T>(
  images: readonly T[],
  limit?: number,
): { images: T[]; total: number; truncated: boolean } {
  const total = images.length;
  if (limit === undefined || total <= limit) {
    return { images: [...images], total, truncated: false };
  }
  return { images: images.slice(0, limit), total, truncated: true };
}

/**
 * Filtra un esquema compacto devuelto por `compactCatalogSchema` para entregar únicamente las operaciones
 * solicitadas en `operations`. Omite `layerSet` cuando ninguna de las operaciones pedidas es `"add"` ni `"edit"`,
 * reduciendo el peso de `esquema` en más de un 80 % para consultas puntuales.
 */
export function filterCompactSchemaOperations<
  TSchema extends {
    operations: Record<string, unknown>;
    layerSet?: unknown;
  },
>(schema: TSchema, operations: readonly string[]): Omit<TSchema, "layerSet"> & { layerSet?: TSchema["layerSet"] } {
  const available = Object.keys(schema.operations);
  const unknown = operations.filter((name) => !Object.hasOwn(schema.operations, name));
  if (unknown.length) {
    throw Error(`Operación desconocida en esquema: ${unknown.join(", ")}. Usa: ${available.join(", ")}.`);
  }
  const filteredOps: Record<string, unknown> = {};
  for (const name of operations) {
    filteredOps[name] = schema.operations[name];
  }
  const needsLayerSet = operations.includes("add") || operations.includes("edit");
  const { layerSet, ...rest } = schema;
  return {
    ...rest,
    operations: filteredOps,
    ...(needsLayerSet && layerSet !== undefined ? { layerSet } : {}),
  } as Omit<TSchema, "layerSet"> & { layerSet?: TSchema["layerSet"] };
}

/** Resuelve recursivamente referencias internas `#/$defs/<clave>` dentro de un JSON Schema de Zod. */
function resolveSchemaRef(node: unknown, defs: Record<string, unknown>, depth = 0): Record<string, unknown> | null {
  if (!node || typeof node !== "object" || depth > 8) return null;
  const record = node as Record<string, unknown>;
  if (typeof record.$ref === "string" && record.$ref.startsWith("#/$defs/")) {
    const target = defs[record.$ref.slice("#/$defs/".length)];
    return resolveSchemaRef(target, defs, depth + 1);
  }
  return record;
}

/** Recolecta de forma transitiva las claves de `$defs` alcanzables desde `root` para podar definiciones huérfanas. */
function collectReachableDefs(root: unknown, defs: Record<string, unknown>): Record<string, unknown> {
  const visited = new Set<string>();
  const queue: unknown[] = [root];
  while (queue.length) {
    const current = queue.pop();
    if (!current || typeof current !== "object") continue;
    if (Array.isArray(current)) {
      for (const item of current) queue.push(item);
      continue;
    }
    for (const [key, value] of Object.entries(current as Record<string, unknown>)) {
      if (key === "$ref" && typeof value === "string" && value.startsWith("#/$defs/")) {
        const defName = value.slice("#/$defs/".length);
        if (!visited.has(defName) && Object.hasOwn(defs, defName)) {
          visited.add(defName);
          queue.push(defs[defName]);
        }
      } else if (value && typeof value === "object") {
        queue.push(value);
      }
    }
  }
  const pruned: Record<string, unknown> = {};
  for (const name of Object.keys(defs)) {
    if (visited.has(name)) pruned[name] = defs[name];
  }
  return pruned;
}

/**
 * Filtra un JSON Schema completo de `compositionSchema` para conservar únicamente las variantes de `changes`
 * cuyo `op.const` esté incluido en `operations`, resolviendo referencias `#/$defs/...` emitidas por Zod
 * y podando las definiciones `$defs` que queden sin uso. Lanza un error claro si se pide una operación inexistente.
 */
export function filterFullSchemaOperations(fullSchema: unknown, operations: readonly string[]): unknown {
  if (!fullSchema || typeof fullSchema !== "object") return fullSchema;
  const root = fullSchema as Record<string, unknown>;
  const defs = root.$defs && typeof root.$defs === "object" ? root.$defs as Record<string, unknown> : {};
  const props = root.properties && typeof root.properties === "object"
    ? root.properties as Record<string, unknown> : null;
  const changes = props ? resolveSchemaRef(props.changes, defs) : null;
  const rawItems = changes?.items && typeof changes.items === "object"
    ? changes.items as Record<string, unknown> : null;
  const itemsDefKey = typeof rawItems?.$ref === "string" && rawItems.$ref.startsWith("#/$defs/")
    ? rawItems.$ref.slice("#/$defs/".length)
    : null;
  const resolvedItems = rawItems ? resolveSchemaRef(rawItems, defs) : null;
  const key = Array.isArray(resolvedItems?.oneOf) ? "oneOf" : Array.isArray(resolvedItems?.anyOf) ? "anyOf" : null;
  if (!props || !changes || !rawItems || !resolvedItems || !key) return fullSchema;

  const variants = resolvedItems[key] as unknown[];
  const byOp = new Map<string, unknown>();
  for (const rawVariant of variants) {
    const variant = resolveSchemaRef(rawVariant, defs);
    const vProps = variant?.properties && typeof variant.properties === "object"
      ? variant.properties as Record<string, unknown> : null;
    const opNode = vProps ? resolveSchemaRef(vProps.op, defs) : null;
    if (typeof opNode?.const === "string") byOp.set(opNode.const, rawVariant);
  }
  const unknown = operations.filter((name) => !byOp.has(name));
  if (unknown.length) {
    throw Error(`Operación desconocida en esquema: ${unknown.join(", ")}. Usa: ${[...byOp.keys()].join(", ")}.`);
  }
  const selectedVariants = operations.map((name) => byOp.get(name)!);

  if (itemsDefKey) {
    // Actualiza la definición referenciada en `$defs` y elimina las definiciones que ya no usa ninguna operación elegida.
    const updatedDefs: Record<string, unknown> = {
      ...defs,
      [itemsDefKey]: { ...resolvedItems, [key]: selectedVariants },
    };
    const { $defs: _oldDefs, ...rootWithoutDefs } = root;
    return {
      ...rootWithoutDefs,
      $defs: collectReachableDefs(rootWithoutDefs, updatedDefs),
    };
  }

  const nextRoot: Record<string, unknown> = {
    ...root,
    properties: {
      ...props,
      changes: {
        ...changes,
        items: {
          ...resolvedItems,
          [key]: selectedVariants,
        },
      },
    },
  };
  if (Object.keys(defs).length) {
    const { $defs: _oldDefs, ...rootWithoutDefs } = nextRoot;
    return { ...rootWithoutDefs, $defs: collectReachableDefs(rootWithoutDefs, defs) };
  }
  return nextRoot;
}

/** Normaliza un nombre de grupo de formas quitando acentos y mayúsculas para facilitar búsquedas rápidas. */
function foldGroupName(name: string): string {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

type FullCatalogStylesLike = {
  background: readonly { id: string }[];
  photo: readonly { id: string }[];
  badge: readonly { id: string }[];
  logo: readonly { id: string }[];
  text: readonly { id: string }[];
  graphic: readonly { id: string; group?: string }[];
};

type CompactCatalogStylesLike = {
  background: readonly string[];
  photo: readonly string[];
  badge: readonly string[];
  logo: readonly string[];
  text: readonly string[];
  graphic: Record<string, readonly string[]>;
  paintByGroup: Record<string, "color" | "ink">;
  paintOverrides?: Record<string, "color" | "ink">;
  notes: Record<string, unknown>;
};

/**
 * Filtra la sección `formas` (en formato compacto o completo) para conservar únicamente los grupos de gráficos
 * solicitados en `groups`, aceptando coincidencia sin distinción de mayúsculas ni acentos.
 * En modo compacto recorta además `paintByGroup`, `paintOverrides` y `notes` a los estilos visibles.
 */
export function filterCatalogStylesByGroups<TStyles extends FullCatalogStylesLike | CompactCatalogStylesLike>(
  styles: TStyles,
  groups: readonly string[],
  compact: boolean,
): TStyles {
  if (compact) {
    const compactStyles = styles as CompactCatalogStylesLike;
    const available = Object.keys(compactStyles.graphic);
    const byFolded = new Map(available.map((group) => [foldGroupName(group), group]));
    const unknown = groups.filter((name) => !byFolded.has(foldGroupName(name)));
    if (unknown.length) {
      throw Error(`Grupo de formas desconocido: ${unknown.join(", ")}. Usa: ${available.join(", ")}.`);
    }
    const selected = [...new Set(groups.map((name) => byFolded.get(foldGroupName(name))!))];
    const graphic: Record<string, readonly string[]> = {};
    const paintByGroup: Record<string, "color" | "ink"> = {};
    const allowedIds = new Set<string>([
      ...compactStyles.background,
      ...compactStyles.photo,
      ...compactStyles.badge,
      ...compactStyles.logo,
      ...compactStyles.text,
    ]);
    const allowedGraphicIds = new Set<string>();
    for (const group of selected) {
      const ids = compactStyles.graphic[group] ?? [];
      graphic[group] = ids;
      if (compactStyles.paintByGroup[group]) paintByGroup[group] = compactStyles.paintByGroup[group];
      for (const id of ids) {
        allowedIds.add(id);
        allowedGraphicIds.add(id);
      }
    }
    // Conserva únicamente notas de familias visibles y de los gráficos incluidos en los grupos elegidos.
    const notes: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(compactStyles.notes)) {
      const baseId = key.includes(":") ? key.slice(key.indexOf(":") + 1) : key;
      const isGraphicNote = key.startsWith("graphic:");
      if (isGraphicNote ? allowedGraphicIds.has(baseId) : allowedIds.has(baseId)) {
        notes[key] = value;
      }
    }
    const paintOverrides: Record<string, "color" | "ink"> = {};
    if (compactStyles.paintOverrides) {
      for (const [id, paint] of Object.entries(compactStyles.paintOverrides)) {
        if (allowedGraphicIds.has(id)) paintOverrides[id] = paint;
      }
    }
    return {
      ...compactStyles,
      graphic,
      paintByGroup,
      ...(Object.keys(paintOverrides).length ? { paintOverrides } : {}),
      notes,
    } as unknown as TStyles;
  }

  const fullStyles = styles as FullCatalogStylesLike;
  // Las diagonales no llevan `group` en el catálogo; se identifican igual que en `compactCatalogStyles`.
  const available = [...new Set(fullStyles.graphic.map((entry) => entry.group ?? "Diagonales"))];
  const byFolded = new Map(available.map((group) => [foldGroupName(group), group]));
  const unknown = groups.filter((name) => !byFolded.has(foldGroupName(name)));
  if (unknown.length) {
    throw Error(`Grupo de formas desconocido: ${unknown.join(", ")}. Usa: ${available.join(", ")}.`);
  }
  const selectedSet = new Set(groups.map((name) => byFolded.get(foldGroupName(name))!));
  return {
    ...fullStyles,
    graphic: fullStyles.graphic.filter((entry) => selectedSet.has(entry.group ?? "Diagonales")),
  } as unknown as TStyles;
}
