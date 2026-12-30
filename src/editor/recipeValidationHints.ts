import { ZodError } from "zod";
import { layerDesignSchema } from "./layerDesignSchema";
import { layerSchema } from "./model";

/**
 * Pistas de validación en español para errores de esquema (Zod) en recetas de Qroma.
 *
 * Vive separado de `recipeErrorContext.ts` porque deriva las claves reales desde `layerSchema`
 * y `layerDesignSchema` (`model.ts`), mientras que `recipeErrorContext.ts` permanece sin imports
 * para cargarse directamente en Node puro desde los scripts del MCP y CLI.
 */

export type ValidationIssueLike = {
  code: string;
  path: readonly PropertyKey[];
  keys?: readonly string[];
};

// Campos de encuadre de foto que suelen colocarse por error fuera de `set` o dentro de `retouch`.
const misplacedPhotoKeys = new Set(["crop", "focusX", "focusY", "photoZoom", "contactShadow"]);
// Claves internas de capa que no se editan dentro de `set` en una receta.
const nonEditableLayerKeys = new Set(["id", "name", "kind", "maskId", "design"]);
// Derivado directamente de `layerSchema` para detectar campos de `set` colocados por error dentro de `set.design`.
const layerSetKeys = new Set(Object.keys(layerSchema.shape).filter((key) => !nonEditableLayerKeys.has(key)));
// Derivado directamente de `layerDesignSchema` para detectar campos de `set.design` colocados por error en `set`.
const designOnlyKeys = new Set(Object.keys(layerDesignSchema.shape).filter((key) => !layerSetKeys.has(key)));
// Claves de la operación `connect` que a veces se confunden con propiedades de `set.connector`.
const connectOpOnlyKeys = new Set(["to", "side", "gap", "avoidObstacles"]);

/** Formatea una lista corta de nombres de campo para sugerencias legibles en español. */
function formatKeyList(keys: readonly string[]): string {
  const unique = [...new Set(keys)].slice(0, 4);
  if (unique.length <= 1) return unique[0] ?? "";
  return `${unique.slice(0, -1).join(", ")} y ${unique[unique.length - 1]}`;
}

/**
 * Devuelve una pista breve en español cuando un rechazo de Zod coincide con un tropiezo común al redactar recetas:
 * propiedades de foto fuera de `set`, `kind` en una operación `edit`, `connector` dentro de `set.design`,
 * campos intercambiados entre `set` y `set.design`, o claves equivocadas en `set.connector`.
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
  // Detecta campos que pertenecen directamente a `set` (como opacity, rotation o ink) enviados dentro de `set.design`.
  const setKeysInDesign = issues.flatMap((issue) => (
    issue.code === "unrecognized_keys" && issue.path.at(-1) === "design"
      ? (issue.keys ?? []).filter((key) => layerSetKeys.has(key))
      : []
  ));
  if (setKeysInDesign.length) {
    const verb = setKeysInDesign.length === 1 ? "va" : "van";
    return ` · Pista: ${formatKeyList(setKeysInDesign)} ${verb} directamente en set, no dentro de set.design.`;
  }
  // Detecta campos propios de `set.design` (como cornerRadius, leading o textBalance) enviados en la raíz de `set`.
  const designKeysInSet = issues.flatMap((issue) => (
    issue.code === "unrecognized_keys" && issue.path.at(-1) === "set"
      ? (issue.keys ?? []).filter((key) => designOnlyKeys.has(key))
      : []
  ));
  if (designKeysInSet.length) {
    const verb = designKeysInSet.length === 1 ? "va" : "van";
    return ` · Pista: ${formatKeyList(designKeysInSet)} ${verb} dentro de set.design, no directamente en set.`;
  }
  // Detecta tropiezos comunes dentro de `set.connector` (`strokeWidth` en vez de `thickness`, o claves de `connect`).
  const connectorUnknownKeys = issues.flatMap((issue) => (
    issue.code === "unrecognized_keys" && issue.path.at(-1) === "connector"
      ? (issue.keys ?? [])
      : []
  ));
  if (connectorUnknownKeys.includes("strokeWidth") || connectorUnknownKeys.includes("stroke")) {
    return " · Pista: en set.connector el grosor en píxeles se llama thickness (no strokeWidth ni stroke).";
  }
  if (connectorUnknownKeys.some((key) => connectOpOnlyKeys.has(key))) {
    return " · Pista: para fijar un conector a otra capa usa la operación connect (con to, side, gap y avoidObstacles), no set.connector.";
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

/** Baja mayúsculas de un color hex (y expande `#abc` a `#aabbcc`) y redondea enteros casi exactos como `1080.0`. */
export function softenRecipeValue(value: unknown): unknown {
  if (typeof value === "string" && /^#[0-9a-fA-F]{3}$/.test(value)) {
    const hex = value.slice(1).toLowerCase();
    return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`;
  }
  if (typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value)) return value.toLowerCase();
  if (typeof value === "number" && Number.isFinite(value) && Math.abs(value - Math.round(value)) < 1e-6) return Math.round(value);
  if (Array.isArray(value)) return value.map(softenRecipeValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, softenRecipeValue(item)]));
  }
  return value;
}

/** Traduce un rechazo de Zod a una frase con el campo afectado y añade una pista breve cuando reconoce un tropiezo común. */
export function throwInvalidRecipeError(error: unknown): never {
  if (error instanceof ZodError) {
    const detail = error.issues.slice(0, 8).map((issue) => {
      const path = issue.path.length ? issue.path.join(".") : "receta";
      return `${path}: ${issue.message}`;
    }).join("; ");
    throw Error((detail || "La receta no cumple el formato de Qroma.") + recipeValidationHint(error.issues));
  }
  throw error;
}
