/**
 * Formatea mensajes de error claros para operaciones de receta y láminas de serie.
 * Incluye siempre el índice humano del paso, el tipo de operación, la capa o grupo involucrado
 * y, dentro de una serie, la lámina exacta y si el cambio provenía de `shared` o de `slides[i].changes`.
 */

type LayerRefLike = string | { id: string };

type ChangeSummaryInput = {
  op: string;
  layer?: LayerRefLike;
  name?: string;
  group?: string;
  to?: LayerRefLike;
};

/** Convierte una referencia de capa (nombre o `{ id }`) en una etiqueta legible para mensajes de error. */
function formatLayerRef(ref: LayerRefLike | undefined): string | null {
  if (typeof ref === "string" && ref.trim()) return `capa «${ref}»`;
  if (ref && typeof ref === "object" && "id" in ref && typeof ref.id === "string" && ref.id.trim()) {
    return `capa id «${ref.id}»`;
  }
  return null;
}

/** Describe brevemente el objetivo del cambio (capa, nombre nuevo o grupo) para localizarlo al instante. */
function describeChangeTarget(change: ChangeSummaryInput): string | null {
  const layerLabel = formatLayerRef(change.layer);
  if (layerLabel) return layerLabel;
  if (change.op === "add" && typeof change.name === "string" && change.name.trim()) {
    return `capa «${change.name}»`;
  }
  if (typeof change.group === "string" && change.group.trim()) {
    return `grupo «${change.group}»`;
  }
  if (change.op === "group" && typeof change.name === "string" && change.name.trim()) {
    return `grupo «${change.name}»`;
  }
  return null;
}

/**
 * Construye el mensaje de error de un paso fallido dentro de `changes` de una receta.
 * Recibe el índice desde 0, el cambio ejecutado y el error capturado.
 */
export function formatChangeError(index: number, change: ChangeSummaryInput, error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const target = describeChangeTarget(change);
  const detail = target ? `${change.op} · ${target}` : change.op;
  return `Cambio ${index + 1} (${detail}): ${message}`;
}

/**
 * Envuelve un error ocurrido al medir o componer una lámina de una serie, agregando el número y nombre
 * de la lámina y traduciendo el índice global del cambio a su posición real en `shared` o en la lámina.
 */
export function formatSeriesSlideError(
  slideNumber: number,
  slideName: string,
  error: unknown,
  sharedCount = 0,
): string {
  const raw = (error instanceof Error ? error.message : String(error))
    // Retira pilas o logs de Playwright antes de agrupar varias láminas para que `errorMessage` no corte las siguientes.
    .split(/\n\s*(?:at |Call log:)/, 1)[0]
    .replace(/^(?:page\.evaluate:\s*)?(?:Error:\s*)?/i, "")
    .trim();
  const prefix = `Lámina ${slideNumber} («${slideName}»)`;
  // Evita envolver dos veces si la capa superior volvió a capturar el mismo error ya contextualizado.
  if (raw.startsWith(`${prefix} ·`)) return raw;

  // Cuando la receta individual falló en "Cambio N (...)", indica si N pertenece a shared o a la lámina.
  const match = /^Cambio (\d+) \(([^)]+)\): (.*)$/s.exec(raw);
  if (match && sharedCount > 0) {
    const globalIndex = Number(match[1]);
    const detail = match[2];
    const reason = match[3];
    if (globalIndex <= sharedCount) {
      return `${prefix} · Cambio ${globalIndex} de shared (${detail}): ${reason}`;
    }
    const localIndex = globalIndex - sharedCount;
    return `${prefix} · Cambio ${localIndex} de la lámina (paso ${globalIndex} en total, ${detail}): ${reason}`;
  }
  // Cuando la receta falló en la validación de esquema (`changes.N.campo`), traduce N a `shared` o `slides[i].changes`.
  if (sharedCount > 0 && /\bchanges\.(\d+)\b/.test(raw)) {
    const translated = raw.replace(/\bchanges\.(\d+)\b/g, (_full, indexText: string) => {
      const idx = Number(indexText);
      return idx < sharedCount
        ? `shared[${idx}]`
        : `slides[${slideNumber - 1}].changes[${idx - sharedCount}]`;
    });
    return `${prefix} · ${translated}`;
  }
  return `${prefix} · ${raw}`;
}

/**
 * Formatea una lista acumulada de errores ocurridos al validar o componer láminas de una serie.
 * Si solo falló una lámina, devuelve su mensaje directo para conservar compatibilidad;
 * si fallaron varias, los agrupa con viñetas para corregir todas en una sola vuelta.
 */
export function formatAggregatedSeriesErrors(errors: readonly string[]): string {
  if (errors.length === 1) return errors[0];
  return `Se encontraron ${errors.length} láminas con errores en la serie:\n${errors.map((err) => `- ${err}`).join("\n")}`;
}

type ValidationIssueLike = {
  code: string;
  path: readonly PropertyKey[];
  keys?: readonly string[];
};

// Campos de encuadre de foto que suelen colocarse por error fuera de `set` o dentro de `retouch`.
const misplacedPhotoKeys = new Set(["crop", "focusX", "focusY", "photoZoom", "contactShadow"]);

/**
 * Devuelve una pista breve en español cuando un rechazo de Zod coincide con un tropiezo común al redactar recetas:
 * propiedades de foto fuera de `set`, `kind` en una operación `edit`, `connector` dentro de `set.design`
 * o coordenadas en píxeles dentro de `set.connector`.
 */
export function recipeValidationHint(issues: readonly ValidationIssueLike[]): string {
  const misplacedPhotoFields = issues.some((issue) => issue.code === "unrecognized_keys"
    && issue.path[0] === "changes"
    && (issue.keys?.some((key) => misplacedPhotoKeys.has(key)) ?? false));
  if (misplacedPhotoFields) {
    return " Usa add o edit y pon focusX, focusY, photoZoom y contactShadow en set. Para retouch usa actions.";
  }
  const kindOnChange = issues.some((issue) => issue.code === "unrecognized_keys"
    && (issue.keys?.includes("kind") ?? false));
  if (kindOnChange) {
    return " kind solo va en add, junto con name. En edit quítalo: la capa ya existe.";
  }
  // Si se colocó `connector` dentro de `set.design`, indica que vive directamente en `set.connector`.
  const connectorInsideDesign = issues.some((issue) => issue.code === "unrecognized_keys"
    && issue.path.includes("design")
    && (issue.keys?.includes("connector") ?? false));
  if (connectorInsideDesign) {
    return " connector va directamente en set.connector (junto a style: \"connector\"), no dentro de set.design.";
  }
  // Si el modelo envió píxeles (> 1 o < 0) dentro de set.connector.start/end, explica la diferencia frente a `connect`.
  const connectorOutOfUnitRange = issues.some((issue) => {
    if (issue.code !== "too_big" && issue.code !== "too_small") return false;
    const connectorAt = issue.path.indexOf("connector");
    if (connectorAt < 0) return false;
    const end = issue.path[connectorAt + 1];
    const axis = issue.path[connectorAt + 2];
    return (end === "start" || end === "end") && (axis === "x" || axis === "y");
  });
  if (connectorOutOfUnitRange) {
    return " En set.connector, start y end usan proporciones de 0 a 1 dentro de su caja; para colocar extremos en píxeles del anuncio o fijarlos a otra capa usa la operación connect.";
  }
  return "";
}
