import type { ConnectorAxis, ConnectorPoint, ConnectorPoints } from "./connectors";

/**
 * Geometría pura de trazado para conectores (`straight`, `elbow`, `chamfer`, `curve` y `bracket`).
 *
 * Centraliza el cálculo de vértices, curvas Bézier cúbicas, muestreo y recorte de extremos
 * para que el lienzo Konva, la caja envolvente (`connectorBounds`) y `qroma_medir` usen
 * exactamente la misma trayectoria sin duplicar fórmulas.
 */

export type ConnectorRoute = "straight" | "elbow" | "chamfer" | "curve" | "bracket";

export type ConnectorCubicBezier = {
  p0: ConnectorPoint;
  c1: ConnectorPoint;
  c2: ConnectorPoint;
  p3: ConnectorPoint;
};

export type ConnectorRouteInput = {
  route: ConnectorRoute;
  bend: number;
  curve: number;
  /** Despeje en píxeles de la grapa en U (`route: "bracket"`). Positivo: abajo/derecha; negativo: arriba/izquierda. */
  bracketOffset?: number;
  startAxis?: ConnectorAxis;
  endAxis?: ConnectorAxis;
};

/** Límites permitidos (en píxeles del anuncio) para el despeje de una grapa en U (`connector.bracketOffset`). */
export const connectorBracketOffsetLimits = { min: -400, max: 400 } as const;

/** Despeje por defecto (px) cuando se elige `route: "bracket"` sin especificar `bracketOffset`. */
export const defaultConnectorBracketOffset = 64;

// Cantidad de segmentos al discretizar una curva Bézier cúbica para dibujo y caja envolvente.
const curveRenderSegments = 28;
// Cantidad de segmentos para el resumen compacto de `points` en `qroma_medir` (9 puntos: t = 0, 1/8, ..., 1).
const curveReportSegments = 8;
// Factor mínimo de curvatura a partir del cual se aplica arqueo libre en lugar de curva en S tangente.
const curveArcEpsilon = 0.001;

/** Evalúa un punto de una curva Bézier cúbica para un parámetro `t` de 0 a 1. */
export function evaluateCubicBezier(bezier: ConnectorCubicBezier, t: number): ConnectorPoint {
  const u = 1 - t;
  const uu = u * u;
  const tt = t * t;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * bezier.p0.x + 3 * uu * t * bezier.c1.x + 3 * u * tt * bezier.c2.x + ttt * bezier.p3.x,
    y: uuu * bezier.p0.y + 3 * uu * t * bezier.c1.y + 3 * u * tt * bezier.c2.y + ttt * bezier.p3.y,
  };
}

/** Muestrea una curva Bézier cúbica en `segments + 1` puntos equiespaciados en `t` (0 a 1). */
export function sampleCubicBezier(bezier: ConnectorCubicBezier, segments = curveRenderSegments): ConnectorPoint[] {
  const count = Math.max(2, Math.round(segments));
  const points: ConnectorPoint[] = [];
  for (let i = 0; i <= count; i += 1) {
    points.push(evaluateCubicBezier(bezier, i / count));
  }
  return points;
}

/**
 * Calcula los puntos de control de una curva Bézier cúbica suave para un conector con `route: "curve"`.
 *
 * - Con `curve ≈ 0`: respeta los ejes de puertos conectados (esquina redondeada suave en L si un puerto es
 *   horizontal y otro vertical, o curva en S con punto de inflexión en `bend` si comparten eje o son libres).
 * - Con `curve` en `-1..1` distinto de 0: arquea la trayectoria perpendicularmente a la cuerda en la fracción
 *   `bend`, permitiendo arcos entre elementos alineados o curvas tipo exponencial/logarítmica. Positivo arquea
 *   hacia arriba cuando el conector va de izquierda a derecha (mismo criterio que `design.textCurve`).
 * - Devuelve `null` si el trazo queda degenerado o recto (extremos coincidentes o alineados con `curve = 0`).
 */
