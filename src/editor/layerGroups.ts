import { cleanGroupMotion, type GroupMotion } from "./groupMotion";
import { hasBrandArtwork } from "./designs";
import { detachConnectorEnds, isConnector, remapConnector, scaledConnector } from "./connectors";
import { detachClipTargets, remapClipTarget, updateClipReferences } from "./layerClip";
export { updateClipReferences };
import { layerSelectionBounds } from "./layerLayout";
import { scaledLayerDesign } from "./layerResize";
import { pivotPointOfBounds, rotatePointAroundPivot, type RotationPivot } from "./layerRotation";
import { blank, groupNameSchema, kindNames, uid, type LayerData, type LayerGroup, type TemplateDocument } from "./model";

/** Capas de una copia, ordenadas de atrás hacia delante y con su animación rígida opcional. */
export type GroupBlock = { name: string; layers: LayerData[]; motion?: GroupMotion };
/** Posición de la esquina superior izquierda en píxeles, escala proporcional y giro relativo alrededor del pivote del grupo. */
export type GroupPlacement = { x?: number; y?: number; scale?: number; angle?: number; pivot?: RotationPivot };

/** Devuelve las capas de un grupo en el orden de dibujo de la plantilla. */
export function groupLayers(doc: TemplateDocument, group: LayerGroup): LayerData[] {
  const members = new Set(group.layerIds);
  return doc.layers.filter((item) => members.has(item.id));
}

/** Encuentra el grupo que coincide con toda la selección de capas. */
export function selectedLayerGroup(doc: TemplateDocument, selection: readonly string[]) {
  if (selection.length < 2) return undefined;
  const selected = new Set(selection);
  return doc.groups?.find((group) =>
    group.layerIds.length === selected.size && group.layerIds.every((id) => selected.has(id)),
  );
}

/** Comprueba que las capas estén disponibles y que aún no pertenezcan a un grupo. */
export function canGroupLayers(doc: TemplateDocument, ids: readonly string[]) {
  if (doc.type !== "template" || ids.length < 2) return false;
  const selected = new Set(ids);
  const available = new Set(doc.layers.map(({ id }) => id));
  return selected.size === ids.length && ids.every((id) => available.has(id)) &&
    !(doc.groups ?? []).some((group) => group.layerIds.some((id) => selected.has(id)));
}

/** Genera un nombre único que cabe en el documento y se puede usar en una receta del MCP. */
function uniqueName(name: string, used: ReadonlySet<string>) {
  if (!used.has(name)) return name;
  let index = 2;
  let candidate: string;
  do {
    // Reserva espacio para el sufijo sin partir un carácter Unicode.
    const suffix = " · " + index++;
    candidate = name.slice(0, 160 - suffix.length).replace(/[\uD800-\uDBFF]$/u, "").trimEnd() + suffix;
  } while (used.has(candidate));
  return candidate;
}

/** Crea un grupo sin mover sus capas ni cambiar el orden en que se dibujan. */
export function createLayerGroup(
  doc: TemplateDocument,
  layerIds: readonly string[],
  name: string,
  motion?: GroupMotion,
) {
  if (!canGroupLayers(doc, layerIds)) throw Error("Selecciona al menos dos capas que todavía no estén agrupadas.");
  const groups = doc.groups ?? [];
  const cleanedMotion = cleanGroupMotion(motion);
  const group: LayerGroup = {
    id: uid(), name: uniqueName(groupNameSchema.parse(name), new Set(groups.map((entry) => entry.name))),
    layerIds: [...layerIds],
    ...(cleanedMotion && { motion: cleanedMotion }),
  };
  return { document: { ...doc, groups: [...groups, group] }, group };
}

/** Renombra un grupo conservando la clave que identifica sus capas. */
export function renameLayerGroup(doc: TemplateDocument, group: LayerGroup, name: string) {
  const next = groupNameSchema.parse(name);
  if (next === group.name) return doc;
  if (doc.groups?.some((entry) => entry.id !== group.id && entry.name === next)) {
    throw Error("Ya existe un grupo con ese nombre.");
  }
  return { ...doc, groups: doc.groups?.map((entry) => entry.id === group.id ? { ...entry, name: next } : entry) };
}

