import type { Bounds } from "./layerLayout";
import type { LayerData } from "./model";
import { isTextRing } from "./textRing";

/**
 * Límites del control de curvatura del texto, expresados en porcentaje (-100 % a +100 %).
 * 0 deja el texto recto; valores positivos arquean hacia arriba (bóveda) y negativos hacia abajo (sonrisa).
 */
export const textCurveLimits = { min: -100, max: 100 } as const;

/** Indica si una capa puede curvar su texto (solo capas de texto nativo sin imagen). */
export function acceptsTextCurve(item: Pick<LayerData, "kind" | "assetId">): boolean {
  return item.kind === "text" && !item.assetId;
}

/** Devuelve la curvatura efectiva acotada entre -100 y 100, o 0 cuando la capa no admite texto curvo. */
export function effectiveTextCurve(item: Pick<LayerData, "kind" | "assetId" | "design">): number {
  if (!acceptsTextCurve(item)) return 0;
  const raw = item.design?.textCurve ?? 0;
  if (!Number.isFinite(raw) || raw === 0) return 0;
  return Math.max(textCurveLimits.min, Math.min(textCurveLimits.max, raw));
}

/** Indica si la capa debe dibujarse y medirse con el motor de texto curvo (arco o sello circular 360°). */
export function hasCurvedText(item: Pick<LayerData, "kind" | "assetId" | "design"> & { style?: LayerData["style"] }): boolean {
  return isTextRing(item) || Math.abs(effectiveTextCurve(item)) >= 0.5;
}

/**
 * Calcula el radio base del círculo de curvatura a partir del ancho de caja y la fuerza en porcentaje.
 * En ±100 % un renglón del ancho completo de la caja recorre 180° (semicírculo clásico);
 * en ±50 % recorre 90°, y al acercarse a 0 el radio crece de forma continua hacia el texto recto.
 */
export function curveBaseRadius(boxWidth: number, curve: number): number {
  const safeWidth = Math.max(1, boxWidth);
  const strength = Math.min(1, Math.max(0.005, Math.abs(curve) / 100));
  const referenceSweep = strength * Math.PI;
  return safeWidth / referenceSweep;
}

/**
 * Calcula la posición `(x, y)` y la rotación en radianes de un punto situado en el ángulo `phi`
 * (en radianes, `0` al centro del arco) sobre un círculo de centro `(cx, cy)` y radio `radius`.
 * Con `upward = true` el texto forma una bóveda hacia arriba; con `upward = false` forma una
 * sonrisa hacia abajo, manteniéndose siempre legible de izquierda a derecha.
 */
export function curvePointAtAngle(
  cx: number,
  cy: number,
  radius: number,
  phi: number,
  upward: boolean,
): { x: number; y: number; rotation: number } {
  const sin = Math.sin(phi);
  const cos = Math.cos(phi);
  if (upward) {
    return { x: cx + radius * sin, y: cy - radius * cos, rotation: phi };
  }
  return { x: cx + radius * sin, y: cy + radius * cos, rotation: -phi };
}

/**
 * Calcula la caja envolvente alineada a los ejes de un glifo centrado horizontalmente en `(x, y)`
 * (sobre su línea base) con rotación `rotation`, ancho `width`, ascendente `ascent` y descendente `descent`.
 */
export function rotatedGlyphBounds(
  x: number,
  y: number,
  width: number,
  ascent: number,
  descent: number,
  rotation: number,
): Bounds {
  const half = width / 2;
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const corners: Array<[number, number]> = [
    [-half, -ascent],
    [half, -ascent],
    [half, descent],
    [-half, descent],
  ];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [lx, ly] of corners) {
    const px = x + lx * cos - ly * sin;
    const py = y + lx * sin + ly * cos;
    if (px < minX) minX = px;
    if (py < minY) minY = py;
    if (px > maxX) maxX = px;
    if (py > maxY) maxY = py;
  }
  return { x: minX, y: minY, width: Math.max(0, maxX - minX), height: Math.max(0, maxY - minY) };
}

/** Combina una lista de cajas envolventes en una sola caja que las contiene a todas. */
export function unionBounds(boxes: readonly Bounds[]): Bounds {
  if (!boxes.length) return { x: 0, y: 0, width: 0, height: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const box of boxes) {
    if (box.x < minX) minX = box.x;
    if (box.y < minY) minY = box.y;
    if (box.x + box.width > maxX) maxX = box.x + box.width;
    if (box.y + box.height > maxY) maxY = box.y + box.height;
  }
  return { x: minX, y: minY, width: Math.max(0, maxX - minX), height: Math.max(0, maxY - minY) };
}
