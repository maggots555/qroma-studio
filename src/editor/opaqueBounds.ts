import { localBoxOnLayer, type Bounds } from "./layerLayout";
import type { LayerData } from "./model";
import { photoCropBox } from "./photoCrop";
import { photoStickerInset, photoStickerProps } from "./photoStyle";

/**
 * Límites de los píxeles visibles (no transparentes) de una foto, expresados como proporciones
 * de 0 a 1 respecto al ancho y alto originales de la imagen.
 */
export type NormalizedOpaqueBounds = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

/**
 * Redondea una proporción normalizada al rango [0, 1] con tres decimales.
 * Tres decimales mantienen una precisión subpíxel en imágenes de hasta 1000 px.
 */
export function normalizedRatio(value: number) {
  return Math.min(1, Math.max(0, Math.round(value * 1000) / 1000));
}

/** Calcula la intersección de dos cajas en píxeles del anuncio, o null si no se traslapan. */
function intersectBounds(a: Bounds, b: Bounds): Bounds | null {
  const left = Math.max(a.x, b.x);
  const top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  if (right <= left || bottom <= top) return null;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * Proyecta los límites visibles normalizados (`opaque`, de 0 a 1) de un recorte transparente
 * a píxeles reales del anuncio, respetando exactamente la misma geometría que `PhotoArtwork`:
 * modo `contain`/`cover`, `photoZoom`, `focusX`/`focusY`, `reflection`, borde `photoStickerWidth`,
 * espejos `flip`/`flipY`, giro `rotation` y el recorte opcional `clipBounds` (`clipTo`).
 *
 * Devuelve `null` si toda la silueta visible quedó fuera del marco o del recorte.
 */
export function photoVisibleBounds(
  item: LayerData,
  imageSize: { width: number; height: number },
  opaque: NormalizedOpaqueBounds,
  clipBounds?: Bounds | null,
): Bounds | null {
  if (item.kind !== "photo" || !(imageSize.width > 0) || !(imageSize.height > 0)) return null;
  const box = photoCropBox(item, imageSize);
  const stickerPad = photoStickerInset(item);
  const sticker = photoStickerProps(item);

  // En modo contain sin marco geométrico, PhotoArtwork reserva el grosor del sticker dentro de la caja.
  let drawX = box.x;
  let drawY = box.y;
  let drawWidth = box.width;
  let drawHeight = box.imageHeight;
  if (stickerPad > 0) {
    const cutoutBox = photoCropBox({
      ...item,
      width: Math.max(1, item.width - stickerPad * 2),
      height: Math.max(1, box.height - stickerPad * 2),
      reflection: false,
    }, imageSize);
    drawX = stickerPad + cutoutBox.x;
    drawY = stickerPad + cutoutBox.y;
    drawWidth = cutoutBox.width;
    drawHeight = cutoutBox.imageHeight;
  }

  // El borde tipo sticker ensancha la silueta visible hacia los cuatro lados en píxeles del anuncio.
  const expand = stickerPad > 0 && sticker ? sticker.width : 0;
  const rawLeft = drawX + opaque.left * drawWidth - expand;
  const rawRight = drawX + opaque.right * drawWidth + expand;
  const rawTop = drawY + opaque.top * drawHeight - expand;
  const rawBottom = drawY + opaque.bottom * drawHeight + expand;

  // Replica el mismo espejo que PhotoArtwork: flip refleja sobre el ancho de la capa y flipY sobre box.height.
  const mirroredLeft = item.design?.flip ? item.width - rawRight : rawLeft;
  const mirroredRight = item.design?.flip ? item.width - rawLeft : rawRight;
  const mirroredTop = item.design?.flipY ? box.height - rawBottom : rawTop;
  const mirroredBottom = item.design?.flipY ? box.height - rawTop : rawBottom;

  const localLeft = Math.max(0, mirroredLeft);
  const localTop = Math.max(0, mirroredTop);
  const localRight = Math.min(item.width, mirroredRight);
  const localBottom = Math.min(box.height, mirroredBottom);
  if (localRight <= localLeft || localBottom <= localTop) return null;

  // Lleva la caja local al espacio del anuncio incluyendo la posición y el giro de la capa.
  const documentBox = localBoxOnLayer(item, {
    x: localLeft,
    y: localTop,
    width: localRight - localLeft,
    height: localBottom - localTop,
  });
  return clipBounds ? intersectBounds(documentBox, clipBounds) : documentBox;
}
