import { useMemo } from "react";
import { Shape } from "react-konva";
import { backdropBlurPath, backdropBlurRadius } from "./backdropBlur";
import type { LayerData } from "./model";

// Lienzo auxiliar reutilizable para capturar la zona detrás del vidrio sin crear objetos en cada frame.
let scratchCanvas: HTMLCanvasElement | null = null;

/** Devuelve el lienzo temporal redimensionado exactamente al bloque de captura requerido. */
function acquireScratchCanvas(width: number, height: number): HTMLCanvasElement {
  scratchCanvas ??= document.createElement("canvas");
  if (scratchCanvas.width !== width) scratchCanvas.width = width;
  if (scratchCanvas.height !== height) scratchCanvas.height = height;
  return scratchCanvas;
}

/**
 * Dibuja el efecto real de vidrio esmerilado (`design.backdropBlur`) capturando de forma síncrona
 * los píxeles ya pintados detrás de esta capa en el canvas de escena de Konva.
 *
 * Respeta la rotación, el zoom del editor, `pixelRatio`, esquinas redondeadas (`frameCut`) y formas
 * vectoriales/globos/distintivos, rellenando los bordes cuando la capa toca el filo del lienzo
 * para evitar halos oscuros al aplicar `ctx.filter = blur(...)`.
 */
export function BackdropBlurArtwork({ item }: { item: LayerData }) {
  const blur = backdropBlurRadius(item);
  const localPath = useMemo(() => (blur > 0 ? backdropBlurPath(item) : null), [
    blur,
    item.kind,
    item.style,
    item.width,
    item.height,
    item.design?.frameCut,
    item.design?.cornerRadius,
    item.design?.badgeBorderWidth,
    item.design?.bubbleTailSide,
    item.design?.bubbleTailOffset,
    item.design?.flip,
    item.design?.flipY,
  ]);

  if (!(blur > 0) || !localPath) return null;

  return (
    <Shape
      width={item.width}
      height={item.height}
      listening={false}
      sceneFunc={(context) => {
        const rawCtx = (context as unknown as { _context?: CanvasRenderingContext2D })._context;
        if (!rawCtx) return;
        const srcCanvas = rawCtx.canvas;
        if (!srcCanvas || srcCanvas.width < 1 || srcCanvas.height < 1) return;

        // Proyecta las 4 esquinas locales con la transformación física actual (zoom, pixelRatio y rotación).
        const ctm = rawCtx.getTransform();
        const corners = [
          { x: 0, y: 0 },
          { x: item.width, y: 0 },
          { x: item.width, y: item.height },
          { x: 0, y: item.height },
        ].map(({ x, y }) => ({
          x: ctm.a * x + ctm.c * y + ctm.e,
          y: ctm.b * x + ctm.d * y + ctm.f,
        }));

        const minX = Math.floor(Math.min(...corners.map((p) => p.x)));
        const minY = Math.floor(Math.min(...corners.map((p) => p.y)));
        const maxX = Math.ceil(Math.max(...corners.map((p) => p.x)));
        const maxY = Math.ceil(Math.max(...corners.map((p) => p.y)));
        const boxW = maxX - minX;
        const boxH = maxY - minY;
        if (boxW < 1 || boxH < 1) return;

        // Escala el radio de blur a píxeles físicos del canvas de destino.
        const effScale = Math.max(0.1, Math.hypot(ctm.a, ctm.b));
        const physBlur = blur * effScale;
        const pad = Math.max(2, Math.ceil(physBlur * 2.5));
        const bufW = boxW + pad * 2;
        const bufH = boxH + pad * 2;
        const originX = minX - pad;
        const originY = minY - pad;

        // Copia la región subyacente en el buffer auxiliar acotando al área válida del canvas de escena.
        const srcX = Math.max(0, originX);
        const srcY = Math.max(0, originY);
        const srcRight = Math.min(srcCanvas.width, originX + bufW);
        const srcBottom = Math.min(srcCanvas.height, originY + bufH);
        const copyW = srcRight - srcX;
        const copyH = srcBottom - srcY;
        if (copyW < 1 || copyH < 1) return;

        const buf = acquireScratchCanvas(bufW, bufH);
        const bufCtx = buf.getContext("2d");
        if (!bufCtx) return;
        bufCtx.clearRect(0, 0, bufW, bufH);
        const dstOffsetX = srcX - originX;
        const dstOffsetY = srcY - originY;
        bufCtx.drawImage(srcCanvas, srcX, srcY, copyW, copyH, dstOffsetX, dstOffsetY, copyW, copyH);

        // Extiende el último píxel de cada borde cuando la región de blur rebasa el filo del lienzo.
        if (dstOffsetX > 0) {
          bufCtx.drawImage(buf, dstOffsetX, dstOffsetY, 1, copyH, 0, dstOffsetY, dstOffsetX, copyH);
        }
        if (dstOffsetX + copyW < bufW) {
          bufCtx.drawImage(
            buf,
            dstOffsetX + copyW - 1,
            dstOffsetY,
            1,
            copyH,
            dstOffsetX + copyW,
            dstOffsetY,
            bufW - (dstOffsetX + copyW),
            copyH,
          );
        }
        if (dstOffsetY > 0) {
          bufCtx.drawImage(buf, 0, dstOffsetY, bufW, 1, 0, 0, bufW, dstOffsetY);
        }
        if (dstOffsetY + copyH < bufH) {
          bufCtx.drawImage(
            buf,
            0,
            dstOffsetY + copyH - 1,
            bufW,
            1,
            0,
            dstOffsetY + copyH,
            bufW,
            bufH - (dstOffsetY + copyH),
          );
        }

        // Recorta a la silueta local de la tarjeta y respeta la opacidad heredada del <Group> (1 en reposo, animada en fade/fadeUp/popScale).
        rawCtx.save();
        rawCtx.clip(localPath);
        rawCtx.setTransform(1, 0, 0, 1, 0, 0);
        rawCtx.globalCompositeOperation = "source-over";
        rawCtx.filter = `blur(${physBlur.toFixed(2)}px)`;
        rawCtx.drawImage(buf, originX, originY);
        rawCtx.filter = "none";
        rawCtx.restore();
      }}
    />
  );
}
