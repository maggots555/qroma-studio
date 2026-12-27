import type { Bounds } from "./layerLayout";
import type { LayerData } from "./model";

/**
 * Geometría de cajas orientadas (OBB) para evitar falsos positivos de `TEXT_COVERED`
 * cuando una palabra y la capa que la acompaña (por ejemplo un subrayado `handUnderline`
 * anclado con `matchRotation: true`) están giradas con un ángulo limpio.
 *
 * Usa el Teorema del Eje Separador (SAT) en el marco rotado compartido o cuando la capa
 * superior está girada sobre un texto recto. Cerca de `±45°` (donde invertir la AABB es
 * numéricamente singular), cae de forma segura al cálculo rectangular tradicional.
 */

type OrientedRect = {
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
  angleRad: number;
};

/** Normaliza una diferencia angular al rango `[0, 180]` grados para detectar paralelismo. */
function angleDiffDeg(a: number, b: number): number {
  const raw = Math.abs((((a - b) % 360) + 360) % 360);
  const folded = raw > 180 ? 360 - raw : raw;
  return folded;
}

/** Calcula el ángulo en radianes de una capa y su centro en coordenadas del anuncio. */
function layerObb(layer: Pick<LayerData, "x" | "y" | "width" | "height" | "rotation">): OrientedRect {
  const rad = (layer.rotation % 360) * Math.PI / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const halfW = layer.width / 2;
  const halfH = layer.height / 2;
  // Konva gira la capa alrededor de su esquina superior izquierda `(x, y)`.
  return {
    cx: layer.x + halfW * cos - halfH * sin,
    cy: layer.y + halfW * sin + halfH * cos,
    halfW,
    halfH,
    angleRad: rad,
  };
}

/**
 * Reconstruye el rectángulo sin rotar `(W, H)` de una palabra medida cuya AABB proviene de un texto
 * girado por `angleRad`. Devuelve `null` cerca de `45°` (determinante `cos(2θ)` cercano a cero).
 */
function unrotatedSizeFromAabb(aabb: Bounds, angleRad: number): { width: number; height: number } | null {
  const c = Math.abs(Math.cos(angleRad));
  const s = Math.abs(Math.sin(angleRad));
  const det = c * c - s * s;
  if (Math.abs(det) < 0.25) return null;
  const width = (aabb.width * c - aabb.height * s) / det;
  const height = (aabb.height * c - aabb.width * s) / det;
  if (!(width > 0.5) || !(height > 0.5)) return null;
  return { width, height };
}

/** Proyecta el cruce de dos OBB sobre los 4 ejes normales (SAT) y devuelve si se solapan con >= `minPx`. */
function obbOverlapAxisMinimum(a: OrientedRect, b: OrientedRect, minPx: number): boolean {
  const axes: Array<{ x: number; y: number }> = [
    { x: Math.cos(a.angleRad), y: Math.sin(a.angleRad) },
    { x: -Math.sin(a.angleRad), y: Math.cos(a.angleRad) },
    { x: Math.cos(b.angleRad), y: Math.sin(b.angleRad) },
    { x: -Math.sin(b.angleRad), y: Math.cos(b.angleRad) },
  ];
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  for (const axis of axes) {
    const dist = Math.abs(dx * axis.x + dy * axis.y);
    const projA = a.halfW * Math.abs(axes[0].x * axis.x + axes[0].y * axis.y)
      + a.halfH * Math.abs(axes[1].x * axis.x + axes[1].y * axis.y);
    const projB = b.halfW * Math.abs(axes[2].x * axis.x + axes[2].y * axis.y)
      + b.halfH * Math.abs(axes[3].x * axis.x + axes[3].y * axis.y);
    if (projA + projB - dist < minPx) return false;
  }
  return true;
}

/**
 * Decide si una capa superior girada `coverLayer` realmente tapa `wordAabb` con al menos `minPx`
 * en ambos ejes reales, en vez de dar un falso positivo por las esquinas vacías de la AABB.
 * Devuelve `null` cuando no hay rotación relevante o no se puede invertir con seguridad la AABB.
 */
export function rotatedCoverOverlapsWord(
  textLayer: Pick<LayerData, "rotation">,
  wordAabb: Bounds,
  coverLayer: Pick<LayerData, "x" | "y" | "width" | "height" | "rotation">,
  minPx: number,
): boolean | null {
  const textRot = textLayer.rotation % 360;
  const coverRot = coverLayer.rotation % 360;
  const textStraight = Math.abs(textRot) <= 0.5 || Math.abs(Math.abs(textRot) - 360) <= 0.5;
  const coverStraight = Math.abs(coverRot) <= 0.5 || Math.abs(Math.abs(coverRot) - 360) <= 0.5;
  if (textStraight && coverStraight) return null;

  const coverObb = layerObb(coverLayer);
  if (textStraight) {
    const wordObb: OrientedRect = {
      cx: wordAabb.x + wordAabb.width / 2,
      cy: wordAabb.y + wordAabb.height / 2,
      halfW: wordAabb.width / 2,
      halfH: wordAabb.height / 2,
      angleRad: 0,
    };
    return obbOverlapAxisMinimum(wordObb, coverObb, minPx);
  }
  // Cuando el texto y la capa comparten inclinación (ej. matchRotation: true), reconstruye la palabra en el mismo marco.
  const diff = angleDiffDeg(textRot, coverRot);
  if (diff <= 1.5 || Math.abs(diff - 180) <= 1.5) {
    const angleRad = textRot * Math.PI / 180;
    const size = unrotatedSizeFromAabb(wordAabb, angleRad);
    if (!size) return null;
    const wordObb: OrientedRect = {
      cx: wordAabb.x + wordAabb.width / 2,
      cy: wordAabb.y + wordAabb.height / 2,
      halfW: size.width / 2,
      halfH: size.height / 2,
      angleRad,
    };
    return obbOverlapAxisMinimum(wordObb, coverObb, minPx);
  }
  return null;
}
