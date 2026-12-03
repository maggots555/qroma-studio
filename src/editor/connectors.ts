import { z } from "zod";
import type { LayerData } from "./model";
import { acceptsShapeShadow } from "./shapeShadow";

// Los extremos guardan proporciones de su propia caja o de la capa identificada por layerId.
const fraction = z.number().min(0).max(1);
const endpointSchema = z.strictObject({
  x: fraction.describe("Proporción horizontal de la caja, de 0 a 1."),
  y: fraction.describe("Proporción vertical de la caja, de 0 a 1."),
  layerId: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/).optional()
    .describe("Clave de la capa a seguir. Si se omite, usa la caja del conector."),
});

export const connectorCaps = ["none", "dot", "arrow"] as const;
export const connectorThickness = { min: 0.25, max: 100 };
export const connectorSchema = z.strictObject({
  start: endpointSchema.optional(),
  end: endpointSchema.optional(),
  thickness: z.number().min(connectorThickness.min).max(connectorThickness.max)
    .describe("Grosor del trazo en píxeles del anuncio.").optional(),
  startCap: z.enum(connectorCaps).optional(),
  endCap: z.enum(connectorCaps).optional(),
});

export type ConnectorEnd = "start" | "end";
export type ConnectorPoint = { x: number; y: number };
export type ConnectorPoints = Record<ConnectorEnd, ConnectorPoint>;
type Endpoint = z.infer<typeof endpointSchema>;
type Frame = Pick<LayerData, "x" | "y" | "width" | "height" | "rotation">;

// La punta es un triángulo isósceles cuyo semiancho es 0.4 de su longitud.
const pointerSlope = 0.4;

/** Indica si la capa se dibuja como conector. */
export function isConnector(item: LayerData) {
  return item.kind === "graphic" && item.style === "connector";
}

/** Identifica las capas que pueden sostener un extremo sin depender de otro conector. */
export function isConnectorTarget(item: LayerData) {
  // Excluir los fondos permite soltar un extremo libre sobre el fondo y evita ciclos entre conectores.
  return item.kind !== "background" && !isConnector(item);
}

/** Devuelve los dos extremos, el grosor en píxeles y sus remates, incluso si el archivo omite los valores iniciales. */
export function connectorSettings(item: LayerData): Required<z.infer<typeof connectorSchema>> {
  const options = item.connector;
  return {
    start: options?.start ?? { x: 0, y: 0.5 },
    end: options?.end ?? { x: 1, y: 0.5 },
    thickness: options?.thickness ?? 4,
    startCap: options?.startCap ?? "none",
    endCap: options?.endCap ?? "arrow",
  };
}

/** Indica si la posición de algún extremo depende de otra capa. */
export function connectorIsAttached(item: LayerData) {
  return isConnector(item) && Boolean(item.connector?.start?.layerId || item.connector?.end?.layerId);
}

/** Gira un desplazamiento alrededor del origen de la capa con el mismo sentido que Konva. */
function rotate({ x, y }: ConnectorPoint, degrees: number): ConnectorPoint {
  const angle = (degrees % 360) * Math.PI / 180;
  return { x: x * Math.cos(angle) - y * Math.sin(angle), y: x * Math.sin(angle) + y * Math.cos(angle) };
}

/** Lleva un punto en píxeles locales a las coordenadas del anuncio. */
function onCanvas(frame: Frame, point: ConnectorPoint): ConnectorPoint {
  const turned = rotate(point, frame.rotation);
  return { x: frame.x + turned.x, y: frame.y + turned.y };
}

/** Convierte píxeles del anuncio a desplazamientos dentro de una caja girada. */
export function connectorLocalPoint(frame: Frame, point: ConnectorPoint): ConnectorPoint {
  return rotate({ x: point.x - frame.x, y: point.y - frame.y }, -frame.rotation);
}

/** Resuelve ambos extremos en píxeles del anuncio, incluyendo el giro y tamaño de sus capas de referencia. */
export function connectorPoints(item: LayerData, layers: ReadonlyMap<string, Frame>, frame: Frame = item) {
  const { start, end } = connectorSettings(item);

  /** Proyecta la proporción del extremo sobre la caja a la que pertenece. */
  function resolve(point: Endpoint) {
    const reference = layers.get(point.layerId ?? "") ?? frame;
    return onCanvas(reference, { x: point.x * reference.width, y: point.y * reference.height });
  }

  return { start: resolve(start), end: resolve(end) };
}

