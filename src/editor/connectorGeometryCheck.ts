import {
  connectorPathPoints,
  connectorPoints,
  connectorSettings,
  isConnector,
  type ConnectorPoint,
} from "./connectors";
import { trimPolylineFromEnd } from "./connectorRouting";
import { techDesignOf } from "./designs";
import { dimensionLineLabelBounds, isDimensionLine } from "./dimensionLineGeometry";
import { layerBounds, type Bounds } from "./layerLayout";
import type { LayerData } from "./model";
import { isDecorativeText } from "./textDecorative";

/**
 * Geometría 2D pura para medir cruces, penetración y despeje libre de la trayectoria real de un conector
 * contra cajas vecinas (`obstacle`) y contra sus propias capas de anclaje (`endpoint`).
 *
 * Usa intersección exacta segmento-rectángulo (Liang-Barsky) sobre la polilínea real (`straight`, `elbow`,
 * `chamfer` y la Bézier muestreada de `curve`) sin depender de DOM ni Konva.
 */

// Penetración mínima en píxeles para distinguir un cruce real de un contacto superficial en el borde.
export const connectorMinPenetrationPx = 4;
// Descarta fondos o tramas que cubren más del 60 % del lienzo para no confundirlos con obstáculos.
const maxObstacleCanvasAreaRatio = 0.6;
// Tope práctico de despeje premiado por el optimizador (por encima de 36 px prioriza trayectorias cortas).
export const connectorMaxRewardedClearancePx = 36;

/** Vista mínima de una capa ya medida (con `opaqueBounds` y `text.bounds` si existen). */
export type MeasuredConnectorLayer = {
  index: number;
  name: string;
  kind: LayerData["kind"];
  bounds: Bounds;
  opaqueBounds?: Bounds;
  text?: { bounds: Bounds | null };
};

/** Caja evaluable contra la trayectoria de un conector, marcando si es obstáculo ajeno o extremo propio. */
export type ConnectorObstacleBox = {
  id: string;
  index: number;
  name: string;
  box: Bounds;
  relation: "obstacle" | "endpoint";
};

/** Resultado geométrico de evaluar una trayectoria de conector contra las cajas del documento. */
export type ConnectorPathEvaluation = {
  crossings: Array<{ obstacle: ConnectorObstacleBox; penetrationPx: number }>;
  totalPenetration: number;
  minClearancePx: number;
  length: number;
};

/** Distancia mínima de un punto `p` al segmento `a -> b`. */
function pointToSegmentDistance(p: ConnectorPoint, a: ConnectorPoint, b: ConnectorPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Distancia mínima de un punto `p` al rectángulo `box` (0 si el punto cae dentro). */
function pointToBoxDistance(p: ConnectorPoint, box: Bounds): number {
  const dx = p.x < box.x ? box.x - p.x : p.x > box.x + box.width ? p.x - (box.x + box.width) : 0;
  const dy = p.y < box.y ? box.y - p.y : p.y > box.y + box.height ? p.y - (box.y + box.height) : 0;
  return Math.hypot(dx, dy);
}

/**
 * Intersección exacta segmento-rectángulo (Liang-Barsky) para el segmento `a -> b` contra `box`.
 * Devuelve `{ t0, t1 }` si hay intersección (parámetros de 0 a 1) o `null` si no se tocan.
 */
function clipSegmentToBox(a: ConnectorPoint, b: ConnectorPoint, box: Bounds): { t0: number; t1: number } | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const checks: Array<[number, number]> = [
    [-dx, a.x - box.x],
    [dx, box.x + box.width - a.x],
    [-dy, a.y - box.y],
    [dy, box.y + box.height - a.y],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) <= 1e-9) {
      if (q < 0) return null;
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return null;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return null;
      if (r < t1) t1 = r;
    }
  }
  return t0 <= t1 ? { t0, t1 } : null;
}

/**
 * Mide la penetración máxima y el despeje mínimo de un segmento `a -> b` respecto a `box`
 * considerando el radio efectivo `radius` del trazo del conector (`thickness / 2 + outlineWidth`).
 */