export function computeConnectorBezier(
  input: ConnectorRouteInput,
  { start, end, axes }: ConnectorPoints,
): ConnectorCubicBezier | null {
  if (input.route !== "curve") return null;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.5) return null;

  // Modo arco / curva asimétrica: desplaza un punto de control cuadrático perpendicularmente y lo eleva a cúbica.
  if (Math.abs(input.curve) >= curveArcEpsilon) {
    const ux = dx / dist;
    const uy = dy / dist;
    // Normal perpendicular orientada hacia arriba en pantalla cuando el tramo avanza hacia la derecha.
    const nx = uy;
    const ny = -ux;
    const anchorX = start.x + dx * input.bend;
    const anchorY = start.y + dy * input.bend;
    // Con curve = ±1 el punto de control cuadrático se desplaza media cuerda (flecha real ~25 % de dist).
    const offset = input.curve * dist * 0.5;
    const qx = anchorX + nx * offset;
    const qy = anchorY + ny * offset;
    return {
      p0: start,
      c1: { x: start.x + (2 / 3) * (qx - start.x), y: start.y + (2 / 3) * (qy - start.y) },
      c2: { x: end.x + (2 / 3) * (qx - end.x), y: end.y + (2 / 3) * (qy - end.y) },
      p3: end,
    };
  }

  // Modo curva en S o esquina suave en L: requiere diferencia en ambos ejes.
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  if (adx < 0.5 || ady < 0.5) return null;

  const startAxis = axes?.start ?? input.startAxis;
  const endAxis = axes?.end ?? input.endAxis;

  if (startAxis === "horizontal" && endAxis === "vertical") {
    // Factor de tensión proporcional a bend: con 0.5 produce ~0.55 (equivalente a un cuarto de círculo suave).
    const tension = 0.25 + input.bend * 0.6;
    return {
      p0: start,
      c1: { x: start.x + dx * tension, y: start.y },
      c2: { x: end.x, y: end.y - dy * tension },
      p3: end,
    };
  }
  if (startAxis === "vertical" && endAxis === "horizontal") {
    const tension = 0.25 + input.bend * 0.6;
    return {
      p0: start,
      c1: { x: start.x, y: start.y + dy * tension },
      c2: { x: end.x - dx * tension, y: end.y },
      p3: end,
    };
  }

  const horizontalFirst = startAxis === "horizontal" || endAxis === "horizontal"
    ? true
    : startAxis === "vertical" || endAxis === "vertical"
      ? false
      : adx >= ady;

  if (horizontalFirst) {
    const midX = start.x + dx * input.bend;
    return {
      p0: start,
      c1: { x: midX, y: start.y },
      c2: { x: midX, y: end.y },
      p3: end,
    };
  }
  const midY = start.y + dy * input.bend;
  return {
    p0: start,
    c1: { x: start.x, y: midY },
    c2: { x: end.x, y: midY },
    p3: end,
  };
}

/**
 * Calcula los vértices en píxeles del anuncio para cualquier ruta (`straight`, `elbow`, `chamfer`, `curve` o `bracket`).
 * Para `curve` devuelve la polilínea muestreada usada por el dibujo y la caja envolvente.
 */
export function computeConnectorPath(
  input: ConnectorRouteInput,
  points: ConnectorPoints,
): ConnectorPoint[] {
  const { start, end, axes } = points;
  if (input.route === "curve") {
    const bezier = computeConnectorBezier(input, points);
    return bezier ? sampleCubicBezier(bezier, curveRenderSegments) : [start, end];
  }

  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  // La grapa en U (`bracket`) sale perpendicularmente incluso cuando `start` y `end` están alineados en un eje.
  if (input.route === "bracket") {
    const offset = input.bracketOffset ?? defaultConnectorBracketOffset;
    if (Math.abs(offset) < 0.5 || (adx < 0.5 && ady < 0.5)) return [start, end];
    let rawBracket: ConnectorPoint[];
    if (adx >= ady) {
      // Usa el borde más exterior entre ambos extremos para no cruzar ninguna tarjeta aunque estén desfasadas en Y.
      const railY = offset >= 0 ? Math.max(start.y, end.y) + offset : Math.min(start.y, end.y) + offset;
      rawBracket = [start, { x: start.x, y: railY }, { x: end.x, y: railY }, end];
    } else {
      // En recorridos verticales, positivo abre hacia la derecha y negativo hacia la izquierda.
      const railX = offset >= 0 ? Math.max(start.x, end.x) + offset : Math.min(start.x, end.x) + offset;
      rawBracket = [start, { x: railX, y: start.y }, { x: railX, y: end.y }, end];
    }
    const clean: ConnectorPoint[] = [rawBracket[0]];
    for (let i = 1; i < rawBracket.length; i += 1) {
      const prev = clean[clean.length - 1];
      if (Math.hypot(rawBracket[i].x - prev.x, rawBracket[i].y - prev.y) >= 0.5 || i === rawBracket.length - 1) {
        clean.push(rawBracket[i]);
      }
    }
    return clean;
  }
  // Si el trazo es recto o los extremos ya están alineados en un eje, no hace falta agregar vértices intermedios.
  if (input.route === "straight" || adx < 0.5 || ady < 0.5) return [start, end];

  let raw: ConnectorPoint[];
  if (input.route === "elbow") {
    const startAxis = axes?.start ?? input.startAxis;
    const endAxis = axes?.end ?? input.endAxis;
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
        const midX = start.x + dx * input.bend;
        raw = [start, { x: midX, y: start.y }, { x: midX, y: end.y }, end];
      } else {
        const midY = start.y + dy * input.bend;
        raw = [start, { x: start.x, y: midY }, { x: end.x, y: midY }, end];
      }
    }
  } else if (adx >= ady) {
    // Recorre primero una fracción del tramo horizontal sobrante y luego gira exactamente 45° hacia end.y.
    const diagX = Math.sign(dx) * ady;
    const leadX = Math.sign(dx) * (adx - ady) * input.bend;
    raw = [start, { x: start.x + leadX, y: start.y }, { x: start.x + leadX + diagX, y: end.y }, end];
  } else {
    const diagY = Math.sign(dy) * adx;
    const leadY = Math.sign(dy) * (ady - adx) * input.bend;
    raw = [start, { x: start.x, y: start.y + leadY }, { x: end.x, y: start.y + leadY + diagY }, end];
  }

  // Elimina vértices superpuestos cuando bend está muy cerca de un extremo para no deformar la orientación de flechas.
  const deduped: ConnectorPoint[] = [raw[0]];
  for (let i = 1; i < raw.length; i += 1) {
    const prev = deduped[deduped.length - 1];
    if (Math.hypot(raw[i].x - prev.x, raw[i].y - prev.y) >= 0.5 || i === raw.length - 1) {
      deduped.push(raw[i]);
    }
  }
  return deduped;
}