/** Calcula el grosor y el tamaño de los remates, en píxeles del anuncio. */
export function connectorStroke(item: LayerData, { start, end }: ConnectorPoints) {
  const { thickness, startCap, endCap } = connectorSettings(item);
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  const arrows = Number(startCap === "arrow") + Number(endCap === "arrow");
  // Si el tramo es corto, las puntas se achican para caber entre los extremos.
  const pointerLength = Math.min(thickness * 3.5, length / Math.max(1, arrows));
  return { thickness, startCap, endCap, length, pointerLength, pointerWidth: pointerLength * 2 * pointerSlope,
    dotRadius: thickness * 1.25 };
}

/** Mide el trazo completo, incluidos los círculos y las puntas con su contorno. */
export function connectorBounds(item: LayerData, points: ConnectorPoints) {
  const { start, end } = points;
  const { thickness, startCap, endCap, length, pointerLength, pointerWidth, dotRadius } = connectorStroke(item, points);
  const strokeRadius = thickness / 2;
  // El cuerpo tiene extremos redondos. Un punto decorativo usa su propio radio.
  const extents: { point: ConnectorPoint; radius: number }[] = [
    { point: start, radius: startCap === "dot" ? dotRadius : strokeRadius },
    { point: end, radius: endCap === "dot" ? dotRadius : strokeRadius },
  ];
  if (length > 0) {
    const ux = (end.x - start.x) / length, uy = (end.y - start.y) / length;
    // La punta usa uniones en inglete. El contorno exterior se obtiene al desplazar cada lado medio grosor.
    const hypotenuse = Math.hypot(1, pointerSlope);
    const tipReach = strokeRadius * hypotenuse / pointerSlope;
    const baseReach = pointerLength + strokeRadius;
    const halfWidth = pointerWidth / 2 + strokeRadius * (hypotenuse + pointerSlope);
    for (const [point, cap, inward] of [[start, startCap, 1], [end, endCap, -1]] as const) {
      if (cap !== "arrow") continue;
      // La punta exterior se aleja de la línea. Las dos esquinas de su base se acercan al otro extremo.
      const x = point.x + inward * baseReach * ux;
      const y = point.y + inward * baseReach * uy;
      extents.push(
        { point: { x: point.x - inward * tipReach * ux, y: point.y - inward * tipReach * uy }, radius: 0 },
        { point: { x: x - halfWidth * uy, y: y + halfWidth * ux }, radius: 0 },
        { point: { x: x + halfWidth * uy, y: y - halfWidth * ux }, radius: 0 },
      );
    }
  }
  const x = Math.min(...extents.map(({ point, radius }) => point.x - radius));
  const y = Math.min(...extents.map(({ point, radius }) => point.y - radius));
  return { x, y, width: Math.max(...extents.map(({ point, radius }) => point.x + radius)) - x,
    height: Math.max(...extents.map(({ point, radius }) => point.y + radius)) - y };
}

/** Registra un extremo fijo o conserva la posición libre que se dio en píxeles del anuncio. */
export function connectorEndpointPatch(
  item: LayerData, end: ConnectorEnd, point: ConnectorPoint, target?: LayerData,
): Partial<LayerData> {
  if (target) return { connector: { ...item.connector, [end]: { ...point, layerId: target.id } } };

  const settings = connectorSettings(item);
  const next = connectorLocalPoint(item, point);
  const otherEnd = end === "start" ? "end" : "start";
  const other = settings[otherEnd];
  // La caja solo necesita contener los puntos libres. Los puntos fijos conservan la caja de su referencia.
  const prior = other.layerId ? next : { x: other.x * item.width, y: other.y * item.height };
  const left = Math.min(next.x, prior.x), top = Math.min(next.y, prior.y);
  const width = Math.max(1, Math.abs(next.x - prior.x)), height = Math.max(1, Math.abs(next.y - prior.y));
  const origin = onCanvas(item, { x: left, y: top });

  /** Guarda el punto local como proporción de la caja nueva para que escale con su grupo. */
  function fraction(local: ConnectorPoint): Endpoint {
    return { x: (local.x - left) / width, y: (local.y - top) / height };
  }

  return { ...origin, width, height, connector: {
    ...item.connector, [end]: fraction(next), [otherEnd]: other.layerId ? other : fraction(prior),
  } };
}

