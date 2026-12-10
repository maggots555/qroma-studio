import type { LayerData } from "./model";

/**
 * Indica si la capa es un rectángulo gráfico básico (sin imagen) que admite esquinas redondeadas y borde.
 * Los fondos sólidos y las formas complejas quedan fuera de esta regla.
 */
export function isPlainGraphicRect(item: Pick<LayerData, "kind" | "style" | "assetId">) {
  return item.kind === "graphic" && item.style === "plain" && !item.assetId;
}

/**
 * Calcula el radio de esquinas redondeadas en píxeles del anuncio a partir de `design.frameCut` (0 a 50 %
 * del lado más corto). Devuelve 0 cuando el campo no está definido para no alterar diseños anteriores.
 */
export function rectCornerRadius(item: Pick<LayerData, "kind" | "style" | "assetId" | "width" | "height" | "design">) {
  if (!isPlainGraphicRect(item)) return 0;
  const cut = item.design?.frameCut ?? 0;
  if (!(cut > 0)) return 0;
  return Math.min(item.width, item.height) * (Math.min(50, cut) / 100);
}

/**
 * Devuelve el borde y el desplazamiento interior en píxeles para dibujar un rectángulo gráfico sin que
 * el trazo sobresalga de la caja de la capa. Si el borde está apagado, devuelve strokeWidth 0 e inset 0.
 */
export function rectBorderGeometry(item: Pick<LayerData, "kind" | "style" | "assetId" | "width" | "height" | "ink" | "design">) {
  const rawWidth = isPlainGraphicRect(item) ? (item.design?.badgeBorderWidth ?? 0) : 0;
  if (!(rawWidth > 0)) return { strokeWidth: 0, inset: 0, stroke: undefined as string | undefined };
  const shortest = Math.min(item.width, item.height);
  const strokeWidth = Math.min(rawWidth, shortest * 0.4);
  return {
    strokeWidth,
    inset: strokeWidth / 2,
    stroke: item.design?.badgeBorderColor ?? item.ink,
  };
}