export function segmentBoxMetrics(
  a: ConnectorPoint,
  b: ConnectorPoint,
  box: Bounds,
  radius: number,
): { penetrationPx: number; clearancePx: number } {
  const expanded: Bounds = {
    x: box.x - radius,
    y: box.y - radius,
    width: box.width + radius * 2,
    height: box.height + radius * 2,
  };
  const hit = clipSegmentToBox(a, b, expanded);
  if (hit) {
    // Evalúa los extremos y el punto medio del tramo interior para medir la profundidad real dentro de la caja.
    const samples = [hit.t0, (hit.t0 + hit.t1) / 2, hit.t1];
    let maxDepth = 0;
    for (const t of samples) {
      const px = a.x + (b.x - a.x) * t;
      const py = a.y + (b.y - a.y) * t;
      const depth = Math.min(
        px - expanded.x,
        expanded.x + expanded.width - px,
        py - expanded.y,
        expanded.y + expanded.height - py,
      );
      if (depth > maxDepth) maxDepth = depth;
    }
    return { penetrationPx: Math.max(0, maxDepth), clearancePx: 0 };
  }

  // Sin intersección: la distancia mínima ocurre en un extremo del segmento o en una esquina del rectángulo.
  const corners: ConnectorPoint[] = [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y },
    { x: box.x, y: box.y + box.height },
    { x: box.x + box.width, y: box.y + box.height },
  ];
  let rawDistance = Math.min(pointToBoxDistance(a, box), pointToBoxDistance(b, box));
  for (const corner of corners) {
    const d = pointToSegmentDistance(corner, a, b);
    if (d < rawDistance) rawDistance = d;
  }
  return { penetrationPx: 0, clearancePx: Math.max(0, rawDistance - radius) };
}

/** Comprueba si el punto `p` cae dentro de `box` (con un margen opcional negativo o positivo en píxeles). */
function pointInsideBox(p: ConnectorPoint, box: Bounds, inset = 0): boolean {
  return (
    p.x >= box.x + inset &&
    p.x <= box.x + box.width - inset &&
    p.y >= box.y + inset &&
    p.y <= box.y + box.height - inset
  );
}

/**
 * Determina si una trayectoria de conector usa `box` como destino de llamada libre (callout)
 * en lugar de atravesarla como obstáculo intermedio: el extremo libre cae dentro de `box`,
 * el otro extremo queda fuera y, una vez que la polilínea entra en `box`, no vuelve a salir por otro lado.
 */
function isFreeCalloutTarget(
  path: readonly ConnectorPoint[],
  box: Bounds,
  startAttached: boolean,
  endAttached: boolean,
): boolean {
  if (path.length < 2) return false;
  const start = path[0];
  const end = path[path.length - 1];
  const startIn = !startAttached && pointInsideBox(start, box);
  const endIn = !endAttached && pointInsideBox(end, box);
  // Solo aplica cuando exactamente un extremo libre termina dentro de la caja (callout apuntando al interior).
  if (startIn === endIn) return false;
  // Si el extremo opuesto (aunque esté conectado) también cae dentro de la misma caja, no es un callout desde afuera.
  if (startIn && pointInsideBox(end, box)) return false;
  if (endIn && pointInsideBox(start, box)) return false;

  // Recorre los segmentos desde el extremo exterior hacia el extremo interior y comprueba que solo entra una vez.
  const ordered = endIn ? path : [...path].reverse();
  let entered = false;
  for (let i = 1; i < ordered.length; i += 1) {
    const a = ordered[i - 1];
    const b = ordered[i];
    const hit = clipSegmentToBox(a, b, box);
    if (!hit) {
      if (entered) return false;
      continue;
    }
    if (!entered) {
      entered = true;
      // Si el tramo entra y vuelve a salir antes del final del segmento, cruzó de lado a lado.
      if (hit.t1 < 1 - 1e-4) return false;
    } else if (hit.t0 > 1e-4 || hit.t1 < 1 - 1e-4) {
      return false;
    }
  }
  return entered;
}

/** Indica si una capa gráfica es una trama, textura técnica o atmósfera de fondo que no bloquea conectores. */
function isTransparentBackdropGraphic(entry: LayerData): boolean {
  if (entry.kind !== "graphic" || entry.assetId) return false;
  if (techDesignOf(entry.style)) return true;
  return entry.style === "spotlight" || entry.style === "speedLines";
}

