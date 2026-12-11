import { useMemo } from "react";
import { Image as CanvasImage } from "react-konva";
import { contactShadowLayout, opaqueBounds, paintContactShadow } from "./contactShadow";
import type { LayerData } from "./model";

type PhotoBitmap = CanvasImageSource & { width: number; height: number };

/**
 * Dibuja la sombra de apoyo detrás de la foto, en los mismos píxeles del marco que usa el PNG.
 * Si la fuerza es 0 o la foto no tiene piso visible, no agrega nada.
 */
export function ContactShadow({ item, image }: { item: LayerData; image: PhotoBitmap }) {
  const strength = item.kind === "photo" ? item.contactShadow ?? 0 : 0;
  const shadow = useMemo(() => {
    if (!(strength > 0)) return null;
    const opaque = opaqueBounds(image);
    if (!opaque) return null;
    const layout = contactShadowLayout(item, image, opaque);
    if (!layout) return null;
    return { layout, bitmap: paintContactShadow(layout) };
  }, [
    image, strength, item.width, item.height, item.fit, item.photoZoom,
    item.focusX, item.focusY, item.reflection, item.design?.reflectionHeight, item.design?.flipY,
  ]);
  if (!shadow) return null;
  return (
    <CanvasImage
      image={shadow.bitmap}
      x={shadow.layout.x}
      y={shadow.layout.y}
      width={shadow.layout.width}
      height={shadow.layout.height}
      listening={false}
    />
  );
}
