import { z } from "zod";
import type { LayerData } from "./model";
import { acceptsLayerBlend } from "./layerBlend";
import { acceptsShapeShadow } from "./shapeShadow";
import { connectorCornerLimits } from "./connectorCorners";
import {
  computeConnectorBezier, computeConnectorPath, computeConnectorReportPath, pointAlongPathFromEnd,
  type ConnectorCubicBezier, type ConnectorRoute, type ConnectorRouteInput,
} from "./connectorRouting";

export type { ConnectorCubicBezier, ConnectorRoute };

// Los extremos guardan proporciones de su propia caja o de la capa identificada por layerId.
const fraction = z.number().min(0).max(1);
export const connectorGapLimits = { min: 0, max: 200 } as const;
const endpointSchema = z.strictObject({
  x: fraction.describe("Proporción horizontal de la caja, de 0 a 1."),
  y: fraction.describe("Proporción vertical de la caja, de 0 a 1."),
  layerId: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/).optional()
    .describe("Clave de la capa a seguir. Si se omite, usa la caja del conector."),
  auto: z.boolean().optional()
    .describe("Si es true junto a layerId, elige automáticamente el borde de la capa orientado al otro extremo."),
  gap: z.number().min(connectorGapLimits.min).max(connectorGapLimits.max).optional()
    .describe("Separación exterior en píxeles del anuncio respecto al borde de la capa conectada (0 a 200; solo con layerId)."),
});

