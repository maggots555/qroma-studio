/**
 * Utilidades geométricas puras para animaciones en Konva (`drawStroke` y `dataReveal`).
 *
 * No dependen del navegador ni de React para poder validarse directamente en `pnpm test:rapido`.
 */

/** Punto 2D en coordenadas locales de la capa, medido en píxeles del anuncio. */
export type MotionPoint = { x: number; y: number };

/** Acota un número al rango cerrado `[0, 1]`. */
function clamp01(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/**
 * Recorta una polilínea abierta hasta una fracción `fraction` (`0..1`) de su longitud total
 * de arco real, permitiendo que cualquier conector o línea se trace a velocidad visual constante.
 *
 * - Con `fraction >= 1` devuelve una copia completa de `points`.
 * - Con `fraction <= 0` devuelve un arreglo vacío.
 */
export function slicePolylineByFraction(
  points: readonly MotionPoint[],
  fraction: number,
): MotionPoint[] {
  if (points.length < 2) return fraction >= 1 ? points.map((p) => ({ ...p })) : [];
  const f = clamp01(fraction);
  if (f <= 0) return [];
  if (f >= 1) return points.map((p) => ({ ...p }));

  // Calcula la longitud total acumulada de todos los segmentos de la polilínea.
  const segLengths: number[] = [];
  let totalLength = 0;
  for (let i = 1; i < points.length; i += 1) {
    const len = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    segLengths.push(len);
    totalLength += len;
  }
  if (totalLength <= 1e-6) return [{ ...points[0] }];

  const targetLength = totalLength * f;
  const result: MotionPoint[] = [{ ...points[0] }];
  let covered = 0;

  for (let i = 0; i < segLengths.length; i += 1) {
    const segLen = segLengths[i];
    const start = points[i];
    const end = points[i + 1];
    if (covered + segLen < targetLength) {
      result.push({ ...end });
      covered += segLen;
      continue;
    }
    const localT = segLen > 1e-6 ? (targetLength - covered) / segLen : 1;
    result.push({
      x: start.x + (end.x - start.x) * localT,
      y: start.y + (end.y - start.y) * localT,
    });
    break;
  }

  return result;
}

/**
 * Calcula el progreso individual (`0..1`) del elemento `index` dentro de una serie de `total`
 * elementos (barras, etapas de embudo, celdas de matriz o filas) a partir del progreso global `reveal`.
 *
 * `staggerSpan` (defecto `0.35`) indica qué fracción del recorrido reparte los inicios en cascada
 * y el resto (`1 - staggerSpan`) se dedica al crecimiento de cada elemento, garantizando que en
 * `reveal = 1` todos los elementos valgan exactamente 1.
 */
export function staggeredItemReveal(reveal: number, index: number, total: number, staggerSpan = 0.35): number {
  const r = clamp01(reveal);
  if (r <= 0) return 0;
  if (r >= 1 || total <= 1) return r;
  const safeIndex = Math.max(0, Math.min(total - 1, index));
  const safeSpan = Math.max(0.05, Math.min(0.9, Number.isFinite(staggerSpan) ? staggerSpan : 0.35));
  const itemSpan = 1 - safeSpan;
  const start = (safeIndex / (total - 1)) * safeSpan;
  return clamp01((r - start) / itemSpan);
}

/**
 * Calcula las propiedades espaciales de un `<Group>` de Konva para aplicar desplazamiento y escala
 * uniforme alrededor del centro visual real de la capa, incluso si la capa está rotada.
 *
 * Cuando `isAnimated` es `false` (modo edición/estático), conserva `x`, `y` y `offset = 0` exactos
 * para no interferir con `Transformer`, arrastre ni mediciones de Konva.
 */
export function motionGroupTransform(
  layer: { x: number; y: number; width: number; height: number; rotation: number; opacity: number },
  frame: { opacityFactor: number; offsetX: number; offsetY: number; scale: number },
  isAnimated: boolean,
  hasGlass: boolean,
): {
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
} {
  const baseOpacity = hasGlass ? 1 : layer.opacity;
  if (!isAnimated) {
    return {
      x: layer.x,
      y: layer.y,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: baseOpacity,
    };
  }

  const opacity = baseOpacity * clamp01(frame.opacityFactor);
  // Si no hay escala distinta de 1, basta desplazar directamente x e y sin cambiar el pivote.
  if (Math.abs(frame.scale - 1) < 1e-6) {
    return {
      x: layer.x + frame.offsetX,
      y: layer.y + frame.offsetY,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      opacity,
    };
  }

  // Proyecta el centro local `(width/2, height/2)` a coordenadas del lienzo respetando `rotation`.
  const halfW = layer.width / 2;
  const halfH = layer.height / 2;
  const rad = (layer.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const centerX = layer.x + halfW * cos - halfH * sin;
  const centerY = layer.y + halfW * sin + halfH * cos;

  return {
    x: centerX + frame.offsetX,
    y: centerY + frame.offsetY,
    offsetX: halfW,
    offsetY: halfH,
    scaleX: frame.scale,
    scaleY: frame.scale,
    opacity,
  };
}
