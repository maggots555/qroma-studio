import { acceptsBadgeBorder } from "./badgeBorder";
import { graphicStylePaint } from "./designs";
import type { LayerData, TemplateDocument } from "./model";
import { normalizeRecipe } from "./recipeShape";

/** Campo de pintura admitido por una capa `graphic` en el documento v1. */
export type GraphicPaintField = "color" | "ink";

/**
 * Aviso accionable cuando una receta envía `color` en un gráfico/trama que se pinta con `ink`
 * (por ejemplo `patGrain`, `patHalftone`, `patNotebook` o `techGrid`), o envía `ink` en un gráfico
 * que se pinta con `color` (por ejemplo `plain`, `ruleLine`, `speedLines`, `circle` o `planetIcon`).
 */
export type WrongPaintFieldWarning = {
  layer: string;
  index: number;
  code: "WRONG_PAINT_FIELD";
  /** Estilo gráfico final de la capa donde el campo quedó ignorado. */
  style: string;
  /** Campo enviado explícitamente en la receta que este estilo no usa para pintarse. */
  sentField: GraphicPaintField;
  /** Campo real que controla el color visible de este estilo. */
  expectedField: GraphicPaintField;
  /** Valor hex enviado en `sentField` que fue ignorado silenciosamente. */
  ignoredValue: string;
  /** Instrucción directa para corregir la receta. */
  hint: string;
};

type RawRecord = Record<string, unknown>;

/** Comprueba si un valor es un objeto simple indexable por clave. */
function isRecord(value: unknown): value is RawRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * Resuelve la capa final del documento a partir de la referencia usada en la receta (`id` o nombre),
 * siguiendo eventuales renombres aplicados en pasos posteriores de la misma receta.
 */
function resolveTargetLayer(
  doc: TemplateDocument,
  reference: unknown,
  renamedTo: ReadonlyMap<string, string>,
): LayerData | undefined {
  if (isRecord(reference) && typeof reference.id === "string") {
    return doc.layers.find((entry) => entry.id === reference.id);
  }
  if (typeof reference !== "string") return undefined;
  let finalName = reference;
  const visited = new Set<string>();
  while (renamedTo.has(finalName) && !visited.has(finalName)) {
    visited.add(finalName);
    finalName = renamedTo.get(finalName)!;
  }
  const found = doc.layers.filter((entry) => entry.name === finalName);
  return found.length === 1 ? found[0] : undefined;
}

/**
 * Indica si `item.ink` cumple un rol real como color de respaldo del borde cómic
 * (`badgeBorderWidth > 0` sin `badgeBorderColor`), evitando falsos positivos al recibir `ink`.
 */
function usesInkForComicBorder(item: LayerData): boolean {
  return acceptsBadgeBorder(item)
    && (item.design?.badgeBorderWidth ?? 0) > 0
    && !item.design?.badgeBorderColor;
}

/**
 * Analiza las operaciones `add` y `edit` de una receta junto con el documento ya compuesto y avisa
 * si alguna capa `graphic` visible recibió explícitamente el campo de pintura equivocado (`color` vs `ink`)
 * sin enviar el campo activo correspondiente a su estilo.
 *
 * Si un paso posterior de la misma receta fija el campo correcto (por ejemplo en una lámina que corrige
 * o reemplaza un cambio anterior), el aviso se despeja automáticamente.
 */
export function wrongPaintFieldWarnings(input: unknown, doc: TemplateDocument): WrongPaintFieldWarning[] {
  const normalized = normalizeRecipe(input);
  const changes = isRecord(normalized) && Array.isArray(normalized.changes) ? normalized.changes : [];
  if (!changes.length) return [];

  // Registra renombres encadenados para seguir localizando cada capa aunque cambie de nombre en la receta.
  const renamedTo = new Map<string, string>();
  for (const raw of changes) {
    if (!isRecord(raw) || raw.op !== "edit" || !isRecord(raw.set)) continue;
    if (typeof raw.layer === "string" && typeof raw.set.name === "string" && raw.set.name !== raw.layer) {
      renamedTo.set(raw.layer, raw.set.name);
    }
  }

  // Guarda por índice de capa solo el último fallo vigente (si un paso posterior manda el campo correcto, se limpia).
  const activeByIndex = new Map<number, WrongPaintFieldWarning>();

  for (const raw of changes) {
    if (!isRecord(raw) || (raw.op !== "add" && raw.op !== "edit") || !isRecord(raw.set)) continue;
    const reference = raw.op === "add" ? raw.name : raw.layer;
    const item = resolveTargetLayer(doc, reference, renamedTo);
    if (!item || !item.visible || item.kind !== "graphic" || item.assetId) continue;

    const layerIndex = doc.layers.indexOf(item);
    const expectedField = graphicStylePaint(item.style);
    const wrongField: GraphicPaintField = expectedField === "ink" ? "color" : "ink";
    const hasExpected = typeof raw.set[expectedField] === "string";
    const wrongValue = typeof raw.set[wrongField] === "string" ? raw.set[wrongField] : undefined;

    // Si este paso fijó el campo activo de pintura, limpia cualquier aviso previo sobre esta capa.
    if (hasExpected) {
      activeByIndex.delete(layerIndex);
      continue;
    }
    if (!wrongValue) continue;
    // En formas con borde cómic sin `badgeBorderColor`, `ink` sí pinta el borde: no es un campo ignorado.
    if (wrongField === "ink" && usesInkForComicBorder(item)) continue;

    activeByIndex.set(layerIndex, {
      layer: item.name,
      index: layerIndex,
      code: "WRONG_PAINT_FIELD",
      style: item.style,
      sentField: wrongField,
      expectedField,
      ignoredValue: wrongValue,
      hint: `El estilo «${item.style}» se pinta con ${expectedField}, no con ${wrongField}. Cambia ${wrongField}: "${wrongValue}" por ${expectedField}: "${wrongValue}".`,
    });
  }

  return [...activeByIndex.values()].sort((a, b) => a.index - b.index);
}