/** Disuelve el grupo y deja todas sus capas en su posición y orden actuales. */
export function ungroupLayers(doc: TemplateDocument, group: LayerGroup) {
  return { ...doc, groups: doc.groups?.filter((entry) => entry.id !== group.id) };
}

/** Elimina una capa y limpia su referencia. Un grupo con una sola capa se disuelve. */
export function removeLayerFromDocument(doc: TemplateDocument, id: string): TemplateDocument {
  const frames = new Map(doc.layers.map((item) => [item.id, item]));
  const keep = new Set(frames.keys());
  keep.delete(id);
  return {
    ...doc,
    // Un extremo que seguía la capa eliminada se queda donde estaba como punto libre, y el recorte se libera.
    layers: doc.layers
      .filter((item) => item.id !== id)
      .map((item) => detachClipTargets(detachConnectorEnds(item, frames, keep), keep)),
    ...(doc.groups && {
      groups: doc.groups.map((group) => group.layerIds.includes(id)
        ? { ...group, layerIds: group.layerIds.filter((member) => member !== id) }
        : group).filter((group) => group.layerIds.length >= 2),
    }),
  };
}

/** Limpia ruido de punto flotante en un ángulo en grados tras sumar un giro de grupo. */
function cleanGroupAngle(value: number): number {
  const nearestInt = Math.round(value);
  if (Math.abs(value - nearestInt) < 1e-6) return nearestInt === 0 ? 0 : nearestInt;
  const rounded = Number(value.toFixed(2));
  return rounded === 0 ? 0 : rounded;
}

/** Coloca las capas con una escala uniforme y un giro rígido opcional alrededor del pivote de su caja envolvente. */
export function placeLayers(layers: LayerData[], placement: GroupPlacement, references = layers): LayerData[] {
  const bounds = layerSelectionBounds(layers, references);
  if (!bounds) throw Error("El grupo está vacío.");
  const { x = bounds.x, y = bounds.y, scale = 1, angle = 0, pivot = "center" } = placement;
  if (![x, y, scale, angle].every(Number.isFinite) || scale <= 0) {
    throw Error("La posición y el ángulo deben ser numéricos y la escala mayor que cero.");
  }
  if (Math.abs(angle) > 3600) throw Error("El ángulo del grupo debe estar entre -3600 y 3600 grados.");
  if (x === bounds.x && y === bounds.y && scale === 1 && angle === 0) return layers;

  const movedAndScaled = layers.map((item) => {
    const width = item.width * scale;
    const height = item.height * scale;
    const hasText = item.kind === "text" || item.kind === "badge" || hasBrandArtwork(item);
    const fontSize = hasText ? item.fontSize * scale : item.fontSize;
    const nextX = x + (item.x - bounds.x) * scale;
    const nextY = y + (item.y - bounds.y) * scale;
    // Respeta los límites del documento v1 para que la transformación pase siempre la validación.
    if (![width, height, fontSize, nextX, nextY].every(Number.isFinite) ||
        Math.min(width, height, fontSize) < 0.000001 || fontSize > 8192) {
      throw Error("La escala deja una capa o su texto fuera de las medidas admitidas.");
    }
    const design = scale !== 1 ? scaledLayerDesign(item.design, scale) : item.design;
    // Los tamaños propios de las palabras son píxeles y escalan junto con el tamaño general de la capa.
    const wordStyles = item.wordStyles;
    const words = scale !== 1 && wordStyles?.words.map((word) => {
      if (word.fontSize === undefined) return word;
      const size = word.fontSize * scale;
      if (size <= 0 || size > 8192) throw Error("La escala deja una palabra fuera de las medidas admitidas.");
      return { ...word, fontSize: size };
    });
    return {
      ...item, x: nextX, y: nextY, width, height, fontSize,
      ...(isConnector(item) && { connector: scaledConnector(item, scale) }),
      ...(wordStyles && words && { wordStyles: { ...wordStyles, words } }),
      // Los grosores guardados en píxeles (contorno, borde y sticker) escalan junto con el grupo.
      ...(design !== item.design && { design }),
    };
  });

  if (angle === 0) return movedAndScaled;

  // Calcula el pivote sobre la caja envolvente ya escalada/desplazada y rota rígidamente cada miembro.
  // Así una polaroid (marco + foto + pie) o cualquier collage conserva distancias y ángulos exactos.
  const updatedById = new Map(movedAndScaled.map((item) => [item.id, item]));
  const updatedReferences = references.map((item) => updatedById.get(item.id) ?? item);
  const groupBounds = layerSelectionBounds(movedAndScaled, updatedReferences);
  if (!groupBounds) return movedAndScaled;
  const origin = pivotPointOfBounds(groupBounds, pivot);
  return movedAndScaled.map((item) => {
    const rotatedOrigin = rotatePointAroundPivot({ x: item.x, y: item.y }, origin, angle);
    return {
      ...item,
      x: rotatedOrigin.x,
      y: rotatedOrigin.y,
      rotation: cleanGroupAngle(item.rotation + angle),
    };
  });
}