/** Indica si el centro de `inner` vive dentro de `host` y su tamaño no excede significativamente al de `host`. */
function isChildOfBox(inner: Bounds, host: Bounds): boolean {
  if (inner.width > host.width * 1.1 || inner.height > host.height * 1.1) return false;
  const cx = inner.x + inner.width / 2;
  const cy = inner.y + inner.height / 2;
  return cx >= host.x && cx <= host.x + host.width && cy >= host.y && cy <= host.y + host.height;
}

/**
 * Indica si un extremo conectado está anclado a un punto interior de su capa (callout/llamada),
 * en lugar de salir desde un borde exterior o en modo `auto`.
 * Un punto interior se mantiene fijo al optimizar rutas para no despegar la flecha del detalle señalado.
 */
export function isInteriorEndpoint(endpoint: { x: number; y: number; layerId?: string; auto?: boolean }): boolean {
  if (!endpoint.layerId || endpoint.auto) return false;
  return endpoint.x > 0.01 && endpoint.x < 0.99 && endpoint.y > 0.01 && endpoint.y < 0.99;
}

/** Indica si un extremo conectado está fijado a un borde (no a un punto interior tipo llamada/pin). */
function isBorderEndpoint(endpoint: { x: number; y: number; layerId?: string; auto?: boolean }): boolean {
  return !isInteriorEndpoint(endpoint);
}

/**
 * Reúne las cajas relevantes (obstáculos externos y las propias cajas de extremo ancladas al borde)
 * para evaluar un conector. Un extremo anclado intencionalmente al interior de una capa (ej. llamada con
 * punto en `(0.25, 0.4)` o `center`) debe atravesar esa capa para salir, por lo que no se marca como autocruce.
 * Usa `opaqueBounds` en recortes transparentes y `text.bounds` en texto cuando hay una medición previa.
 */
export function buildConnectorObstacles(
  connector: LayerData,
  layers: readonly LayerData[],
  canvasWidth: number,
  canvasHeight: number,
  measuredById?: ReadonlyMap<string, MeasuredConnectorLayer>,
): ConnectorObstacleBox[] {
  const settings = connectorSettings(connector);
  const startId = settings.start.layerId;
  const endId = settings.end.layerId;
  const checkStartSelf = Boolean(startId && isBorderEndpoint(settings.start));
  const checkEndSelf = Boolean(endId && isBorderEndpoint(settings.end));
  const canvasArea = Math.max(1, canvasWidth * canvasHeight);

  const boxOf = (item: LayerData): Bounds | null => {
    // Una línea de cota solo protege la legibilidad de su etiqueta; sin texto es una guía técnica libre.
    if (isDimensionLine(item)) return dimensionLineLabelBounds(item);
    const snap = measuredById?.get(item.id);
    if (snap) {
      if (snap.kind === "photo" && snap.opaqueBounds) return snap.opaqueBounds;
      if (snap.kind === "text" && snap.text?.bounds && snap.text.bounds.width > 0) return snap.text.bounds;
      return snap.bounds;
    }
    return layerBounds(item);
  };

  const startHost = startId ? layers.find((entry) => entry.id === startId) : undefined;
  const endHost = endId ? layers.find((entry) => entry.id === endId) : undefined;
  const startHostBox = startHost ? boxOf(startHost) : null;
  const endHostBox = endHost ? boxOf(endHost) : null;

  const obstacles: ConnectorObstacleBox[] = [];
  for (const [index, entry] of layers.entries()) {
    if (entry.id === connector.id || !entry.visible || entry.opacity === 0) continue;
    if (entry.kind === "background" || isConnector(entry)) continue;
    const isStartHost = entry.id === startId;
    const isEndHost = entry.id === endId;
    const isEndpoint = isStartHost || isEndHost;
    // Si una cota actúa como extremo propio del conector, conserva su caja completa; como obstáculo usa solo su texto.
    const box = isEndpoint && isDimensionLine(entry)
      ? (measuredById?.get(entry.id)?.bounds ?? layerBounds(entry))
      : boxOf(entry);
    if (!box || !(box.width > 0 && box.height > 0)) continue;
    if (box.width * box.height > canvasArea * maxObstacleCanvasAreaRatio) continue;
    if (!isEndpoint) {
      // Las tramas, miras técnicas (techScope, techGrid, rings), halos y textos decorativos son fondo, no obstáculos sólidos.
      if (isTransparentBackdropGraphic(entry) || isDecorativeText(entry)) continue;
      // Omite capas que viven dentro de las tarjetas conectadas para no duplicar el aviso del contenedor.
      if (startHostBox && isChildOfBox(box, startHostBox)) continue;
      if (endHostBox && isChildOfBox(box, endHostBox)) continue;
      // Omite un contenedor común que encierra a ambos extremos (p. ej. una tarjeta padre con un diagrama interno).
      if (startHostBox && endHostBox && isChildOfBox(startHostBox, box) && isChildOfBox(endHostBox, box)) continue;
    } else {
      // Si el conector sale desde un punto interior de su propia capa (llamada/pin), atravesarla al salir es intencional.
      const shouldCheck = (isStartHost && checkStartSelf) || (isEndHost && checkEndSelf);
      if (!shouldCheck) continue;
    }
    obstacles.push({
      id: entry.id,
      index,
      name: entry.name,
      box,
      relation: isEndpoint ? "endpoint" : "obstacle",
    });
  }
  return obstacles;
}

