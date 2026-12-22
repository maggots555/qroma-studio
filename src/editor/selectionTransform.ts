import { placeLayers, type GroupPlacement } from "./layerGroups";
import { layerSelectionBounds, type Bounds } from "./layerLayout";
import type { LayerData, TemplateDocument } from "./model";

/**
 * Transformación rígida (traslación, escala uniforme y giro alrededor de un pivote)
 * sobre una selección múltiple de capas sin requerir agruparlas previamente.
 *
 * Reutiliza exactamente `placeLayers` de `layerGroups.ts` para garantizar la misma geometría,
 * escalado de tipografías/grosores y conservación de distancias tanto en el Inspector como en
 * la operación de receta `transform-layers` del MCP y del agente local.
 */

/** Plan puro de estado para el panel «Transformar selección» del inspector de selección múltiple. */
export type SelectionTransformPlan = {
  /** Visible cuando hay al menos dos capas seleccionadas con caja envolvente válida. */
  visible: boolean;
  /** Deshabilitado si alguna de las capas seleccionadas está bloqueada. */
  disabled: boolean;
  /** Caja envolvente actual de la selección en píxeles del anuncio. */
  bounds: Bounds | null;
  /** Motivo legible cuando la transformación está bloqueada. */
  reason?: string;
};

/**
 * Calcula si una selección múltiple puede transformarse en conjunto desde el Inspector.
 * Devuelve el plan de visibilidad, estado habilitado, caja envolvente y motivo de bloqueo.
 */
export function planSelectionTransform(
  selectedLayers: readonly LayerData[],
  allLayers: readonly LayerData[],
): SelectionTransformPlan {
  if (selectedLayers.length < 2) {
    return { visible: false, disabled: true, bounds: null };
  }
  const bounds = layerSelectionBounds(selectedLayers, allLayers);
  if (!bounds) {
    return { visible: false, disabled: true, bounds: null };
  }
  if (selectedLayers.some((item) => item.locked)) {
    return {
      visible: true,
      disabled: true,
      bounds,
      reason: "Desbloquea las capas seleccionadas para escalarlas o girarlas juntas.",
    };
  }
  return { visible: true, disabled: false, bounds };
}

/**
 * Calcula los parches por capa `{ id, patch }` para transformar una selección múltiple en un solo
 * paso atómico deshacible del historial del editor (`patchLayers`).
 */
export function selectionTransformPatches(
  selectedLayers: readonly LayerData[],
  allLayers: readonly LayerData[],
  placement: GroupPlacement,
): Array<{ id: string; patch: Partial<LayerData> }> {
  if (selectedLayers.length < 2) throw Error("Selecciona al menos dos capas distintas para transformarlas.");
  if (selectedLayers.some((item) => item.locked)) {
    throw Error("Desbloquea las capas seleccionadas antes de transformarlas.");
  }
  const members = [...selectedLayers];
  const placed = placeLayers(members, placement, [...allLayers]);
  if (placed === members) return [];
  return placed.map((next) => ({
    id: next.id,
    patch: {
      x: next.x,
      y: next.y,
      width: next.width,
      height: next.height,
      rotation: next.rotation,
      fontSize: next.fontSize,
      ...(next.connector !== undefined && { connector: next.connector }),
      ...(next.wordStyles !== undefined && { wordStyles: next.wordStyles }),
      ...(next.design !== undefined && { design: next.design }),
    },
  }));
}

/**
 * Mueve, escala o gira rígidamente dos o más capas seleccionadas dentro de un documento sin agruparlas.
 * Usado por la operación `transform-layers` en recetas, MCP y agente local BYOK.
 */
export function transformLayerSelection(
  doc: TemplateDocument,
  layerIds: readonly string[],
  placement: GroupPlacement,
): TemplateDocument {
  const uniqueIds = new Set(layerIds);
  if (layerIds.length < 2 || uniqueIds.size !== layerIds.length) {
    throw Error("Selecciona al menos dos capas distintas para transformarlas.");
  }
  const members = doc.layers.filter((item) => uniqueIds.has(item.id));
  if (members.length !== uniqueIds.size) {
    throw Error("Alguna capa indicada para transformar no existe en el documento.");
  }
  if (members.some((item) => item.locked)) {
    throw Error("Desbloquea las capas seleccionadas antes de transformarlas.");
  }
  const placed = placeLayers(members, placement, doc.layers);
  if (placed === members) return doc;
  const updates = new Map(placed.map((item) => [item.id, item]));
  return { ...doc, layers: doc.layers.map((item) => updates.get(item.id) ?? item) };
}
