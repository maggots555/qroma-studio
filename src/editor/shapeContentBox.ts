import { shapeBorderGeometry } from "./badgeBorder";
import { badgeContentBounds, hasBadgeContentBox } from "./badgeLayout";
import { acceptsBubbleTail, bubbleContentBounds } from "./bubbleGeometry";
import { layerFlipState } from "./layerFlip";
import { localBoxOnLayer, type Bounds } from "./layerLayout";
import type { LayerData } from "./model";
import { isPlainGraphicRect, rectContentBounds } from "./rectDesign";

type NormalizedBox = { x: number; y: number; width: number; height: number };

/**
 * Rectángulo seguro inscrito en cada forma vectorial contenedor, expresado en fracciones (0 a 1)
 * del espacio interior de la forma una vez descontado su borde cómic (`badgeBorderWidth`).
 * Lo comparten `qroma_medir` (campo `contentBox`), `anchor` (`place: "inside"`) y `AnchorFields`.
 */
const shapeContentFractions = {
  // Elipse inscrita: las 4 esquinas satisfacen (dx/0.5)^2 + (dy/0.5)^2 ≈ 0.95 < 1.
  circle: { x: 0.14, y: 0.17, width: 0.72, height: 0.66 },
  // Sello de 16 puntas: los valles interiores forman un círculo de radio ~0.415; el rectángulo queda holgado dentro.
  seal: { x: 0.2, y: 0.23, width: 0.6, height: 0.54 },
  // Hexágono horizontal: evita los vértices laterales de las diagonales izquierda y derecha.
  hexagon: { x: 0.19, y: 0.16, width: 0.62, height: 0.68 },
  // Rombo: cumple |dx| + |dy| = 0.47 < 0.5 en las 4 esquinas.
  diamond: { x: 0.24, y: 0.29, width: 0.52, height: 0.42 },
  // Estrella de 5 puntas: inscrita en el pentágono central (x 0.36..0.64, y 0.38..0.64).
  star: { x: 0.36, y: 0.38, width: 0.28, height: 0.26 },
  // Corazón: queda debajo de la hendidura superior y por encima del vértice inferior.
  heart: { x: 0.23, y: 0.22, width: 0.54, height: 0.38 },
  // Triángulo: zona amplia de la mitad inferior, lejos del vértice superior.
  triangle: { x: 0.3, y: 0.44, width: 0.4, height: 0.44 },
  // Cinta: evita las muescas laterales en V y la ligera curvatura superior e inferior.
  ribbon: { x: 0.11, y: 0.14, width: 0.78, height: 0.66 },
  // Etiqueta de precio: evita la punta izquierda y el orificio circular (x <= 0.25).
  priceTag: { x: 0.29, y: 0.12, width: 0.65, height: 0.76 },
  // Cupón: área principal entre la muesca izquierda (0.12) y la línea punteada derecha (0.73).
  ticket: { x: 0.14, y: 0.1, width: 0.57, height: 0.8 },
  // Cinta adhesiva: evita los bordes dentados en los extremos izquierdo y derecho.
  tapeStrip: { x: 0.08, y: 0.14, width: 0.84, height: 0.72 },
} as const satisfies Record<string, NormalizedBox>;

export type ContentBoxGraphicStyle = keyof typeof shapeContentFractions;

/** Lista de estilos gráficos contenedor que ofrecen caja segura interior `contentBox`. */
export const contentBoxGraphicStyles = Object.keys(shapeContentFractions) as ContentBoxGraphicStyle[];

/** Indica si una capa es una forma vectorial contenedor (sello, círculo, estrella, etiqueta, etc.) con caja interior. */
export function hasShapeContentBox(item: Pick<LayerData, "kind" | "style" | "assetId">): boolean {
  return item.kind === "graphic" && !item.assetId && Object.hasOwn(shapeContentFractions, item.style);
}

/**
 * Calcula la zona segura interior (en píxeles del anuncio) de una forma vectorial contenedor.
 * Descuenta el borde cómic (`badgeBorderWidth`), refleja la caja si la forma está volteada con `flip`/`flipY`
 * (clave en formas asimétricas como `priceTag`, `ticket` o `triangle`) y proyecta el giro de la capa.
 */
export function shapeContentBounds(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "x" | "y" | "width" | "height" | "rotation" | "ink" | "design">,
): Bounds {
  const frac = shapeContentFractions[item.style as ContentBoxGraphicStyle];
  const { strokeWidth } = shapeBorderGeometry(item);
  // Reserva el borde completo hacia adentro para que el texto o elemento centrado no toque el contorno cómic.
  const margin = Math.min(strokeWidth, Math.min(item.width, item.height) * 0.45);
  const innerW = Math.max(1, item.width - margin * 2);
  const innerH = Math.max(1, item.height - margin * 2);
  const { flipX, flipY } = layerFlipState(item);
  const fx = flipX ? 1 - frac.x - frac.width : frac.x;
  const fy = flipY ? 1 - frac.y - frac.height : frac.y;
  const local: Bounds = {
    x: margin + fx * innerW,
    y: margin + fy * innerH,
    width: Math.max(1, frac.width * innerW),
    height: Math.max(1, frac.height * innerH),
  };
  return localBoxOnLayer(item, local);
}

/**
 * Devuelve la zona segura interior (`contentBox`) en píxeles del anuncio para cualquier capa contenedor:
 * globos de cómic, rectángulos gráficos con borde o `padding`, distintivos con relleno o márgenes propios
 * y formas vectoriales contenedor.
 * Devuelve `null` si la capa no define una zona interior propia distinta de su caja exterior.
 */
export function layerContentBounds(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "x" | "y" | "width" | "height" | "rotation" | "ink" | "design">,
): Bounds | null {
  if (acceptsBubbleTail(item)) return bubbleContentBounds(item);
  if (isPlainGraphicRect(item) && ((item.design?.badgeBorderWidth ?? 0) > 0 || (item.design?.padding ?? 0) > 0)) {
    return rectContentBounds(item);
  }
  if (hasBadgeContentBox(item)) return badgeContentBounds(item);
  if (hasShapeContentBox(item)) return shapeContentBounds(item);
  return null;
}
