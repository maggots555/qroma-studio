import { useMemo } from "react";
import Konva from "konva";
import { Image as CanvasImage } from "react-konva";
import { surface } from "./photoRender";
import { textExtrusionNodeName, type TextExtrusionPlan } from "./textExtrusion";

// Tope de píxeles por lado del lienzo auxiliar para mantener nitidez 2× sin disparar memoria en carteles grandes.
const maxExtrusionCanvasSide = 2200;

/**
 * Dibuja la extrusión 3D continua detrás de una capa de texto recto (`PlainTextArtwork` o `wordmark`).
 *
 * Pre-renderiza la silueta del texto una sola vez con el mismo motor de wrapping de Konva y la estampa
 * a lo largo de los pasos del vector 3D sobre un único `<Image>`, garantizando opacidad uniforme cuando
 * `textShadowOpacity < 1` y un único nodo ligero en la escena.
 */
export function PlainTextExtrusion({
  x = 0,
  y = 0,
  width,
  height,
  text,
  fontSize,
  fontFamily,
  fontStyle,
  align,
  verticalAlign,
  lineHeight,
  letterSpacing,
  strokeWidth = 0,
  hollow = false,
  extrusion,
}: {
  x?: number;
  y?: number;
  width: number;
  height: number;
  text: string;
  fontSize: number;
  fontFamily: string;
  fontStyle: string;
  align?: string;
  verticalAlign?: string;
  lineHeight?: number;
  letterSpacing?: number;
  strokeWidth?: number;
  hollow?: boolean;
  extrusion: TextExtrusionPlan;
}) {
  const rendered = useMemo(() => {
    if (!text.trim() || !(width > 0) || !(height > 0)) return null;
    // Margen de seguridad para no cortar contornos gruesos ni ascendentes/descendentes del texto.
    const pad = Math.ceil(strokeWidth / 2) + 4;
    const minDx = Math.min(0, extrusion.offsetX);
    const maxDx = Math.max(0, extrusion.offsetX);
    const minDy = Math.min(0, extrusion.offsetY);
    const maxDy = Math.max(0, extrusion.offsetY);
    const outW = Math.max(1, width + (maxDx - minDx) + pad * 2);
    const outH = Math.max(1, height + (maxDy - minDy) + pad * 2);
    const pixelRatio = Math.min(2, maxExtrusionCanvasSide / Math.max(outW, outH));

    // Genera una sola copia de la silueta del texto en el color de la extrusión usando el motor exacto de Konva.
    const probe = new Konva.Text({
      x: pad,
      y: pad,
      width,
      height,
      text,
      fontSize,
      fontFamily,
      fontStyle,
      align,
      verticalAlign,
      lineHeight,
      letterSpacing,
      fill: hollow ? undefined : extrusion.color,
      fillEnabled: !hollow,
      ...(strokeWidth > 0 ? {
        stroke: extrusion.color,
        strokeWidth,
        lineJoin: "round" as const,
      } : {}),
    });

    let stamp: HTMLCanvasElement;
    try {
      stamp = probe.toCanvas({
        x: 0,
        y: 0,
        width: width + pad * 2,
        height: height + pad * 2,
        pixelRatio,
      });
    } finally {
      probe.destroy();
    }

    const canvas = surface(
      Math.max(1, Math.round(outW * pixelRatio)),
      Math.max(1, Math.round(outH * pixelRatio)),
    );
    const ctx = canvas.getContext("2d")!;
    ctx.scale(pixelRatio, pixelRatio);
    const stampW = width + pad * 2;
    const stampH = height + pad * 2;
    const originX = -minDx;
    const originY = -minDy;

    // Estampa el texto desde el extremo lejano hacia el frente para formar un bloque 3D continuo.
    for (const step of extrusion.steps) {
      ctx.drawImage(stamp, originX + step.x, originY + step.y, stampW, stampH);
    }

    return {
      canvas,
      canvasX: minDx - pad,
      canvasY: minDy - pad,
      canvasWidth: outW,
      canvasHeight: outH,
    };
  }, [
    width,
    height,
    text,
    fontSize,
    fontFamily,
    fontStyle,
    align,
    verticalAlign,
    lineHeight,
    letterSpacing,
    strokeWidth,
    hollow,
    extrusion.color,
    extrusion.offsetX,
    extrusion.offsetY,
    extrusion.steps.length,
  ]);

  if (!rendered) return null;
  return (
    <CanvasImage
      name={textExtrusionNodeName}
      x={x + rendered.canvasX}
      y={y + rendered.canvasY}
      width={rendered.canvasWidth}
      height={rendered.canvasHeight}
      image={rendered.canvas}
      opacity={extrusion.opacity}
      listening={false}
    />
  );
}
