import type { Context } from "konva/lib/Context";
import { resolveCornerRadiusPx } from "./cornerRadius";
import { photoFrames } from "./designs";
import type { LayerData } from "./model";
import { decorativePhotoLayout, isDecorativePhotoFrame } from "./photoDecorativeFrames";
import { tracePhotoBlob, tracePhotoStamp, tracePhotoTorn } from "./photoFrameShapes";

/**
 * Ajusta el alto usado por el marco al alto real del cuerpo fotográfico (sin la franja de reflejo),
 * evitando que el recorte o el borde del marco envuelvan el reflejo inferior.
 */
export function photoFrameBodyLayer(item: LayerData, bodyHeight?: number): LayerData {
  if (bodyHeight === undefined || Math.abs(bodyHeight - item.height) < 0.01) return item;
  return { ...item, height: Math.max(1, bodyHeight) };
}

/** Prepara el recorte del marco en píxeles. Se usa para la foto, su reflejo y el marcador de imagen. */
export function photoFrameClip(item: LayerData) {
  const { kind, style, width, height, design } = item;
  if (kind !== "photo" || style === "plain" || !photoFrames.some(({ id }) => id === style)) return undefined;
  const halfSide = Math.min(width, height) / 2;

  /** Traza el contorno visible de la foto sin alterar sus píxeles ni su escala de encuadre. */
  function trace(context: Context) {
    if (style === "photoRound" || style === "photoOval") {
      const radiusX = style === "photoRound" ? halfSide : width / 2;
      const radiusY = style === "photoRound" ? halfSide : height / 2;
      context.ellipse(width / 2, height / 2, radiusX, radiusY, 0, 0, Math.PI * 2);
    } else if (style === "photoArch") {
      // Media elipse arriba y laterales rectos abajo, como un arco. El alto del arco cabe en la caja.
      context.ellipse(width / 2, halfSide, width / 2, halfSide, 0, Math.PI, 2 * Math.PI);
      context.lineTo(width, height);
      context.lineTo(0, height);
    } else if (style === "photoStamp") {
      tracePhotoStamp(context, width, height);
    } else if (style === "photoTorn") {
      tracePhotoTorn(context, width, height);
    } else if (style === "photoBlob") {
      tracePhotoBlob(context, width, height);
    } else if (isDecorativePhotoFrame(style)) {
      const { outerRadius } = decorativePhotoLayout(style, width, height);
      context.roundRect(0, 0, width, height, outerRadius);
    } else {
      // En photoRounded, cornerRadius (px fijos) manda si se definió; si no, usa el porcentaje del lado corto.
      const cut = halfSide * 2 * (design?.frameCut ?? 18) / 100;
      if (style === "photoRounded") {
        context.roundRect(0, 0, width, height, resolveCornerRadiusPx(item, cut));
      } else {
        context.moveTo(cut, 0);
        context.lineTo(width - cut, 0);
        context.lineTo(width, cut);
        context.lineTo(width, height - cut);
        context.lineTo(width - cut, height);
        context.lineTo(cut, height);
        context.lineTo(0, height - cut);
        context.lineTo(0, cut);
      }
    }
    context.closePath();
  }

  return trace;
}