export const connectorCaps = ["none", "dot", "arrow", "target"] as const;
export const connectorRoutes = ["straight", "elbow", "chamfer", "curve"] as const;
export const connectorDashes = ["solid", "dashed", "dotted"] as const;
export const connectorThickness = { min: 0.25, max: 100 };
export const connectorBendLimits = { min: 0.1, max: 0.9 } as const;
export const connectorCurveLimits = { min: -1, max: 1 } as const;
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
    .describe("Trazado del conector: straight (recto), elbow (codo a 90°), chamfer (tramo inicial + diagonal fija a 45°) o curve (curva Bézier suave).").optional(),
  bend: z.number().min(connectorBendLimits.min).max(connectorBendLimits.max)
    .describe("Posición relativa de 0.1 a 0.9 (0.5 por defecto): en elbow ubica el quiebre a 90°; en chamfer ubica la fracción del tramo sobrante (|dx|-|dy|) antes de la diagonal a 45°; en curve ubica el punto de inflexión o pico del arco.").optional(),
  curve: z.number().min(connectorCurveLimits.min).max(connectorCurveLimits.max)
    .describe("Arqueo de -1 a 1 (0 por defecto) cuando route es curve: 0 traza una curva en S tangente a los puertos; positivo arquea hacia arriba/izquierda y negativo hacia abajo/derecha (ideal para arcos o curvas exponenciales).").optional(),
  dash: z.enum(connectorDashes)
    .describe("Patrón del trazo: solid (continuo, defecto), dashed (guiones) o dotted (punteado).").optional(),
  outlineWidth: z.number().min(connectorOutlineLimits.min).max(connectorOutlineLimits.max)
    .describe("Grosor del borde exterior tipo cómic en píxeles del anuncio (0 lo apaga, máximo 16).").optional(),
  outlineColor: z.string().regex(/^#[0-9a-f]{6}$/i)
    .describe("Color hexadecimal del borde exterior del conector cuando outlineWidth es mayor que 0.").optional(),
  cornerRadius: z.number().min(connectorCornerLimits.min).max(connectorCornerLimits.max)
    .describe("Radio de suavizado en píxeles para los vértices de codos elbow y chamfer (0 = esquina recta, máximo 60).").optional(),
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
    curve: options?.curve ?? 0,
    dash: options?.dash ?? "solid",
    outlineWidth: options?.outlineWidth ?? 0,
    outlineColor: options?.outlineColor ?? defaultConnectorOutlineColor,
    cornerRadius: options?.cornerRadius ?? 0,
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
 * Calcula el vector unitario exterior de un extremo anclado a un borde o esquina de la capa,
 * respetando su giro en grados. Devuelve `null` si el punto es interior (como `center`).
 */
function edgeOutwardNormal(fractionPoint: ConnectorPoint, rotation = 0): ConnectorPoint | null {
  const nx = fractionPoint.x <= 0.01 ? -1 : fractionPoint.x >= 0.99 ? 1 : 0;
  const ny = fractionPoint.y <= 0.01 ? -1 : fractionPoint.y >= 0.99 ? 1 : 0;
  if (!nx && !ny) return null;
  // Normaliza diagonales de esquina (1,1) para que la separación `gap` mida exactamente esos píxeles.
  const length = Math.hypot(nx, ny);
  const local = { x: nx / length, y: ny / length };
  return rotation ? rotate(local, rotation) : local;
}

/**
 * Deduce el eje de salida o entrada (horizontal o vertical) de un punto anclado a un borde de una capa.
 * Considera el giro de la capa en grados; devuelve undefined si el punto está en una esquina o en el interior.
 */
function edgeAxis(fractionPoint: ConnectorPoint, rotation = 0): ConnectorAxis | undefined {
  const onX = fractionPoint.x <= 0.01 || fractionPoint.x >= 0.99;
  const onY = fractionPoint.y <= 0.01 || fractionPoint.y >= 0.99;
  // Si el punto está en una esquina exacta o en el interior (como center), no impone un eje único.
  if (onX === onY) return undefined;
  const world = edgeOutwardNormal(fractionPoint, rotation)!;
  return Math.abs(world.x) >= Math.abs(world.y) ? "horizontal" : "vertical";
}

/**
 * Resuelve ambos extremos en píxeles del anuncio, incluyendo giro, tamaño, eje de puerto,
 * borde automático (`auto: true`) y separación exterior (`gap`) respecto a sus capas de referencia.
 * `override` permite previsualizar un extremo arrastrado mientras el otro actualiza su posición en vivo.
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

  /** Resuelve la posición final en el lienzo, aplicando la separación `gap` hacia afuera del borde conectado. */
  function resolveFinal(point: Endpoint, key: ConnectorEnd, base: ConnectorPoint, other: ConnectorPoint) {
    if (override?.end === key) return { point: override.point, axis: undefined };
    const reference = point.layerId ? layers.get(point.layerId) : undefined;
    if (!reference) return { point: base, axis: undefined };
    const frac = point.auto ? autoEdgeFraction(reference, other) : { x: point.x, y: point.y };
    const anchorPoint = point.auto
      ? onCanvas(reference, { x: frac.x * reference.width, y: frac.y * reference.height })
      : base;
    let resolved = anchorPoint;
    if (point.gap && point.gap > 0) {
      // En un borde o esquina desplaza según la normal exterior; en un punto interior avanza hacia el otro extremo.
      let normal = edgeOutwardNormal(frac, reference.rotation);
      if (!normal) {
        const dx = other.x - anchorPoint.x;
        const dy = other.y - anchorPoint.y;
        const distance = Math.hypot(dx, dy);
        if (distance > 0.5) normal = { x: dx / distance, y: dy / distance };
      }
      if (normal) {
        resolved = { x: anchorPoint.x + normal.x * point.gap, y: anchorPoint.y + normal.y * point.gap };
      }
    }
    return { point: resolved, axis: edgeAxis(frac, reference.rotation) };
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

/** Prepara las opciones de trazado y los ejes inferidos de puertos fijos para delegar a `connectorRouting`. */
function routeInputFor(item: LayerData, points: ConnectorPoints): ConnectorRouteInput {
  const { route, bend, curve, start: startConfig, end: endConfig } = connectorSettings(item);
  // Si no llegaron ejes precalculados (por ejemplo en llamadas directas), se infieren de puertos fijos sin giro.
  const startAxis = points.axes?.start ?? (startConfig.layerId && !startConfig.auto ? edgeAxis(startConfig) : undefined);
  const endAxis = points.axes?.end ?? (endConfig.layerId && !endConfig.auto ? edgeAxis(endConfig) : undefined);
  return { route, bend, curve, startAxis, endAxis };
}

/**
 * Calcula los puntos de control Bézier cúbicos cuando el conector usa `route: "curve"`.
 * Devuelve `null` si la ruta no es curva o el trazo quedó degenerado.
 */
export function connectorBezier(item: LayerData, points: ConnectorPoints): ConnectorCubicBezier | null {
  return computeConnectorBezier(routeInputFor(item, points), points);
}

/**
 * Calcula la secuencia completa de vértices del conector en píxeles del anuncio.
 * straight une ambos extremos directo; elbow quiebra a 90° respetando puertos conectados;
 * chamfer usa un tramo a 45° más tramos rectos; curve muestrea una Bézier cúbica suave.
 */
export function connectorPathPoints(item: LayerData, points: ConnectorPoints): ConnectorPoint[] {
  return computeConnectorPath(routeInputFor(item, points), points);
}

/**
 * Devuelve la trayectoria resumida (`points` y, si es `curve`, `controlPoints`) para `qroma_medir`,
 * de modo que cualquier cliente pueda auditar por dónde pasa la línea sin adivinar quiebres ni arcos.
 */
export function connectorReportPath(item: LayerData, points: ConnectorPoints) {
  return computeConnectorReportPath(routeInputFor(item, points), points);
}

/** Calcula el grosor, el borde exterior y el tamaño de los remates, en píxeles del anuncio. */
export function connectorStroke(item: LayerData, points: ConnectorPoints) {
  const { thickness, startCap, endCap, route, dash, outlineWidth, outlineColor } = connectorSettings(item);
  const path = connectorPathPoints(item, points);
  const segmentLengths: number[] = [];
  let length = 0;
  for (let i = 1; i < path.length; i++) {
    const seg = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    segmentLengths.push(seg);
    length += seg;
  }
  const arrows = Number(startCap === "arrow") + Number(endCap === "arrow");
  // En trazos con codo real (elbow/chamfer), las puntas no deben rebasar el primer o último tramo recto.
  // En curvas muestreadas (curve) los segmentos son pequeños pasos de la Bézier, así que la punta usa el largo total.
  let maxEndReach = length / Math.max(1, arrows);
  if ((route === "elbow" || route === "chamfer") && path.length > 2) {
    if (startCap === "arrow") maxEndReach = Math.min(maxEndReach, segmentLengths[0] ?? 0);
    if (endCap === "arrow") maxEndReach = Math.min(maxEndReach, segmentLengths[segmentLengths.length - 1] ?? 0);
  }
  const pointerLength = Math.min(thickness * 3.5, maxEndReach);
  return {
    thickness, startCap, endCap, route, dash, outlineWidth, outlineColor,
    length, pointerLength, pointerWidth: pointerLength * 2 * pointerSlope,
    dotRadius: thickness * 1.25,
  };
}

/** Radio del anillo exterior (sin contorno) y del borde total de un remate `target` en píxeles del anuncio. */
export function targetCapRadii(dotRadius: number, thickness: number, outlineWidth = 0) {
  const ringRadius = dotRadius * 1.9;
  const ringStroke = Math.max(1.5, thickness * 0.55);
  const outerRadius = ringRadius + ringStroke / 2 + Math.max(0, outlineWidth);
  return { ringRadius, ringStroke, outerRadius, innerDotRadius: Math.max(1.5, dotRadius * 0.65) };
}

/** Mide el trazo completo, incluidos los quiebres, las curvas, los círculos, las miras técnicas, las puntas y su borde exterior opcional. */
export function connectorBounds(item: LayerData, points: ConnectorPoints) {
  const path = connectorPathPoints(item, points);
  const start = path[0];
  const end = path[path.length - 1];
  const { thickness, startCap, endCap, route, outlineWidth, pointerLength, pointerWidth, dotRadius } = connectorStroke(item, points);
  const strokeRadius = thickness / 2 + outlineWidth;
  // Un remate `target` sobresale más que `dot` porque incluye el anillo exterior y su contorno opcional.
  const endRadius = (cap: (typeof connectorCaps)[number]) => cap === "target"
    ? targetCapRadii(dotRadius, thickness, outlineWidth).outerRadius
    : cap === "dot" ? dotRadius + outlineWidth : strokeRadius;
  // Todos los vértices intermedios aportan el radio del trazo (más el borde exterior) a la caja envolvente.
  const extents: { point: ConnectorPoint; radius: number }[] = path.map((point, index) => ({
    point,
    radius: index === 0 ? endRadius(startCap) : index === path.length - 1 ? endRadius(endCap) : strokeRadius,
  }));
  const hypotenuse = Math.hypot(1, pointerSlope);
  const tipReach = strokeRadius * hypotenuse / pointerSlope;
  const baseReach = pointerLength + strokeRadius;
  const halfWidth = pointerWidth / 2 + strokeRadius * (hypotenuse + pointerSlope);
  // En curvas muestreadas, orientamos la punta con el punto situado a `pointerLength` sobre la propia curva.
  const startRef = route === "curve" ? pointAlongPathFromEnd(path, true, pointerLength) : path[1];
  const endRef = route === "curve" ? pointAlongPathFromEnd(path, false, pointerLength) : path[path.length - 2];
  const arrowEnds = [
    { tip: start, next: startRef, cap: startCap },
    { tip: end, next: endRef, cap: endCap },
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

/**
 * Registra un extremo fijo (con puerto manual, borde automático y separación `gap` opcional en píxeles)
 * o conserva una posición libre en píxeles. Si `gap` se omite al actualizar un extremo fijo, conserva la separación previa.
 */
export function connectorEndpointPatch(
  item: LayerData, end: ConnectorEnd, point: ConnectorPoint, target?: LayerData, auto = false, gap?: number,
): Partial<LayerData> {
  if (target) {
    const nextGap = gap !== undefined ? gap : item.connector?.[end]?.gap;
    const clampedGap = nextGap && nextGap > 0
      ? Math.min(connectorGapLimits.max, Math.round(nextGap * 10) / 10)
      : undefined;
    return { connector: {
      ...item.connector,
      [end]: {
        x: point.x, y: point.y, layerId: target.id,
        ...(auto && { auto: true }), ...(clampedGap !== undefined && { gap: clampedGap }),
      },
    } };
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

/** Escala grosor, borde exterior y separaciones `gap` en píxeles al cambiar el tamaño del diseño o grupo. */
export function scaledConnector(item: LayerData, scale: number) {
  if (!isConnector(item) || scale === 1) return item.connector;
  const settings = connectorSettings(item);
  const thickness = Math.min(connectorThickness.max, Math.max(connectorThickness.min, settings.thickness * scale));
  const outlineWidth = settings.outlineWidth > 0
    ? Math.min(connectorOutlineLimits.max, Math.max(0.1, Math.round(settings.outlineWidth * scale * 10) / 10))
    : undefined;
  const cornerRadius = settings.cornerRadius > 0
    ? Math.min(connectorCornerLimits.max, Math.max(0, Math.round(settings.cornerRadius * scale * 10) / 10))
    : undefined;
  /** Escala la separación exterior del extremo en píxeles respetando los límites del documento v1. */
  const scaleGap = (endpoint: Endpoint | undefined) => endpoint?.gap
    ? { ...endpoint, gap: Math.min(connectorGapLimits.max, Math.max(0.1, Math.round(endpoint.gap * scale * 10) / 10)) }
    : undefined;
  const start = scaleGap(item.connector?.start);
  const end = scaleGap(item.connector?.end);
  return {
    ...item.connector,
    ...(start && { start }),
    ...(end && { end }),
    thickness,
    ...(outlineWidth !== undefined && { outlineWidth }),
    ...(cornerRadius !== undefined && { cornerRadius }),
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
      throw Error("Usa la sombra corta en una foto, un distintivo o una forma.");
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