/**
 * Devuelve la trayectoria compacta que expone `qroma_medir` para auditar por dónde pasa el conector:
 * en `straight`, `[start, end]`; en `elbow` y `chamfer`, sus vértices exactos; en `curve`,
 * 9 puntos uniformes sobre la curva junto con sus dos puntos de control Bézier (`controlPoints`).
 */
export function computeConnectorReportPath(
  input: ConnectorRouteInput,
  points: ConnectorPoints,
): { points: ConnectorPoint[]; controlPoints?: [ConnectorPoint, ConnectorPoint] } {
  if (input.route === "curve") {
    const bezier = computeConnectorBezier(input, points);
    if (!bezier) return { points: [points.start, points.end] };
    return {
      points: sampleCubicBezier(bezier, curveReportSegments),
      controlPoints: [bezier.c1, bezier.c2],
    };
  }
  return { points: computeConnectorPath(input, points) };
}

/**
 * Busca el punto sobre una polilínea a una distancia `distance` en píxeles desde un extremo (`start` o `end`).
 * Sirve para alinear puntas de flecha en curvas muestreadas con la tangente real y recortar el trazo sin sobresalir.
 */
export function pointAlongPathFromEnd(
  path: readonly ConnectorPoint[],
  fromStart: boolean,
  distance: number,
): ConnectorPoint | null {
  if (path.length < 2) return null;
  if (!(distance > 0)) return fromStart ? path[1] : path[path.length - 2];

  let remaining = distance;
  if (fromStart) {
    for (let i = 0; i < path.length - 1; i += 1) {
      const a = path[i];
      const b = path[i + 1];
      const seg = Math.hypot(b.x - a.x, b.y - a.y);
      if (seg >= remaining && seg > 0) {
        const t = remaining / seg;
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      }
      remaining -= seg;
    }
    return path[path.length - 1];
  }

  for (let i = path.length - 1; i > 0; i -= 1) {
    const a = path[i];
    const b = path[i - 1];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (seg >= remaining && seg > 0) {
      const t = remaining / seg;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    remaining -= seg;
  }
  return path[0];
}

/**
 * Recorta `distance` píxeles del inicio o del final de una polilínea siguiendo sus segmentos.
 * A diferencia de recortar solo el primer segmento, funciona bien en curvas suaves muestreadas en tramos cortos.
 */
export function trimPolylineFromEnd(
  path: readonly ConnectorPoint[],
  fromStart: boolean,
  distance: number,
): ConnectorPoint[] {
  if (path.length < 2 || !(distance > 0)) return path.map((point) => ({ ...point }));
  let remaining = distance;

  if (fromStart) {
    for (let i = 0; i < path.length - 1; i += 1) {
      const a = path[i];
      const b = path[i + 1];
      const seg = Math.hypot(b.x - a.x, b.y - a.y);
      if (seg > remaining && seg > 0) {
        const t = remaining / seg;
        const cut = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        return [cut, ...path.slice(i + 1).map((point) => ({ ...point }))];
      }
      remaining -= seg;
    }
    const last = path[path.length - 1];
    return [{ ...last }, { ...last }];
  }

  for (let i = path.length - 1; i > 0; i -= 1) {
    const a = path[i];
    const b = path[i - 1];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (seg > remaining && seg > 0) {
      const t = remaining / seg;
      const cut = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      return [...path.slice(0, i).map((point) => ({ ...point })), cut];
    }
    remaining -= seg;
  }
  const first = path[0];
  return [{ ...first }, { ...first }];
}
