import Konva from "konva";
import { bubblePath, isBubbleStyle } from "./bubbleGeometry";
import { handDrawnSpeechBubblePath } from "./handDrawnBorder";
import { graphics, isGraphicStyle } from "./graphics";
import { clipFrameInset } from "./layerClip";
import { layerFlipState } from "./layerFlip";
import type { LayerData } from "./model";
import { isPlainGraphicRect, rectCornerRadius } from "./rectDesign";

/**
 * Construye un `Path2D` local (en píxeles de `frame`) con el contorno interior exacto que recorta a sus capas hijas.
 * Descuenta el borde cómic (`badgeBorderWidth`) para que las capas recortadas nunca pisen el contorno del marco.
 */
export function clipFramePath(frame: LayerData): Path2D {
  const { width: w, height: h, style } = frame;
  const m = Math.min(clipFrameInset(frame), Math.min(w, h) * 0.45);
  const innerW = Math.max(1, w - m * 2);
  const innerH = Math.max(1, h - m * 2);

  if (isPlainGraphicRect(frame)) {
    const path = new Path2D();
    const radius = Math.max(0, Math.min(rectCornerRadius(frame) - m, Math.min(innerW, innerH) / 2));
    if (radius > 0 && typeof path.roundRect === "function") {
      path.roundRect(m, m, innerW, innerH, radius);
    } else {
      path.rect(m, m, innerW, innerH);
    }
    return path;
  }

  if (style === "circle") {
    const path = new Path2D();
    path.ellipse(w / 2, h / 2, innerW / 2, innerH / 2, 0, 0, Math.PI * 2);
    return path;
  }

  if (isBubbleStyle(style)) {
    // Reutiliza la misma geometría paramétrica (o trazo handDrawn) del globo descontando el borde.
    const path = style === "speechBubble" && frame.design?.handDrawn
      ? handDrawnSpeechBubblePath(w, h, frame.design, m, frame.id || frame.name)
      : bubblePath(style, w, h, frame.design, m);
    return new Path2D(path);
  }

  if (isGraphicStyle(style)) {
    const graphic = graphics[style];
    const source = new Path2D(graphic.path);
    const scaled = new Path2D();
    const { flipX, flipY } = layerFlipState(frame);
    const sx = innerW / Math.max(1, graphic.width);
    const sy = innerH / Math.max(1, graphic.height);
    // Refleja el contorno cuando el marco vectorial usa flip o flipY para coincidir exactamente con GraphicArtwork.
    const matrix = new DOMMatrix()
      .translate(flipX ? w - m : m, flipY ? h - m : m)
      .scale(flipX ? -sx : sx, flipY ? -sy : sy);
    scaled.addPath(source, matrix);
    return scaled;
  }

  const fallback = new Path2D();
  fallback.rect(0, 0, w, h);
  return fallback;
}

/** Calcula la matriz de transformación del marco en el espacio del lienzo, leyendo el nodo en vivo durante arrastres. */
function liveFrameTransform(frame: LayerData, node: Konva.Node): Konva.Transform {
  const parent = node.getParent();
  const sibling = parent?.getChildren().find((child) => child.id() === frame.id);
  if (sibling) return sibling.getTransform();
  // Si el marco está oculto o aún no se montó, arma su transformación directamente con los datos del documento.
  const transform = new Konva.Transform();
  transform.translate(frame.x, frame.y);
  if (frame.rotation) transform.rotate((frame.rotation * Math.PI) / 180);
  return transform;
}

/**
 * Devuelve la función `clipFunc` de Konva para recortar una capa dentro de su marco `frame`.
 * Transforma un `Path2D` en memoria sin mutar el contexto 2D, manteniendo sincronizado el recorte
 * en tiempo real al arrastrar, rotar o escalar tanto la capa como su marco.
 */
export function layerClipFunc(frame: LayerData) {
  const localPath = clipFramePath(frame);
  return (_context: Konva.Context, node: Konva.Node): [Path2D] => {
    const toFrame = node.getTransform().copy().invert().multiply(liveFrameTransform(frame, node));
    const [a, b, c, d, e, f] = toFrame.getMatrix();
    const transformed = new Path2D();
    transformed.addPath(localPath, new DOMMatrix([a, b, c, d, e, f]));
    return [transformed];
  };
}
