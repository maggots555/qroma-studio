import type { LayerData } from "./model";
import { connectorBounds, connectorPoints, isConnector } from "./connectors";

type Point = { x: number; y: number };
export type Bounds = Point & { width: number; height: number };
type RotatedBounds = Bounds & { rotation: number };
export type LayerPosition = Point & { id: string };
export type LayerLayoutAction =
  | { kind: "align"; axis: "x" | "y"; fraction: 0 | 0.5 | 1 }
  | { kind: "distribute"; axis: "x" | "y"; gap?: number }
  | { kind: "stack"; axis: "x" | "y"; gap: number; align?: 0 | 0.5 | 1 };
export type AnchorSide = "left" | "right" | "top" | "bottom";
/** Centro solo tiene sentido dentro de la referencia. Por fuera y sobre el borde se usan los cuatro lados. */
export type InsetSide = AnchorSide | "center";
/**
 * Modo de colocación para `anchor`:
 * - `outside`: fuera de la referencia (admite `gap` negativo para traslapar o acercar subrayados).
 * - `inside`: dentro de la referencia con margen `gap >= 0`.
 * - `edge`: centra la capa justo sobre el borde elegido (ideal para cintas adhesivas, sellos o insignias).
 */
export type AnchorPlace = "outside" | "inside" | "edge";

/** Calcula la caja exterior de un rectángulo girado en píxeles del documento. */
export function layerBounds(layer: RotatedBounds): Bounds {
  // Konva gira la caja sobre su esquina inicial. Proyecta sus lados sobre X e Y para obtener los bordes visibles.
  const radians = (layer.rotation % 360) * Math.PI / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  const right = { x: layer.width * cosine, y: layer.width * sine };
  const down = { x: -layer.height * sine, y: layer.height * cosine };
  return {
    x: layer.x + Math.min(0, right.x) + Math.min(0, down.x),
    y: layer.y + Math.min(0, right.y) + Math.min(0, down.y),
    width: Math.abs(right.x) + Math.abs(down.x),
    height: Math.abs(right.y) + Math.abs(down.y),
  };
}

/**
 * Lleva una caja medida dentro de la capa a píxeles del anuncio.
 * El giro sale de la esquina superior izquierda de la capa, igual que en el lienzo.
 */
export function localBoxOnLayer(layer: RotatedBounds, local: Bounds): Bounds {
  const radians = (layer.rotation % 360) * Math.PI / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  // Primero gira la esquina de la palabra alrededor del origen de la capa y después la traslada.
  return layerBounds({
    x: layer.x + local.x * cosine - local.y * sine,
    y: layer.y + local.x * sine + local.y * cosine,
    width: local.width,
    height: local.height,
    rotation: layer.rotation,
  });
}

/**
 * Calcula el nuevo origen de una capa para dejarla a un lado de otra caja.
 * El lado elegido separa los bordes (`gap` en píxeles; negativo traslapa hacia adentro). El otro eje centra
 * las dos cajas, para que un adorno quede a la altura de la palabra y no pegado arriba.
 * No guarda la relación: el resultado son los x e y que se escriben en la capa.
 */
export function anchorOrigin(layer: RotatedBounds, target: Bounds, side: AnchorSide, gap: number, itemBox?: Bounds) {
  const box = itemBox ?? layerBounds(layer);
  let nextX = target.x + (target.width - box.width) / 2;
  let nextY = target.y + (target.height - box.height) / 2;
  if (side === "right") nextX = target.x + target.width + gap;
  if (side === "left") nextX = target.x - gap - box.width;
  if (side === "bottom") nextY = target.y + target.height + gap;
  if (side === "top") nextY = target.y - gap - box.height;
  return {
    x: layer.x + (nextX - box.x),
    y: layer.y + (nextY - box.y),
  };
}

/**
 * Calcula el nuevo origen de una capa para centrarla justo sobre el borde elegido de otra caja
 * (por ejemplo una cinta adhesiva montada en el borde superior de una foto o una insignia sobre una tarjeta).
 * Con `gap = 0` el centro del eje elegido coincide exactamente con la línea del borde; positivo desplaza
 * hacia afuera y negativo hacia adentro, conservando la misma convención que `anchorOrigin`.
 * El eje perpendicular queda centrado y respeta la rotación actual de `layer`.
 * Si se pasa `itemBox` (por ejemplo la silueta visible de una cinta transparente), usa esa caja real
 * en lugar de la caja total del archivo para que el centro visual caiga exactamente sobre el borde.
 */
export function edgeOrigin(layer: RotatedBounds, target: Bounds, side: AnchorSide, gap = 0, itemBox?: Bounds) {
  const box = itemBox ?? layerBounds(layer);
  let nextX = target.x + (target.width - box.width) / 2;
  let nextY = target.y + (target.height - box.height) / 2;
  // Monta el centro de la caja efectiva de `layer` sobre la línea del borde elegido de `target`.
  if (side === "right") nextX = target.x + target.width - box.width / 2 + gap;
  if (side === "left") nextX = target.x - box.width / 2 - gap;
  if (side === "bottom") nextY = target.y + target.height - box.height / 2 + gap;
  if (side === "top") nextY = target.y - box.height / 2 - gap;
  return {
    x: layer.x + (nextX - box.x),
    y: layer.y + (nextY - box.y),
  };
}

/**
 * Calcula el origen para dejar una capa dentro de otra, con un margen en píxeles.
 * El lado elegido mide el margen. El otro eje centra las dos cajas.
 * center ignora el margen y centra los dos ejes. No guarda la relación.
 */