/** Devuelve la proporción de un punto dentro de una capa y la limita a sus bordes. */
export function connectorFraction(layer: Frame, point: ConnectorPoint) {
  const local = connectorLocalPoint(layer, point);
  // El cálculo inverso puede dejar un borde unos decimales afuera después de girar la capa.
  /** Redondea un residuo en el borde al intervalo del documento. */
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  return { x: clamp(local.x / layer.width), y: clamp(local.y / layer.height) };
}

/** Busca la primera capa visible bajo el punto, desde el frente de la pila hacia el fondo. */
export function connectorTargetAt(layers: readonly LayerData[], point: ConnectorPoint) {
  return layers.findLast((item) => {
    if (!item.visible || !item.opacity || !isConnectorTarget(item)) return false;
    const local = connectorLocalPoint(item, point);
    return local.x >= 0 && local.y >= 0 && local.x <= item.width && local.y <= item.height;
  });
}

/** Convierte en libres los extremos cuyas referencias no se conservan, usando su última posición visible. */
export function detachConnectorEnds(item: LayerData, layers: ReadonlyMap<string, Frame>, keep: ReadonlySet<string>) {
  if (!connectorIsAttached(item)) return item;
  const points = connectorPoints(item, layers);
  let next = item;
  for (const end of ["start", "end"] as const) {
    const id = item.connector?.[end]?.layerId;
    if (id && !keep.has(id)) next = { ...next, ...connectorEndpointPatch(next, end, points[end]) };
  }
  return next;
}

/** Actualiza las claves que siguen los extremos al copiar las capas a un documento o grupo. */
export function remapConnector(item: LayerData, ids: ReadonlyMap<string, string>) {
  const { start, end } = item.connector ?? {};
  if (!connectorIsAttached(item)) return item;
  return { ...item, connector: {
    ...item.connector,
    ...(start?.layerId && { start: { ...start, layerId: ids.get(start.layerId) } }),
    ...(end?.layerId && { end: { ...end, layerId: ids.get(end.layerId) } }),
  } };
}

/** Escala el grosor en píxeles al cambiar el tamaño de todo el diseño o grupo. */
export function scaledConnector(item: LayerData, scale: number) {
  if (!isConnector(item) || scale === 1) return item.connector;
  const thickness = Math.min(connectorThickness.max, Math.max(connectorThickness.min, connectorSettings(item).thickness * scale));
  return { ...item.connector, thickness };
}

/** Conserva la posición de extremos que seguían una capa que cambia a un estilo sin puntos de fijación. */
export function updateConnectorReferences(layers: LayerData[], previous: LayerData, next: LayerData) {
  if (isConnectorTarget(previous) && !isConnectorTarget(next)) {
    const frames = new Map(layers.map((item) => [item.id, item]));
    const keep = new Set(frames.keys());
    keep.delete(previous.id);
    return layers.map((item) => item.id === next.id ? next : detachConnectorEnds(item, frames, keep));
  }
  return layers.map((item) => item.id === next.id ? next : item);
}

/** Limpia los ajustes del conector cuando cambia de estilo y permite editar un solo ajuste a la vez. */
export function patchConnectorStyle(item: LayerData, patch: Partial<LayerData>): LayerData {
  const next = { ...item, ...patch };
  if (isConnector(item) && !isConnector(next) && patch.connector === undefined) delete next.connector;
  if (patch.connector) next.connector = { ...item.connector, ...patch.connector };
  // Al pasar a un patrón, una diagonal o un conector, la sombra corta ya no tiene placa. Se retira sola.
  // Si el cambio pide la sombra en una capa que no la admite, se rechaza para no guardarla en silencio.
  if (next.shapeShadow !== undefined && !acceptsShapeShadow(next)) {
    if (Object.hasOwn(patch, "shapeShadow")) {
      throw Error("Usa la sombra corta en un distintivo o una forma.");
    }
    delete next.shapeShadow;
  }
  return next;
}
