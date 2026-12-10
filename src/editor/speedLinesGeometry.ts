import { designLimits } from "./designs";

/** Ajustes iniciales de las líneas de velocidad radiales cuando la capa no guarda personalizaciones. */
export const speedLinesDefaults = {
  density: 28,
  balance: 44,
  angle: 0,
} as const;

/** Subconjunto de `layer.design` que configura la cantidad de rayos, el claro central y el giro. */
export type SpeedLinesDesign = {
  density?: number;
  balance?: number;
  angle?: number;
};

/** Redondea una coordenada SVG a dos decimales para generar trazados limpios y deterministas. */
function round(value: number) {
  return Math.round(value * 100) / 100;
}

/** Acota un número al rango permitido por el documento v1. */
function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Normaliza los parámetros de `speedLines` dentro de los límites válidos del documento v1:
 * `density` (3 a 60 rayos), `balance` (10 a 90 % de claro central) y `angle` (0 a 360 grados).
 */
export function speedLinesSettings(design?: SpeedLinesDesign) {
  return {
    density: Math.round(clamp(design?.density ?? speedLinesDefaults.density, designLimits.density.min, designLimits.density.max)),
    balance: clamp(design?.balance ?? speedLinesDefaults.balance, designLimits.balance.min, designLimits.balance.max),
    angle: clamp(design?.angle ?? speedLinesDefaults.angle, designLimits.angle.min, designLimits.angle.max),
  };
}

// Lados del rectángulo en sentido horario (0: arriba, 1: derecha, 2: abajo, 3: izquierda) para cerrar esquinas.
type EdgePoint = { x: number; y: number; side: number };

/**
 * Intersecta un rayo que parte del centro `(cx, cy)` con el borde exacto del rectángulo `[0, w] × [0, h]`.
 * Devuelve el punto de salida y qué borde tocó para cerrar limpiamente las cuñas que cruzan una esquina.
 */
function rayBoxEdge(cx: number, cy: number, dx: number, dy: number, width: number, height: number): EdgePoint {
  const tx = dx > 1e-9 ? (width - cx) / dx : dx < -1e-9 ? -cx / dx : Infinity;
  const ty = dy > 1e-9 ? (height - cy) / dy : dy < -1e-9 ? -cy / dy : Infinity;
  if (tx <= ty) {
    const side = dx > 0 ? 1 : 3;
    return { x: dx > 0 ? width : 0, y: clamp(cy + dy * tx, 0, height), side };
  }
  const side = dy > 0 ? 2 : 0;
  return { x: clamp(cx + dx * ty, 0, width), y: dy > 0 ? height : 0, side };
}

/** Devuelve la esquina del rectángulo que sigue en sentido horario después de cada lado. */
function cornerAfterSide(side: number, width: number, height: number): { x: number; y: number } {
  if (side === 0) return { x: width, y: 0 };
  if (side === 1) return { x: width, y: height };
  if (side === 2) return { x: 0, y: height };
  return { x: 0, y: 0 };
}

// Ritmos deterministas para imitar líneas de acción de cómic/manga sin depender de números aleatorios.
const depthRhythm = [0.86, 1.08, 0.94, 1.14, 0.88, 1.04, 0.82, 1.12];
const spreadRhythm = [0.32, 0.2, 0.28, 0.18, 0.34, 0.22, 0.26, 0.19];

/**
 * Genera el trazado SVG de líneas de velocidad radiales (`speedLines`) acotado exactamente a `width × height`.
 * Cada rayo apunta como cuña hacia el centro dejando un claro proporcional a `design.balance` y
 * recorriendo las esquinas cuando el haz cruza entre dos bordes de la caja.
 */
export function speedLinesPath(width: number, height: number, design?: SpeedLinesDesign): string {
  const w = Math.max(4, width);
  const h = Math.max(4, height);
  const { density, balance, angle } = speedLinesSettings(design);
  const cx = w / 2;
  const cy = h / 2;
  const sector = (Math.PI * 2) / density;
  const baseAngle = (angle * Math.PI) / 180 - Math.PI / 2;
  // Traduce balance (10..90 %) a una fracción del semieje para el claro interior sin tocar los bordes.
  const clearFactor = 0.14 + ((balance - 10) / 80) * 0.62;
  const parts: string[] = [];

  for (let i = 0; i < density; i++) {
    const centerAngle = baseAngle + i * sector;
    const halfSpread = sector * spreadRhythm[i % spreadRhythm.length] * 0.5;
    const depth = depthRhythm[i % depthRhythm.length];
    const rx = Math.min(cx * 0.92, cx * clearFactor * depth);
    const ry = Math.min(cy * 0.92, cy * clearFactor * depth);
    const tipX = cx + Math.cos(centerAngle) * rx;
    const tipY = cy + Math.sin(centerAngle) * ry;

    const a1 = centerAngle - halfSpread;
    const a2 = centerAngle + halfSpread;
    const startEdge = rayBoxEdge(cx, cy, Math.cos(a1), Math.sin(a1), w, h);
    const endEdge = rayBoxEdge(cx, cy, Math.cos(a2), Math.sin(a2), w, h);

    parts.push(`M${round(tipX)} ${round(tipY)}L${round(startEdge.x)} ${round(startEdge.y)}`);
    // Si los dos bordes del rayo salen por lados distintos del rectángulo, cierra pasando por la esquina intermedia.
    let side = startEdge.side;
    for (let step = 0; step < 3 && side !== endEdge.side; step++) {
      const corner = cornerAfterSide(side, w, h);
      parts.push(`L${round(corner.x)} ${round(corner.y)}`);
      side = (side + 1) % 4;
    }
    parts.push(`L${round(endEdge.x)} ${round(endEdge.y)}Z`);
  }
  return parts.join(" ");
}