export function insetOrigin(layer: RotatedBounds, target: Bounds, side: InsetSide, gap: number) {
  const box = layerBounds(layer);
  // El centro es la base. Cada lado solo corre el eje del margen para no desalinear el otro.
  let nextX = target.x + (target.width - box.width) / 2;
  let nextY = target.y + (target.height - box.height) / 2;
  if (side === "left") nextX = target.x + gap;
  if (side === "right") nextX = target.x + target.width - gap - box.width;
  if (side === "top") nextY = target.y + gap;
  if (side === "bottom") nextY = target.y + target.height - gap - box.height;
  return {
    x: layer.x + (nextX - box.x),
    y: layer.y + (nextY - box.y),
  };
}

/**
 * Ajusta el ancho y alto de una capa al rectángulo interior de `target` descontando `gap` por lado,
 * y devuelve su nueva posición centrada (incluso si la capa está girada).
 * Garantiza dimensiones positivas (>= 1 px) aunque `gap` supere la mitad de `target`.
 */
export function insetBox(layer: RotatedBounds, target: Bounds, gap: number) {
  const pad = Math.max(0, gap);
  const width = Math.max(1, target.width - pad * 2);
  const height = Math.max(1, target.height - pad * 2);
  const origin = insetOrigin({ ...layer, width, height }, target, "center", 0);
  return { x: origin.x, y: origin.y, width, height };
}

/** Calcula una caja que contiene todos los rectángulos ya proyectados al anuncio. */
export function unionBounds(boxes: readonly Bounds[]): Bounds | null {
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y,
  };
}

/** Mide la caja que abarca varios renglones en las coordenadas del anuncio. */
export function selectionBounds(layers: readonly RotatedBounds[]): Bounds | null {
  return unionBounds(layers.map(layerBounds));
}

/** Mide el tramo y sus remates para encuadrar, alinear y compartir el conector completo. */
function placementBounds(item: LayerData, frames: ReadonlyMap<string, LayerData>): Bounds {
  return isConnector(item) ? connectorBounds(item, connectorPoints(item, frames)) : layerBounds(item);
}

/** Mide un conjunto de capas, incluidos los extremos fijos a capas fuera de la selección. */
export function layerSelectionBounds(layers: readonly LayerData[], references = layers): Bounds | null {
  const frames = new Map(references.map((item) => [item.id, item]));
  return unionBounds(layers.map((item) => placementBounds(item, frames)));
}

/** Devuelve las posiciones nuevas para alinear bordes o centros, o repartir el espacio libre entre capas. */
export function arrangeLayerPositions(layers: readonly LayerData[], action: LayerLayoutAction): LayerPosition[] {
  const frames = new Map(layers.map((item) => [item.id, item]));
  const items = layers.map((layer) => ({ layer, box: placementBounds(layer, frames) }));
  const bounds = unionBounds(items.map(({ box }) => box));
  const minLayers = action.kind === "align" || action.kind === "stack" || action.gap !== undefined ? 2 : 3;
  if (!bounds || layers.length < minLayers) return [];
  const axis = action.axis;
  const extent = axis === "x" ? "width" : "height";

  /** Desplaza el origen de la capa para dejar su caja exterior en la posición solicitada. */
  function position(layer: LayerData, start: number, nextStart: number): LayerPosition {
    return { id: layer.id, x: layer.x, y: layer.y, [axis]: layer[axis] + (nextStart - start) };
  }

  if (action.kind === "align") {
    // Usa el mismo borde o centro del rectángulo de toda la selección como referencia de cada capa.
    const guide = bounds[axis] + bounds[extent] * action.fraction;
    return items.map(({ layer, box }) => position(layer, box[axis], guide - box[extent] * action.fraction));
  }

  if (action.kind === "stack") {
    // Apila en el orden recibido manteniendo fija la primera capa, con separación `gap` y alineación perpendicular opcional.
    const crossAxis = axis === "x" ? "y" : "x";
    const crossExtent = axis === "x" ? "height" : "width";
    const gap = Math.max(0, action.gap);
    const anchor = items[0].box;
    const crossGuide = action.align !== undefined ? anchor[crossAxis] + anchor[crossExtent] * action.align : null;
    let nextStart = anchor[axis];
    return items.map(({ layer, box }) => {
      const nextMain = layer[axis] + (nextStart - box[axis]);
      const nextCross = crossGuide !== null && action.align !== undefined
        ? layer[crossAxis] + ((crossGuide - box[crossExtent] * action.align) - box[crossAxis])
        : layer[crossAxis];
      nextStart += box[extent] + gap;
      return { id: layer.id, x: axis === "x" ? nextMain : nextCross, y: axis === "y" ? nextMain : nextCross };
    });
  }

  // Reparte el hueco entre bordes, incluso si las capas tienen anchos o altos distintos.
  // Si se pasa `gap` fijo en píxeles, mantiene fija la primera capa y separa cada siguiente exactamente `gap`.
  items.sort((a, b) => a.box[axis] - b.box[axis]);
  const occupied = items.reduce((sum, { box }) => sum + box[extent], 0);
  const gap = action.gap !== undefined
    ? Math.max(0, action.gap)
    : Math.max(0, (bounds[extent] - occupied) / (items.length - 1));
  let nextStart = bounds[axis];
  return items.map(({ layer, box }) => {
    const next = position(layer, box[axis], nextStart);
    nextStart += box[extent] + gap;
    return next;
  });
}
