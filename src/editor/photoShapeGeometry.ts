import { resolveCornerRadiusPx } from "./cornerRadius";
import { boxOverlapSize } from "./textCoverageWarning";
import type { Bounds } from "./layerLayout";
import type { LayerData } from "./model";

/**
 * Geometría analítica pura de marcos fotográficos curvos o recortados (`photoRound`, `photoOval`,
 * `photoArch`, `photoRounded` y `photoChamfer`).
 *
 * Replíca las mismas fórmulas de recorte que usa `photoFrameClip` en `photoFrame.ts` para que los
 * detectores espaciales (`TEXT_COVERED` y `PHOTO_ZONE_COVERED`) evalúen únicamente el área real
 * dibujada de la fotografía y no las esquinas vacías de su caja rectangular (AABB).
 */

/** Subconjunto mínimo de una capa requerido para probar inclusión geométrica dentro de su marco. */
export type PhotoFrameShapeLayer = Pick<LayerData, "kind" | "style" | "assetId" | "x" | "y" | "width" | "height" | "rotation" | "design">;

/** Marcos con geometría exacta evaluable en espacio local sin depender de canvas ni DOM. */
const exactPhotoFrameStyles = new Set([
  "photoRound",
  "photoOval",
  "photoArch",
  "photoRounded",
  "photoChamfer",
]);

/** Indica si una capa es una foto con marco curvo o biselado cuya máscara exacta se puede evaluar. */
export function hasExactPhotoFrameMask(layer: Pick<LayerData, "kind" | "style"> | undefined): boolean {
  return Boolean(layer && layer.kind === "photo" && exactPhotoFrameStyles.has(layer.style));
}

/** Convierte un punto del anuncio `(docX, docY)` al espacio local sin rotar de la capa. */
function docPointToLayerLocal(layer: PhotoFrameShapeLayer, docX: number, docY: number): { x: number; y: number } {
  const dx = docX - layer.x;
  const dy = docY - layer.y;
  const angle = (layer.rotation % 360) * Math.PI / 180;
  if (Math.abs(angle) < 1e-6) return { x: dx, y: dy };
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    x: dx * cos + dy * sin,
    y: -dx * sin + dy * cos,
  };
}

/** Evalúa si un punto local `(lx, ly)` cae dentro de un rectángulo con esquinas redondeadas de radio `r`. */
function pointInRoundedRect(lx: number, ly: number, width: number, height: number, rawRadius: number): boolean {
  if (lx < 0 || ly < 0 || lx > width || ly > height) return false;
  const r = Math.max(0, Math.min(rawRadius, width / 2, height / 2));
  if (r <= 0) return true;
  // Distancia a la esquina cuadrada más cercana cuando el punto cae fuera de las franjas centrales.
  const cx = lx < r ? r : lx > width - r ? width - r : lx;
  const cy = ly < r ? r : ly > height - r ? height - r : ly;
  const dx = lx - cx;
  const dy = ly - cy;
  return dx * dx + dy * dy <= r * r + 1e-6;
}

/** Evalúa si un punto local `(lx, ly)` cae dentro del marco geométrico exacto de la capa `photo`. */
export function pointInPhotoFrame(layer: PhotoFrameShapeLayer, docX: number, docY: number): boolean {
  const { width, height, style, design } = layer;
  if (!(width > 0) || !(height > 0)) return false;
  const { x: lx, y: ly } = docPointToLayerLocal(layer, docX, docY);
  if (lx < 0 || ly < 0 || lx > width || ly > height) return false;

  const halfSide = Math.min(width, height) / 2;
  if (style === "photoRound" || style === "photoOval") {
    const rx = style === "photoRound" ? halfSide : width / 2;
    const ry = style === "photoRound" ? halfSide : height / 2;
    if (!(rx > 0) || !(ry > 0)) return false;
    const nx = (lx - width / 2) / rx;
    const ny = (ly - height / 2) / ry;
    return nx * nx + ny * ny <= 1 + 1e-6;
  }
  if (style === "photoArch") {
    // La parte inferior desde `halfSide` es un rectángulo completo; la superior es media elipse.
    if (ly >= halfSide) return true;
    const rx = width / 2;
    const ry = halfSide;
    if (!(rx > 0) || !(ry > 0)) return false;
    const nx = (lx - width / 2) / rx;
    const ny = (ly - halfSide) / ry;
    return nx * nx + ny * ny <= 1 + 1e-6;
  }
  const cut = halfSide * 2 * (design?.frameCut ?? 18) / 100;
  if (style === "photoRounded") {
    const radius = resolveCornerRadiusPx(layer, cut);
    return pointInRoundedRect(lx, ly, width, height, radius);
  }
  if (style === "photoChamfer") {
    const dx = Math.max(0, Math.min(cut - lx, lx - (width - cut)));
    const dy = Math.max(0, Math.min(cut - ly, ly - (height - cut)));
    // En cada esquina biselada la diagonal interior cumple `dx_corner + dy_corner <= cut`.
    const leftCorner = lx < cut;
    const rightCorner = lx > width - cut;
    const topCorner = ly < cut;
    const bottomCorner = ly > height - cut;
    if ((leftCorner || rightCorner) && (topCorner || bottomCorner)) {
      const distX = leftCorner ? cut - lx : lx - (width - cut);
      const distY = topCorner ? cut - ly : ly - (height - cut);
      return distX + distY <= cut + 1e-6 && dx >= 0 && dy >= 0;
    }
    return true;
  }
  return true;
}

/**
 * Calcula la extensión real en píxeles (`{ width, height }`) de una caja `targetBox` que toca el
 * área visible de un marco fotográfico curvo o biselado.
 *
 * Muestrea una rejilla uniforme de `16 × 16` sobre la intersección rectangular (AABB): si ningún punto
 * cae dentro del óvalo/arco/círculo (por ejemplo una palabra en una esquina vacía), devuelve `{ 0, 0 }`.
 */
export function shapeFrameOverlapSize(
  layer: PhotoFrameShapeLayer,
  layerAabb: Bounds,
  targetBox: Bounds,
): { width: number; height: number } {
  const aabbOverlap = boxOverlapSize(targetBox, layerAabb);
  if (aabbOverlap.width <= 0 || aabbOverlap.height <= 0) {
    return aabbOverlap;
  }
  if (!hasExactPhotoFrameMask(layer)) {
    return aabbOverlap;
  }
  const ix0 = Math.max(targetBox.x, layerAabb.x);
  const iy0 = Math.max(targetBox.y, layerAabb.y);
  const ix1 = Math.min(targetBox.x + targetBox.width, layerAabb.x + layerAabb.width);
  const iy1 = Math.min(targetBox.y + targetBox.height, layerAabb.y + layerAabb.height);
  const steps = 16;
  const stepX = (ix1 - ix0) / steps;
  const stepY = (iy1 - iy0) / steps;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let hits = 0;

  for (let row = 0; row < steps; row++) {
    const py = iy0 + (row + 0.5) * stepY;
    for (let col = 0; col < steps; col++) {
      const px = ix0 + (col + 0.5) * stepX;
      if (!pointInPhotoFrame(layer, px, py)) continue;
      hits++;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
  }
  if (hits === 0) return { width: 0, height: 0 };
  // Expande medio paso por lado para aproximar el borde continuo entre celdas muestreadas.
  return {
    width: Math.min(ix1 - ix0, Math.max(stepX, (maxX - minX) + stepX)),
    height: Math.min(iy1 - iy0, Math.max(stepY, (maxY - minY) + stepY)),
  };
}
