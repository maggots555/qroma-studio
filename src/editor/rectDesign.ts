import { borderDashPattern } from "./badgeBorder";
import { resolveCornerRadiusPx } from "./cornerRadius";
import { localBoxOnLayer, type Bounds } from "./layerLayout";
import type { LayerData } from "./model";

/**
 * Indica si la capa es un rectángulo gráfico básico (sin imagen) que admite esquinas redondeadas y borde.
 * Los fondos sólidos y las formas complejas quedan fuera de esta regla.
 */
export function isPlainGraphicRect(item: Pick<LayerData, "kind" | "style" | "assetId">) {
  return item.kind === "graphic" && item.style === "plain" && !item.assetId;
}

/**
 * Calcula el radio de esquinas redondeadas en píxeles del anuncio a partir de `design.cornerRadius`
 * (cuando está fijado en px) o `design.frameCut` (0 a 50 % del lado más corto).
 * Devuelve 0 cuando ninguno está definido para no alterar diseños anteriores.
 */
export function rectCornerRadius(item: Pick<LayerData, "kind" | "style" | "assetId" | "width" | "height" | "design">) {
  if (!isPlainGraphicRect(item)) return 0;
  const cut = item.design?.frameCut ?? 0;
  const proportional = cut > 0 ? Math.min(item.width, item.height) * (Math.min(50, cut) / 100) : 0;
  return resolveCornerRadiusPx(item, proportional);
}

/**
 * Devuelve el borde y el desplazamiento interior en píxeles para dibujar un rectángulo gráfico sin que
 * el trazo sobresalga de la caja de la capa. Si el borde está apagado, devuelve strokeWidth 0 e inset 0.
 */
export function rectBorderGeometry(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "width" | "height" | "ink" | "design">,
): { strokeWidth: number; inset: number; stroke: string | undefined; dash?: number[] } {
  const rawWidth = isPlainGraphicRect(item) ? (item.design?.badgeBorderWidth ?? 0) : 0;
  if (!(rawWidth > 0)) return { strokeWidth: 0, inset: 0, stroke: undefined };
  const shortest = Math.min(item.width, item.height);
  const strokeWidth = Math.min(rawWidth, shortest * 0.4);
  const dash = borderDashPattern(item.design?.badgeBorderDash, strokeWidth);
  return {
    strokeWidth,
    inset: strokeWidth / 2,
    stroke: item.design?.badgeBorderColor ?? item.ink,
    ...(dash ? { dash } : {}),
  };
}

/**
 * Calcula la zona segura interior (en coordenadas del diseño) de un rectángulo gráfico `plain`
 * descontando el grosor de su borde exterior (`strokeWidth`) y su relleno interior (`design.padding`)
 * por cada lado, garantizando al menos 1 × 1 px útiles aunque el margen sea grande.
 * Permite anclar o medir capas dentro de una tarjeta o viñeta sin pisar nunca el borde ni calcular márgenes a mano.
 */
export function rectContentBounds(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "x" | "y" | "width" | "height" | "rotation" | "ink" | "design">,
): Bounds {
  const { strokeWidth } = rectBorderGeometry(item);
  const padding = Math.max(0, item.design?.padding ?? 0);
  const insetX = Math.min(strokeWidth + padding, Math.max(0, (item.width - 1) / 2));
  const insetY = Math.min(strokeWidth + padding, Math.max(0, (item.height - 1) / 2));
  const innerW = Math.max(1, item.width - insetX * 2);
  const innerH = Math.max(1, item.height - insetY * 2);
  return localBoxOnLayer(item, { x: insetX, y: insetY, width: innerW, height: innerH });
}
