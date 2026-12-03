import type Konva from "konva";
import type { Bounds } from "./layerLayout";

/** Comprueba cuánto trazo de un conector ocupa la caja de una palabra, en píxeles del anuncio. */
export function connectorCoversWord(node: Konva.Node, word: Bounds, minimumPx: number) {
  const stage = node.getStage();
  if (!stage) return false;
  const scale = stage.scaleX();
  const x = Math.max(0, Math.floor(word.x * scale));
  const y = Math.max(0, Math.floor(word.y * scale));
  const width = Math.min(stage.width(), Math.ceil((word.x + word.width) * scale)) - x;
  const height = Math.min(stage.height(), Math.ceil((word.y + word.height) * scale)) - y;
  if (width <= 0 || height <= 0) return false;

  // Una diagonal solo puede tapar una palabra donde hay tinta real, incluso si su caja abarca todo el título.
  const canvas = node.toCanvas({ x, y, width, height, pixelRatio: 1 });
  const pixels = canvas.getContext("2d")!.getImageData(0, 0, width, height).data;
  let left = width, right = -1, top = height, bottom = -1;
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      if (pixels[(row * width + column) * 4 + 3] < 128) continue;
      left = Math.min(left, column);
      right = Math.max(right, column);
      top = Math.min(top, row);
      bottom = row;
    }
    if (right - left + 1 >= minimumPx * scale && bottom - top + 1 >= minimumPx * scale) return true;
  }
  return false;
}
