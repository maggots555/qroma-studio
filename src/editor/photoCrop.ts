import type { LayerData } from "./model";
import { reflectionSettings } from "./photoReflection";

export type PhotoCrop = Pick<LayerData, "photoZoom" | "focusX" | "focusY">;
type Size = { width: number; height: number };
type Point = { x: number; y: number };
type Frame = PhotoCrop & Size & Pick<LayerData, "fit" | "reflection" | "design">;

/** Calcula la caja de la imagen en píxeles del marco, antes del recorte y del reflejo. */
export function photoCropBox(frame: Frame, image: Size) {
  // El reflejo ocupa la franja inferior según reflectionHeight (0.22 por defecto, dejando 0.78 para la foto).
  const { enabled, heightFraction } = reflectionSettings(frame);
  const height = enabled ? frame.height * (1 - heightFraction) : frame.height;
  const base = (frame.fit === "cover" ? Math.max : Math.min)(
    frame.width / image.width, height / image.height,
  );
  // El factor opcional conserva el encuadre de los documentos que se guardaron sin zoom.
  const scale = base * (frame.photoZoom ?? 1);
  const width = image.width * scale;
  const imageHeight = image.height * scale;
  const spaceX = frame.width - width;
  const spaceY = height - imageHeight;
  return { width, imageHeight, height, spaceX, spaceY, x: spaceX * frame.focusX, y: spaceY * frame.focusY };
}

/** Convierte un borde deseado en una posición de 0 a 1. Si el eje ya coincide con el marco, conserva la anterior. */
function focusAt(offset: number, space: number, previous: number) {
  // El espacio es negativo cuando la foto rebasa el marco y positivo si hay un hueco.
  return Math.abs(space) < 1e-9 ? previous : Math.min(1, Math.max(0, offset / space));
}

/** Desplaza la foto los píxeles locales del puntero y limita su recorrido a los bordes del encuadre. */
export function movePhotoCrop(frame: Frame, image: Size, delta: Point): PhotoCrop {
  const box = photoCropBox(frame, image);
  return {
    photoZoom: frame.photoZoom,
    focusX: delta.x ? focusAt(box.x + delta.x, box.spaceX, frame.focusX) : frame.focusX,
    focusY: delta.y ? focusAt(box.y + delta.y, box.spaceY, frame.focusY) : frame.focusY,
  };
}

/** Ajusta el factor de zoom alrededor del puntero, en píxeles locales, mientras los bordes lo permitan. */
export function zoomPhotoCrop(frame: Frame, image: Size, photoZoom: number, anchor: Point): PhotoCrop {
  const before = photoCropBox(frame, image);
  const after = photoCropBox({ ...frame, photoZoom }, image);
  // Conserva la proporción de la imagen que estaba bajo el mouse. En la franja reflejada usa el borde de la foto.
  const y = Math.min(anchor.y, before.height);
  return {
    photoZoom,
    focusX: focusAt(anchor.x - (anchor.x - before.x) / before.width * after.width, after.spaceX, frame.focusX),
    focusY: focusAt(y - (y - before.y) / before.imageHeight * after.imageHeight, after.spaceY, frame.focusY),
  };
}