/**
 * Evalúa los cruces, la penetración total, el despeje mínimo en píxeles y la longitud de la trayectoria
 * completa de un conector contra la lista de obstáculos del documento.
 */
export function evaluateConnectorPath(
  connector: LayerData,
  frames: ReadonlyMap<string, LayerData>,
  obstacles: readonly ConnectorObstacleBox[],
): ConnectorPathEvaluation {
  const settings = connectorSettings(connector);
  const points = connectorPoints(connector, frames);
  const path = connectorPathPoints(connector, points);
  const radius = settings.thickness / 2 + settings.outlineWidth;

  let length = 0;
  for (let i = 1; i < path.length; i += 1) {
    length += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
  }

  // Recorta la vecindad inmediata de los extremos para ignorar el punto de anclaje al detectar roces contra origen/destino.
  const startTrim = Math.max(12, (settings.start.gap ?? 0) + radius + 6);
  const endTrim = Math.max(12, (settings.end.gap ?? 0) + radius + 6);
  const innerPath = length > startTrim + endTrim + 4
    ? trimPolylineFromEnd(trimPolylineFromEnd(path, true, startTrim), false, endTrim)
    : [];

  const crossings: Array<{ obstacle: ConnectorObstacleBox; penetrationPx: number }> = [];
  let totalPenetration = 0;
  let minClearancePx = Infinity;

  for (const obstacle of obstacles) {
    // Si un extremo libre apunta directamente al interior de esta capa sin atravesarla de lado a lado, es un callout válido.
    if (
      obstacle.relation === "obstacle" &&
      isFreeCalloutTarget(path, obstacle.box, Boolean(settings.start.layerId), Boolean(settings.end.layerId))
    ) {
      continue;
    }
    const activePath = obstacle.relation === "endpoint" ? innerPath : path;
    if (activePath.length < 2) continue;
    let maxPen = 0;
    let minClear = Infinity;
    for (let i = 1; i < activePath.length; i += 1) {
      const m = segmentBoxMetrics(activePath[i - 1], activePath[i], obstacle.box, radius);
      if (m.penetrationPx > maxPen) maxPen = m.penetrationPx;
      if (m.clearancePx < minClear) minClear = m.clearancePx;
    }
    if (maxPen >= connectorMinPenetrationPx) {
      crossings.push({ obstacle, penetrationPx: maxPen });
      totalPenetration += maxPen;
      minClearancePx = 0;
    } else if (minClear < minClearancePx) {
      minClearancePx = minClear;
    }
  }

  return {
    crossings,
    totalPenetration,
    minClearancePx: Number.isFinite(minClearancePx) ? minClearancePx : connectorMaxRewardedClearancePx,
    length,
  };
}
