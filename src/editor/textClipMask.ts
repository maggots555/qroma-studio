import Konva from "konva";
import { layoutCurvedText } from "./curvedTextLayout";
import type { LayerData } from "./model";
import { hasCurvedText } from "./textCurve";
import { fitTextSize, textFitSettings } from "./textFit";
import { isTextHollow, textHollowStrokeWidth } from "./textHollow";
import { effectiveVerticalAlign } from "./textVerticalAlign";
import { canvasFontSpec } from "./typography";
import { hasWordText, layoutWordText } from "./wordTextLayout";

/**
 * Renderizado de máscara tipográfica en Canvas 2D para capas recortadas con `clipTo` hacia una capa `text`.
 *
 * Usa exactamente el mismo cálculo de renglones, ajuste de tamaño y rotación por glifo que `TextArtwork`,
 * `WordTextArtwork` y `CurvedTextArtwork`, garantizando que la silueta de recorte coincida píxel a píxel
 * con la capa de texto (recta, con estilos por palabra o curva) tanto en el editor como en el PNG final.
 */

/**
 * Dibuja la silueta opaca de una capa de texto (`frame`) dentro de un contexto Canvas 2D ya transformado
 * al espacio local del texto. Rellena únicamente los glifos en blanco opaco (`#ffffff`).
 */
function paintTextSilhouette(ctx: CanvasRenderingContext2D, frame: LayerData) {
  if (!frame.text.trim()) return;
  const hollow = isTextHollow(frame);

  // 1. Texto curvo: traza glifo por glifo con la misma posición y rotación que CurvedTextArtwork.
  if (hasCurvedText(frame)) {
    const layout = layoutCurvedText(frame);
    ctx.save();
    if (!layout.fits) {
      ctx.beginPath();
      ctx.rect(0, 0, frame.width, frame.height);
      ctx.clip();
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#ffffff";
    ctx.lineJoin = "round";
    if (hollow) ctx.lineWidth = textHollowStrokeWidth(frame.design, layout.fontSize);
    const ctxWithSpacing = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
    ctxWithSpacing.letterSpacing = "0px";
    for (const line of layout.lines) {
      for (const glyph of line.glyphs) {
        ctx.save();
        ctx.translate(glyph.x, glyph.y);
        ctx.rotate(glyph.rotation);
        ctx.font = canvasFontSpec(layout.family, glyph.bold, glyph.fontSize, glyph.italic);
        if (hollow) ctx.strokeText(glyph.char, 0, 0);
        else ctx.fillText(glyph.char, 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
    return;
  }

  // 2. Texto con estilos por palabra: usa exactamente layoutWordText para respetar tamaños, negritas y cursivas.
  if (hasWordText(frame)) {
    const layout = layoutWordText(frame);
    ctx.save();
    if (!layout.fits) {
      ctx.beginPath();
      ctx.rect(0, 0, frame.width, frame.height);
      ctx.clip();
    }
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#ffffff";
    ctx.lineJoin = "round";
    if (hollow) ctx.lineWidth = textHollowStrokeWidth(frame.design, layout.fontSize);
    const ctxWithSpacing = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
    for (const line of layout.lines) {
      for (const word of line.words) {
        ctx.font = canvasFontSpec(layout.family, word.bold, word.fontSize, word.italic);
        ctxWithSpacing.letterSpacing = `${word.fontSize * layout.tracking}px`;
        if (hollow) ctx.strokeText(word.text, line.x + word.x, line.baseline);
        else ctx.fillText(word.text, line.x + word.x, line.baseline);
      }
    }
    ctx.restore();
    return;
  }

  // 3. Texto recto estándar: usa Konva.Text offscreen para coincidir exactamente con el envoltorio de PlainTextArtwork.
  const { width, height, fontSize, align, text } = frame;
  const { fontFamily, fontStyle, lineHeight, tracking } = textFitSettings(frame);
  const verticalAlign = effectiveVerticalAlign(frame);
  const fitted = fitTextSize(text, width, height, fontSize, fontFamily, fontStyle, lineHeight, tracking);
  const probe = new Konva.Text({
    text,
    width,
    height,
    fontSize: fitted,
    fontFamily,
    fontStyle,
    ...(hollow
      ? { fillEnabled: false, stroke: "#ffffff", strokeWidth: textHollowStrokeWidth(frame.design, fitted), lineJoin: "round" as const }
      : { fill: "#ffffff" }),
    align,
    verticalAlign,
    lineHeight,
    letterSpacing: fitted * tracking,
  });
  try {
    const rendered = probe.toCanvas({ x: 0, y: 0, width: Math.ceil(width), height: Math.ceil(height), pixelRatio: 1 });
    ctx.drawImage(rendered, 0, 0);
  } finally {
    probe.destroy();
  }
}

/**
 * Construye un lienzo de máscara de `pixelWidth × pixelHeight` donde el canal alfa representa las letras
 * de `frame` proyectadas en el espacio local de la capa hija mediante `childToFrameMatrix` y `pixelRatio`.
 */
export function buildTextMaskCanvas(
  frame: LayerData,
  pixelWidth: number,
  pixelHeight: number,
  childToFrameMatrix: readonly [number, number, number, number, number, number],
  pixelRatio: number,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, pixelWidth);
  canvas.height = Math.max(1, pixelHeight);
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.save();
  // Escala a píxeles del caché de la hija y aplica la matriz relativa hacia el marco de texto.
  ctx.scale(pixelRatio, pixelRatio);
  const [a, b, c, d, e, f] = childToFrameMatrix;
  ctx.transform(a, b, c, d, e, f);
  paintTextSilhouette(ctx, frame);
  ctx.restore();
  return canvas;
}

/**
 * Multiplica el canal alfa de `imageData` por la opacidad de la máscara tipográfica `maskCanvas`.
 * Conserva el suavizado subpíxel (anti-aliasing) de las letras sin alterar los colores RGB de la capa hija.
 */
export function applyTextMaskToImageData(
  imageData: ImageData,
  maskCanvas: HTMLCanvasElement,
) {
  const maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true });
  if (!maskCtx) return;
  const maskData = maskCtx.getImageData(0, 0, imageData.width, imageData.height).data;
  const target = imageData.data;
  for (let i = 3; i < target.length; i += 4) {
    const maskAlpha = maskData[i];
    if (maskAlpha === 0) {
      target[i] = 0;
    } else if (maskAlpha < 255) {
      target[i] = Math.round((target[i] * maskAlpha) / 255);
    }
  }
}
