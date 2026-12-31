import { loadImage, surface } from "./Scene";
import { removeLight } from "./retouchMask";
import { retouchLimits } from "./recipeRetouchSchema";
import { retouchMaxSideForDevice, type SmartBgQuality } from "./smartBgProfile";
import { applyAlphaToMaskPixels } from "./smartBgTensor";
import {
  segmentForegroundRgba,
  type SmartBgOptions,
  type SmartBgProgress,
  type SmartBgResult,
} from "./smartBgEngine";
import type { BrushMode, BrushPoint } from "./RetouchCanvas";

export { retouchLimits };
export type { SmartBgOptions, SmartBgProgress, SmartBgQuality, SmartBgResult };

export type RetouchWork = {
  source: CanvasRenderingContext2D;
  mask: CanvasRenderingContext2D;
};

/**
 * Prepara la foto y su máscara a la misma escala.
 * En escritorio conserva hasta 2000 px en el lado mayor; en teléfonos o equipos con poca RAM
 * limita a 1024 px para proteger la memoria durante el retoque y el historial de deshacer.
 */
export async function prepareRetouch(
  assetId: string,
  maskId: string | null,
  maxSide = retouchMaxSideForDevice(),
): Promise<RetouchWork> {
  const [image, saved] = await Promise.all([
    loadImage(assetId),
    maskId ? loadImage(maskId) : null,
  ]);
  // Se limita el costo de editar la máscara. La foto original se conserva con todas sus medidas.
  const limit = Math.max(1, Math.min(retouchLimits.maxSide, maxSide));
  const scale = Math.min(1, limit / Math.max(image.width, image.height));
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

/**
 * Quita fondos complejos en la máscara usando segmentación local ONNX (WebGPU con respaldo WASM).
 * Conserva la transparencia previa de la foto original y escribe el resultado directo en `work.mask`
 * para que conviva con deshacer, pinceles manuales y el mismo `maskId` del documento v1.
 */
export async function removeComplexBackground(
  { source, mask }: RetouchWork,
  options: SmartBgOptions = {},
): Promise<SmartBgResult> {
  const width = mask.canvas.width;
  const height = mask.canvas.height;
  const sourcePixels = source.getImageData(0, 0, width, height);
  const result = await segmentForegroundRgba(sourcePixels.data, width, height, options);
  const maskPixels = mask.getImageData(0, 0, width, height);
  applyAlphaToMaskPixels(maskPixels.data, result.alpha, sourcePixels.data);
  mask.putImageData(maskPixels, 0, 0);
  return result;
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
