import { hasBrandArtwork } from "./designs";
import type { LayerData } from "./model";

// Límites y valores iniciales del reflejo. Sus valores base conservan el aspecto de los documentos v1 previos.
export const reflectionOpacityLimits = { min: 0.05, max: 0.8 } as const;
export const reflectionHeightLimits = { min: 0.1, max: 0.5 } as const;
export const defaultReflectionOpacity = 0.22;
export const defaultReflectionHeight = 0.22;

type ReflectionLayer = Pick<LayerData, "kind" | "style" | "assetId">;
type ReflectionSource = Pick<LayerData, "reflection" | "design">;

/** Indica si una capa de imagen admite ajustes de opacidad y altura de reflejo. */
export function acceptsReflectionSettings(item: ReflectionLayer) {
  return item.kind === "photo" || (item.kind === "logo" && !hasBrandArtwork(item as LayerData));
}

/** Retira los ajustes de reflejo de design cuando un logo deja de ser imagen para pasar a marca dibujada. */
export function stripReflectionDesign(design: LayerData["design"]): LayerData["design"] {
  if (!design || (design.reflectionOpacity === undefined && design.reflectionHeight === undefined)) return design;
  const next = { ...design };
  delete next.reflectionOpacity;
  delete next.reflectionHeight;
  return Object.keys(next).length ? next : undefined;
}

/**
 * Devuelve la configuración efectiva del reflejo a partir de los campos opcionales de design.
 * Cuando design omite un parámetro, conserva el 22 % de opacidad y el 22 % de altura originales.
 */
export function reflectionSettings(item: ReflectionSource) {
  return {
    enabled: Boolean(item.reflection),
    opacity: item.design?.reflectionOpacity ?? defaultReflectionOpacity,
    heightFraction: item.design?.reflectionHeight ?? defaultReflectionHeight,
  };
}

/**
 * Calcula las coordenadas de origen para reflejar el cuerpo de la foto justo debajo de `bodyHeight`.
 * Cuando `usesFramedBody` es true, `framedCanvas` ya incluye recorte, papel, borde y espejo, por lo que
 * se refleja tal cual desde `(0, bodyHeight)` sin volver a aplicar `flipY`.
 */
export function reflectionDrawFrame(params: {
  width: number;
  reflectionHeight: number;
  bodyHeight: number;
  drawX: number;
  drawY: number;
  drawWidth: number;
  drawHeight: number;
  opacity: number;
  flipY: boolean;
  usesFramedBody: boolean;
}) {
  const { width, reflectionHeight, bodyHeight, drawX, drawY, drawWidth, drawHeight, opacity, flipY, usesFramedBody } = params;
  if (usesFramedBody) {
    return { width, height: reflectionHeight, x: 0, y: bodyHeight, imageWidth: width, imageHeight: bodyHeight, opacity, flipY: false };
  }
  return { width, height: reflectionHeight, x: drawX, y: flipY ? drawY : bodyHeight - drawY, imageWidth: drawWidth, imageHeight: drawHeight, opacity, flipY };
}

/**
 * Dibuja la franja reflejada de una foto sobre un lienzo auxiliar con desvanecimiento vertical suave
 * hacia transparente para que el reflejo se funda con el fondo sin cortes bruscos.
 */
export function renderReflectionSurface(
  image: HTMLImageElement | HTMLCanvasElement,
  frame: {
    width: number;
    height: number;
    x: number;
    y: number;
    imageWidth: number;
    imageHeight: number;
    opacity: number;
    flipY?: boolean;
  },
): HTMLCanvasElement | null {
  const canvasWidth = Math.max(1, Math.ceil(frame.width));
  const canvasHeight = Math.max(1, Math.ceil(frame.height));
  if (!(frame.width > 0) || !(frame.height > 0)) return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvasWidth;
  canvas.height = canvasHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Dibuja la copia reflejada alineada a la base de la foto principal (derecha si la foto ya venía volteada en Y).
  ctx.save();
  if (frame.flipY) {
    ctx.drawImage(image, frame.x, frame.y, frame.imageWidth, frame.imageHeight);
  } else {
    ctx.translate(frame.x, frame.y);
    ctx.scale(1, -1);
    ctx.drawImage(image, 0, 0, frame.imageWidth, frame.imageHeight);
  }
  ctx.restore();

  // Aplica una máscara de degradado vertical para desvanecer suavemente hasta transparencia total.
  ctx.globalCompositeOperation = "destination-in";
  const fade = ctx.createLinearGradient(0, 0, 0, frame.height);
  fade.addColorStop(0, `rgba(0, 0, 0, ${frame.opacity})`);
  fade.addColorStop(0.45, `rgba(0, 0, 0, ${frame.opacity * 0.42})`);
  fade.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  return canvas;
}
