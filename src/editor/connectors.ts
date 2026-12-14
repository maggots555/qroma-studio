import { z } from "zod";
import type { LayerData } from "./model";
import { acceptsLayerBlend } from "./layerBlend";
import { acceptsShapeShadow } from "./shapeShadow";

// Los extremos guardan proporciones de su propia caja o de la capa identificada por layerId.
const fraction = z.number().min(0).max(1);
const endpointSchema = z.strictObject({
  x: fraction.describe("Proporción horizontal de la caja, de 0 a 1."),
  y: fraction.describe("Proporción vertical de la caja, de 0 a 1."),
  layerId: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/).optional()
    .describe("Clave de la capa a seguir. Si se omite, usa la caja del conector."),
  auto: z.boolean().optional()
    .describe("Si es true junto a layerId, elige automáticamente el borde de la capa orientado al otro extremo."),
});

export const connectorCaps = ["none", "dot", "arrow"] as const;
export const connectorRoutes = ["straight", "elbow", "chamfer"] as const;
export const connectorDashes = ["solid", "dashed", "dotted"] as const;
export const connectorThickness = { min: 0.25, max: 100 };
export const connectorBendLimits = { min: 0.1, max: 0.9 } as const;
export const connectorOutlineLimits = { min: 0, max: 16 } as const;
export const defaultConnectorOutlineColor = "#0f172a";
export const connectorSchema = z.strictObject({
  start: endpointSchema.optional(),
  end: endpointSchema.optional(),
  thickness: z.number().min(connectorThickness.min).max(connectorThickness.max)
    .describe("Grosor del trazo en píxeles del anuncio.").optional(),
  startCap: z.enum(connectorCaps).optional(),
  endCap: z.enum(connectorCaps).optional(),
  route: z.enum(connectorRoutes)
    .describe("Trazado del conector: straight (recto), elbow (codo a 90°) o chamfer (codo técnico a 45°).").optional(),
  bend: z.number().min(connectorBendLimits.min).max(connectorBendLimits.max)
    .describe("Posición relativa del quiebre de 0.1 a 0.9 (0.5 por defecto) cuando route es elbow o chamfer.").optional(),
  dash: z.enum(connectorDashes)
    .describe("Patrón del trazo: solid (continuo, defecto), dashed (guiones) o dotted (punteado).").optional(),
  outlineWidth: z.number().min(connectorOutlineLimits.min).max(connectorOutlineLimits.max)
    .describe("Grosor del borde exterior tipo cómic en píxeles del anuncio (0 lo apaga, máximo 16).").optional(),
  outlineColor: z.string().regex(/^#[0-9a-f]{6}$/i)
    .describe("Color hexadecimal del borde exterior del conector cuando outlineWidth es mayor que 0.").optional(),
});

export type ConnectorDash = (typeof connectorDashes)[number];

export type ConnectorEnd = "start" | "end";
export type ConnectorAxis = "horizontal" | "vertical";
export type ConnectorPoint = { x: number; y: number };
export type ConnectorPoints = Record<ConnectorEnd, ConnectorPoint> & {
  axes?: Partial<Record<ConnectorEnd, ConnectorAxis>>;
};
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

/** Devuelve los dos extremos, el grosor, los remates, el trazado y el estilo, incluso si el archivo omite valores iniciales. */
export function connectorSettings(item: LayerData): Required<z.infer<typeof connectorSchema>> {
  const options = item.connector;
  return {
    start: options?.start ?? { x: 0, y: 0.5 },
    end: options?.end ?? { x: 1, y: 0.5 },
    thickness: options?.thickness ?? 4,
    startCap: options?.startCap ?? "none",
    endCap: options?.endCap ?? "arrow",
    route: options?.route ?? "straight",
    bend: options?.bend ?? 0.5,
    dash: options?.dash ?? "solid",
    outlineWidth: options?.outlineWidth ?? 0,
    outlineColor: options?.outlineColor ?? defaultConnectorOutlineColor,
  };
}

/**
 * Calcula el patrón `dash` de Konva en píxeles del anuncio según el grosor y el borde exterior.
 * Deja suficiente separación para que los guiones y puntos no se peguen cuando el borde cómic está activo.
 */
export function connectorDashArray(dash: ConnectorDash, thickness: number, outlineWidth = 0): number[] | undefined {
  if (dash === "solid") return undefined;
  const pad = Math.max(0, outlineWidth) * 2;
  if (dash === "dashed") {
    return [Math.max(thickness * 2.4, 6), Math.max(thickness * 1.6, pad + thickness * 1.2)];
  }
  // Un segmento mínimo con lineCap="round" pinta puntos circulares uniformes con hueco suficiente para su contorno.
  return [0.01, Math.max(thickness * 1.9, thickness + pad + Math.max(3, thickness * 0.7))];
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

/**
 * Elige la proporción (0 a 1) del punto medio del borde de `frame` orientado hacia `towards`.
 * Normaliza por semiancho y semialto para que viñetas anchas o altas salgan por el borde más natural.
 */
export function autoEdgeFraction(frame: Frame, towards: ConnectorPoint): ConnectorPoint {
  const local = connectorLocalPoint(frame, towards);
  const halfW = Math.max(1, frame.width / 2);
  const halfH = Math.max(1, frame.height / 2);
  const nx = (local.x - halfW) / halfW;
  const ny = (local.y - halfH) / halfH;
  if (Math.abs(nx) >= Math.abs(ny)) {
    return nx >= 0 ? { x: 1, y: 0.5 } : { x: 0, y: 0.5 };
  }
  return ny >= 0 ? { x: 0.5, y: 1 } : { x: 0.5, y: 0 };
}

/**
 * Deduce el eje de salida o entrada (horizontal o vertical) de un punto anclado a un borde de una capa.
 * Considera el giro de la capa en grados; devuelve undefined si el punto está en una esquina o en el interior.
 */
function edgeAxis(fractionPoint: ConnectorPoint, rotation = 0): ConnectorAxis | undefined {
  const onHorizontalEdge = fractionPoint.x <= 0.01 || fractionPoint.x >= 0.99;
  const onVerticalEdge = fractionPoint.y <= 0.01 || fractionPoint.y >= 0.99;
  // Si el punto está en una esquina exacta o en el interior (como center), no impone un eje único.
  if (onHorizontalEdge === onVerticalEdge) return undefined;
  const localNormal: ConnectorPoint = onHorizontalEdge
    ? { x: fractionPoint.x <= 0.01 ? -1 : 1, y: 0 }
    : { x: 0, y: fractionPoint.y <= 0.01 ? -1 : 1 };
  const worldNormal = rotation ? rotate(localNormal, rotation) : localNormal;
  return Math.abs(worldNormal.x) >= Math.abs(worldNormal.y) ? "horizontal" : "vertical";
}

/**
 * Resuelve ambos extremos en píxeles del anuncio, incluyendo el giro, tamaño, eje de puerto y borde automático
 * (`auto: true`) de sus capas de referencia. `override` permite previsualizar un extremo arrastrado mientras
 * el otro en modo automático gira en tiempo real hacia el puntero.
 */
export function connectorPoints(
  item: LayerData,
  layers: ReadonlyMap<string, Frame>,
  frame: Frame = item,
  override?: { end: ConnectorEnd; point: ConnectorPoint },
): ConnectorPoints {
  const { start, end } = connectorSettings(item);

  /** Proyecta la proporción del extremo (o el centro si está en modo automático) sobre su caja. */
  function resolveBase(point: Endpoint, key: ConnectorEnd) {
    if (override?.end === key) return override.point;
    const reference = layers.get(point.layerId ?? "") ?? frame;
    if (point.auto && point.layerId && layers.has(point.layerId)) {
      return onCanvas(reference, { x: reference.width / 2, y: reference.height / 2 });
    }
    return onCanvas(reference, { x: point.x * reference.width, y: point.y * reference.height });
  }

  /** Resuelve la posición final en el lienzo y el eje perpendicular al borde de la capa conectada. */
  function resolveFinal(point: Endpoint, key: ConnectorEnd, base: ConnectorPoint, other: ConnectorPoint) {
    if (override?.end === key) return { point: override.point, axis: undefined };
    const reference = point.layerId ? layers.get(point.layerId) : undefined;
    if (!reference) return { point: base, axis: undefined };
    const frac = point.auto ? autoEdgeFraction(reference, other) : { x: point.x, y: point.y };
    return {
      point: point.auto ? onCanvas(reference, { x: frac.x * reference.width, y: frac.y * reference.height }) : base,
      axis: edgeAxis(frac, reference.rotation),
    };
  }

  const baseStart = resolveBase(start, "start");
  const baseEnd = resolveBase(end, "end");
  const finalStart = resolveFinal(start, "start", baseStart, baseEnd);
  const finalEnd = resolveFinal(end, "end", baseEnd, baseStart);
  const axes: Partial<Record<ConnectorEnd, ConnectorAxis>> = {};
  if (finalStart.axis) axes.start = finalStart.axis;
  if (finalEnd.axis) axes.end = finalEnd.axis;
  return {
    start: finalStart.point,
    end: finalEnd.point,
    ...(axes.start || axes.end ? { axes } : {}),
  };
}

/**
 * Calcula la secuencia completa de vértices del conector en píxeles del anuncio.
 * straight une ambos extremos directo; elbow quiebra en ángulo recto respetando la dirección de los puertos
 * conectados (left/right salen en horizontal, top/bottom en vertical); chamfer usa un tramo a 45° más tramos rectos.
 */
export function connectorPathPoints(item: LayerData, { start, end, axes }: ConnectorPoints): ConnectorPoint[] {
  const { route, bend, start: startConfig, end: endConfig } = connectorSettings(item);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  // Si el trazo es recto o los extremos ya están alineados en un eje, no hace falta agregar vértices intermedios.
  if (route === "straight" || adx < 0.5 || ady < 0.5) return [start, end];

  let raw: ConnectorPoint[];
  if (route === "elbow") {
    // Si no llegaron ejes precalculados (por ejemplo, en llamadas directas), se infieren de puertos fijos sin giro.
    const startAxis = axes?.start ?? (startConfig.layerId && !startConfig.auto ? edgeAxis(startConfig) : undefined);
    const endAxis = axes?.end ?? (endConfig.layerId && !endConfig.auto ? edgeAxis(endConfig) : undefined);
    if (startAxis === "horizontal" && endAxis === "vertical") {
      // Un extremo sale en horizontal y el otro entra en vertical: una esquina limpia en L.
      raw = [start, { x: end.x, y: start.y }, end];
    } else if (startAxis === "vertical" && endAxis === "horizontal") {
      raw = [start, { x: start.x, y: end.y }, end];
    } else {
      // Si algún puerto define eje, se respeta; si ambos son libres o centrados, decide la mayor distancia.
      const horizontalFirst = startAxis === "horizontal" || endAxis === "horizontal"
        ? true
        : startAxis === "vertical" || endAxis === "vertical"
          ? false
          : adx >= ady;
      if (horizontalFirst) {
        const midX = start.x + dx * bend;
        raw = [start, { x: midX, y: start.y }, { x: midX, y: end.y }, end];
      } else {
        const midY = start.y + dy * bend;
        raw = [start, { x: start.x, y: midY }, { x: end.x, y: midY }, end];
      }
    }
  } else if (adx >= ady) {
    // Recorre primero una fracción del tramo horizontal sobrante y luego gira exactamente 45° hacia end.y.
    const diagX = Math.sign(dx) * ady;
    const leadX = Math.sign(dx) * (adx - ady) * bend;
    raw = [start, { x: start.x + leadX, y: start.y }, { x: start.x + leadX + diagX, y: end.y }, end];
  } else {
    const diagY = Math.sign(dy) * adx;
    const leadY = Math.sign(dy) * (ady - adx) * bend;
    raw = [start, { x: start.x, y: start.y + leadY }, { x: end.x, y: start.y + leadY + diagY }, end];
  }

  // Elimina vértices superpuestos cuando bend está muy cerca de un extremo para no deformar la orientación de flechas.
  const deduped: ConnectorPoint[] = [raw[0]];
  for (let i = 1; i < raw.length; i++) {
    const prev = deduped[deduped.length - 1];
    if (Math.hypot(raw[i].x - prev.x, raw[i].y - prev.y) >= 0.5 || i === raw.length - 1) {
      deduped.push(raw[i]);
    }
  }
  return deduped;
}

/** Calcula el grosor, el borde exterior y el tamaño de los remates, en píxeles del anuncio. */
export function connectorStroke(item: LayerData, points: ConnectorPoints) {
  const { thickness, startCap, endCap, dash, outlineWidth, outlineColor } = connectorSettings(item);
  const path = connectorPathPoints(item, points);
  const segmentLengths: number[] = [];
  let length = 0;
  for (let i = 1; i < path.length; i++) {
    const seg = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    segmentLengths.push(seg);
    length += seg;
  }
  const arrows = Number(startCap === "arrow") + Number(endCap === "arrow");
  // En trazos con codo, las puntas tampoco deben rebasar el primer o último segmento conectado a su extremo.
  let maxEndReach = length / Math.max(1, arrows);
  if (path.length > 2) {
    if (startCap === "arrow") maxEndReach = Math.min(maxEndReach, segmentLengths[0] ?? 0);
    if (endCap === "arrow") maxEndReach = Math.min(maxEndReach, segmentLengths[segmentLengths.length - 1] ?? 0);
  }
  const pointerLength = Math.min(thickness * 3.5, maxEndReach);
  return {
    thickness, startCap, endCap, dash, outlineWidth, outlineColor,
    length, pointerLength, pointerWidth: pointerLength * 2 * pointerSlope,
    dotRadius: thickness * 1.25,
  };
}

/** Mide el trazo completo, incluidos los quiebres, los círculos, las puntas y su borde exterior opcional. */
export function connectorBounds(item: LayerData, points: ConnectorPoints) {
  const path = connectorPathPoints(item, points);
  const start = path[0];
  const end = path[path.length - 1];
  const { thickness, startCap, endCap, outlineWidth, pointerLength, pointerWidth, dotRadius } = connectorStroke(item, points);
  const strokeRadius = thickness / 2 + outlineWidth;
  // Todos los vértices intermedios aportan el radio del trazo (más el borde exterior) a la caja envolvente.
  const extents: { point: ConnectorPoint; radius: number }[] = path.map((point, index) => ({
    point,
    radius: index === 0 && startCap === "dot" ? dotRadius + outlineWidth
      : index === path.length - 1 && endCap === "dot" ? dotRadius + outlineWidth : strokeRadius,
  }));
  const hypotenuse = Math.hypot(1, pointerSlope);
  const tipReach = strokeRadius * hypotenuse / pointerSlope;
  const baseReach = pointerLength + strokeRadius;
  const halfWidth = pointerWidth / 2 + strokeRadius * (hypotenuse + pointerSlope);
  const arrowEnds = [
    { tip: start, next: path[1], cap: startCap },
    { tip: end, next: path[path.length - 2], cap: endCap },
  ] as const;
  for (const { tip, next, cap } of arrowEnds) {
    if (cap !== "arrow" || !next) continue;
    const segLen = Math.hypot(next.x - tip.x, next.y - tip.y);
    if (!(segLen > 0)) continue;
    // El vector unitario (ux, uy) apunta desde la punta hacia adentro del segmento conectado.
    const ux = (next.x - tip.x) / segLen;
    const uy = (next.y - tip.y) / segLen;
    const x = tip.x + baseReach * ux;
    const y = tip.y + baseReach * uy;
    extents.push(
      { point: { x: tip.x - tipReach * ux, y: tip.y - tipReach * uy }, radius: 0 },
      { point: { x: x - halfWidth * uy, y: y + halfWidth * ux }, radius: 0 },
      { point: { x: x + halfWidth * uy, y: y - halfWidth * ux }, radius: 0 },
    );
  }
  const x = Math.min(...extents.map(({ point, radius }) => point.x - radius));
  const y = Math.min(...extents.map(({ point, radius }) => point.y - radius));
  return { x, y, width: Math.max(...extents.map(({ point, radius }) => point.x + radius)) - x,
    height: Math.max(...extents.map(({ point, radius }) => point.y + radius)) - y };
}

/** Registra un extremo fijo (con puerto manual o borde automático) o conserva una posición libre en píxeles. */
export function connectorEndpointPatch(
  item: LayerData, end: ConnectorEnd, point: ConnectorPoint, target?: LayerData, auto = false,
): Partial<LayerData> {
  if (target) {
    return {
      connector: {
        ...item.connector,
        [end]: { x: point.x, y: point.y, layerId: target.id, ...(auto && { auto: true }) },
      },
    };
  }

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

/** Escala el grosor y el borde exterior en píxeles al cambiar el tamaño de todo el diseño o grupo. */
export function scaledConnector(item: LayerData, scale: number) {
  if (!isConnector(item) || scale === 1) return item.connector;
  const settings = connectorSettings(item);
  const thickness = Math.min(connectorThickness.max, Math.max(connectorThickness.min, settings.thickness * scale));
  const outlineWidth = settings.outlineWidth > 0
    ? Math.min(connectorOutlineLimits.max, Math.max(0.1, Math.round(settings.outlineWidth * scale * 10) / 10))
    : undefined;
  return {
    ...item.connector,
    thickness,
    ...(outlineWidth !== undefined && { outlineWidth }),
  };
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
  // Normal no se guarda: el campo ausente es el dibujo de siempre. El fondo no puede mezclarse.
  if (Object.hasOwn(patch, "blend") && patch.blend === undefined) delete next.blend;
  if (next.blend !== undefined && !acceptsLayerBlend(next)) {
    if (Object.hasOwn(patch, "blend")) {
      throw Error("Usa la mezcla en una capa que no sea el fondo.");
    }
    delete next.blend;
  }
  return next;
}