/** Mueve o escala todas las capas de un grupo. Si alguna está bloqueada, conserva el conjunto. */
export function transformLayerGroup(doc: TemplateDocument, group: LayerGroup, placement: GroupPlacement) {
  const members = groupLayers(doc, group);
  if (members.some((item) => item.locked)) throw Error("Desbloquea las capas del grupo para moverlo o cambiar su escala.");
  const placed = placeLayers(members, placement, doc.layers);
  if (placed === members) return doc;
  const updates = new Map(placed.map((item) => [item.id, item]));
  return { ...doc, layers: doc.layers.map((item) => updates.get(item.id) ?? item) };
}

/** Guarda una copia de las capas del grupo para poder pegarla aunque se cambie la plantilla original. */
export function captureLayerGroup(doc: TemplateDocument, group: LayerGroup): GroupBlock {
  // Un bloque transportable conserva vínculos internos y deja libres los que apuntan fuera del grupo.
  const frames = new Map(doc.layers.map((item) => [item.id, item]));
  const keep = new Set(group.layerIds);
  const layers = groupLayers(doc, group).map((item) => detachClipTargets(detachConnectorEnds(item, frames, keep), keep));
  return {
    name: group.name,
    layers: structuredClone(layers),
    ...(group.motion && { motion: structuredClone(group.motion) }),
  };
}

/** Inserta un bloque con capas propias y recursos de imagen compartidos. */
export function insertGroupBlock(doc: TemplateDocument, block: GroupBlock, placement?: GroupPlacement) {
  if (doc.type !== "template") throw Error("Los grupos se insertan en plantillas.");
  if (doc.layers.length + block.layers.length > 200) throw Error("El grupo supera el máximo de 200 capas.");
  const bounds = layerSelectionBounds(block.layers);
  if (!bounds) throw Error("El grupo está vacío.");
  // Al pegar desde el editor, centra el bloque y redúcelo solo si no cabe completo.
  const scale = Math.min(1, doc.width / bounds.width, doc.height / bounds.height);
  const layers = placeLayers(block.layers, placement ?? {
    scale, x: (doc.width - bounds.width * scale) / 2, y: (doc.height - bounds.height * scale) / 2,
  });
  const names = new Set(doc.layers.map((item) => item.name));
  const ids = new Map(layers.map((item) => [item.id, uid()]));
  const copies = layers.map((item) => {
    const name = uniqueName(item.name.trim() || kindNames[item.kind], names);
    names.add(name);
    return { ...remapClipTarget(remapConnector(structuredClone(item), ids), ids), id: ids.get(item.id)!, name };
  });
  return createLayerGroup({ ...doc, layers: [...doc.layers, ...copies] }, copies.map(({ id }) => id), block.name, block.motion);
}

/** Crea una plantilla transportable que contiene solo el grupo y que se comparte como .qroma. */
export function groupAsTemplate(block: GroupBlock): TemplateDocument {
  const bounds = layerSelectionBounds(block.layers);
  if (!bounds) throw Error("El grupo está vacío.");
  // Conserva las proporciones incluso si el bloque original excede el tamaño máximo del lienzo.
  const scale = Math.min(1, 8192 / bounds.width, 8192 / bounds.height);
  const width = Math.max(1, Math.min(8192, Math.ceil(bounds.width * scale)));
  const height = Math.max(1, Math.min(8192, Math.ceil(bounds.height * scale)));
  return insertGroupBlock({ ...blank(block.name, width, height), layers: [] }, block, { x: 0, y: 0, scale }).document;
}
