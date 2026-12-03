import { loadImage, surface } from "./Scene";
import { removeLight } from "./retouchMask";
import type { BrushMode, BrushPoint } from "./RetouchCanvas";

export type RetouchWork = {
  source: CanvasRenderingContext2D;
  mask: CanvasRenderingContext2D;
};

// El diálogo y la composición por programa comparten las medidas del pincel y la tolerancia del fondo.
export const retouchLimits = {
  maxSide: 2000,
  brush: { min: 1, max: 150 },
  tolerance: { min: 5, max: 110 },
};

/** Prepara la foto y su máscara a la misma escala. El lado mayor conserva hasta 2000 píxeles. */
export async function prepareRetouch(assetId: string, maskId: string | null): Promise<RetouchWork> {
  const [image, saved] = await Promise.all([
    loadImage(assetId),
    maskId ? loadImage(maskId) : null,
  ]);
  // Se limita el costo de editar la máscara. La foto original se conserva con todas sus medidas.
  const scale = Math.min(1, retouchLimits.maxSide / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const source = surface(width, height).getContext("2d", { willReadFrequently: true })!;
  const mask = surface(width, height).getContext("2d", { willReadFrequently: true })!;
  source.drawImage(image, 0, 0, width, height);
  if (saved) mask.drawImage(saved, 0, 0, width, height);
  else {
    // Blanco opaco significa que toda la foto puede verse antes del primer retoque.
    mask.fillStyle = "white";
    mask.fillRect(0, 0, width, height);
  }
  return { source, mask };
}

/** Quita de la máscara el fondo claro conectado al borde usando la tolerancia elegida. */
export function clearLightBackground(
  { source, mask }: RetouchWork,
  tolerance: number,
  pixels = mask.getImageData(0, 0, mask.canvas.width, mask.canvas.height),
) {
  const { width, height } = pixels;
  removeLight(source.getImageData(0, 0, width, height), pixels, tolerance);
  mask.putImageData(pixels, 0, 0);
}

/** Pinta un punto o segmento que borra o recupera alfa. El diámetro y los puntos van en píxeles de la máscara. */
export function paintMask(
  ctx: CanvasRenderingContext2D,
  tool: BrushMode,
  size: number,
  point: BrushPoint,
  last?: BrushPoint,
) {
  ctx.save();
  // Recuperar repone blanco opaco en la máscara para que reaparezcan los píxeles originales.
  ctx.globalCompositeOperation = tool === "erase" ? "destination-out" : "source-over";
  ctx.strokeStyle = ctx.fillStyle = "white";
  ctx.lineWidth = size;
  ctx.lineCap = "round";
  ctx.beginPath();
  if (last && (last.x !== point.x || last.y !== point.y)) {
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
  } else if (!last) {
    ctx.arc(point.x, point.y, size / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
