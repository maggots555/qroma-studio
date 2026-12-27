/**
 * Geometría pura por longitud de arco para sellos tipográficos elípticos (`textRingShape: "ellipse"`)
 * y cálculo de repetición automática (`textRingRepeat: true`) alrededor del perímetro completo.
 *
 * A diferencia de un círculo (donde el avance angular es constante), en una elipse un mismo
 * incremento de ángulo produce distancias muy distintas en las puntas y los costados. Esta tabla
 * acumulada permite avanzar por distancia real en píxeles para que las letras mantengan un
 * espaciado uniforme en todo el contorno ovalado.
 */

const tableSamples = 360;

/** Muestra puntual sobre un contorno circular o elíptico en coordenadas locales de la capa. */
export type RingPathPoint = {
  x: number;
  y: number;
  /** Ángulo tangente en radianes en sentido horario (0 = derecha, PI/2 = abajo). */
  rotation: number;
  /** Parámetro angular `t` (0 arriba al centro, creciendo en sentido horario). */
  angle: number;
  /** Vector normal unitario apuntando hacia afuera del anillo. */
  nx: number;
  ny: number;
};

/** Tabla precalculada de longitud de arco para un círculo (`rx === ry`) o una elipse (`rx !== ry`). */
export type RingArcTable = {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  perimeter: number;
  angles: Float64Array;
  lengths: Float64Array;
};

/**
 * Construye la tabla acumulada de longitud de arco en sentido horario partiendo de la parte
 * superior (`angle = 0`, `x = cx`, `y = cy - ry`).
 */
export function buildRingArcTable(cx: number, cy: number, rx: number, ry: number): RingArcTable {
  const safeRx = Math.max(4, rx);
  const safeRy = Math.max(4, ry);
  const angles = new Float64Array(tableSamples + 1);
  const lengths = new Float64Array(tableSamples + 1);
  let prevX = cx;
  let prevY = cy - safeRy;
  let acc = 0;

  for (let i = 1; i <= tableSamples; i += 1) {
    const t = (i / tableSamples) * Math.PI * 2;
    const x = cx + safeRx * Math.sin(t);
    const y = cy - safeRy * Math.cos(t);
    acc += Math.hypot(x - prevX, y - prevY);
    angles[i] = t;
    lengths[i] = acc;
    prevX = x;
    prevY = y;
  }

  return { cx, cy, rx: safeRx, ry: safeRy, perimeter: Math.max(1, acc), angles, lengths };
}

/** Convierte una distancia normalizada (`0..perimeter`) en el parámetro angular `t` por interpolación lineal. */
export function ringAngleAtDistance(table: RingArcTable, rawDistance: number): number {
  const p = table.perimeter;
  const dist = ((rawDistance % p) + p) % p;
  let low = 0;
  let high = tableSamples;
  while (low + 1 < high) {
    const mid = (low + high) >> 1;
    if (table.lengths[mid] <= dist) low = mid;
    else high = mid;
  }
  const s0 = table.lengths[low];
  const s1 = table.lengths[high];
  const span = Math.max(1e-9, s1 - s0);
  const frac = (dist - s0) / span;
  return table.angles[low] + (table.angles[high] - table.angles[low]) * frac;
}

/** Devuelve la distancia acumulada correspondiente a un ángulo `angleRad` (`0..2π`, horario desde arriba). */
export function ringDistanceAtAngle(table: RingArcTable, angleRad: number): number {
  const full = Math.PI * 2;
  const norm = ((angleRad % full) + full) % full;
  const pos = (norm / full) * tableSamples;
  const idx = Math.min(tableSamples - 1, Math.floor(pos));
  const frac = pos - idx;
  return table.lengths[idx] + (table.lengths[idx + 1] - table.lengths[idx]) * frac;
}

/**
 * Evalúa posición, ángulo tangente y normal exterior sobre el contorno a una distancia `distance`
 * (en píxeles desde la parte superior, avanzando en sentido horario).
 */
export function sampleRingPath(table: RingArcTable, distance: number, outwardOffset = 0): RingPathPoint {
  const t = ringAngleAtDistance(table, distance);
  const sinT = Math.sin(t);
  const cosT = Math.cos(t);
  // Derivada en sentido horario: dx/dt = rx * cos(t), dy/dt = ry * sin(t).
  const tx = table.rx * cosT;
  const ty = table.ry * sinT;
  const tLen = Math.max(1e-9, Math.hypot(tx, ty));
  const ux = tx / tLen;
  const uy = ty / tLen;
  // Normal unitaria exterior (perpendicular a la tangente horaria hacia afuera del anillo).
  const nx = uy;
  const ny = -ux;
  return {
    x: table.cx + table.rx * sinT + nx * outwardOffset,
    y: table.cy - table.ry * cosT + ny * outwardOffset,
    rotation: Math.atan2(uy, ux),
    angle: t,
    nx,
    ny,
  };
}

/**
 * Indica si un texto ya termina con un símbolo o separador gráfico (como `•`, `·`, `★` o `—`).
 * Evita duplicar separadores cuando `textRingRepeat` rellena el perímetro automáticamente.
 */
export function endsWithRingSeparator(text: string): boolean {
  const trimmed = text.trimEnd();
  if (!trimmed) return false;
  const lastToken = trimmed.split(/\s+/u).at(-1) ?? "";
  return lastToken.length > 0 && !/[\p{L}\p{N}]/u.test(lastToken);
}

/**
 * Calcula cuántas repeticiones completas de una frase caben cómodamente en un perímetro dado
 * manteniendo un espaciado natural (acotado entre 1 y 24 copias).
 */
export function computeRingRepeatCount(perimeter: number, unitLength: number, gapLength: number): number {
  const step = Math.max(1, unitLength + Math.max(0, gapLength));
  return Math.max(1, Math.min(24, Math.floor(perimeter / step)));
}

/**
 * Arma el texto repetido para una capa con `textRingRepeat: true` (útil en pruebas unitarias
 * y vista previa) agregando `•` como separador solo cuando la frase no termina ya en un símbolo.
 */
export function buildRepeatedRingPhrase(text: string, repeatCount: number): string {
  const clean = text.replace(/\r\n|[\r\n\u2028\u2029]+/gu, " ").trim();
  if (!clean) return "";
  const count = Math.max(1, Math.round(repeatCount));
  if (count === 1) return clean;
  const unit = endsWithRingSeparator(clean) ? clean : `${clean} •`;
  return Array.from({ length: count }, () => unit).join(" ");
}
