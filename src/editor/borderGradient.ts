import type { z } from "zod";
import { acceptsBadgeBorder } from "./badgeBorder";
import type { LayerData } from "./model";

/**
 * Cálculo puro de bordes con degradado lineal (`design.badgeBorderEndColor`) para Konva y Canvas 2D.
 *
 * Permite dar un acabado de vidrio iluminado (*glass border*) o contorno bicolor a tarjetas `plain`,
 * paneles con `backdropBlur`, fotografías con cualquier marco, distintivos rellenos, globos y formas vectoriales.
 * Reutiliza `design.badgeBorderColor` (o `ink`) como color inicial y `design.angle` (45° por defecto) como dirección.
 */

/** Ángulo diagonal por defecto (45°, superior izquierda -> inferior derecha) para simular luz de esquina en vidrio. */
export const defaultBorderGradientAngle = 45;

/** Color final sugerido al activar el borde degradado por primera vez en el inspector. */
export const defaultBorderGradientEnd = "#ffffff";

/** Devuelve el ángulo en grados efectivo para el degradado del borde de la capa. */
export function borderGradientAngleOf(item: Pick<LayerData, "design">): number {
  return item.design?.angle ?? defaultBorderGradientAngle;
}

/** Indica si la capa tiene activo un borde exterior con degradado lineal de dos colores. */
export function hasBorderGradient(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "design">,
): boolean {
  return acceptsBadgeBorder(item)
    && (item.design?.badgeBorderWidth ?? 0) > 0
    && Boolean(item.design?.badgeBorderEndColor);
}

/**
 * Proyecta un ángulo en grados sobre una caja `width × height` para calcular los extremos
 * de un degradado lineal que cubra por completo las cuatro esquinas del borde.
 */
export function strokeLinearGradientEndpoints(width: number, height: number, angle: number) {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const radians = (angle * Math.PI) / 180;
  const dx = Math.cos(radians);
  const dy = Math.sin(radians);
  const reach = (Math.abs(dx) * w + Math.abs(dy) * h) / 2;
  return {
    start: { x: w / 2 - dx * reach, y: h / 2 - dy * reach },
    end: { x: w / 2 + dx * reach, y: h / 2 + dy * reach },
  };
}

/**
 * Devuelve las propiedades de pintura de trazo para Konva (`<Rect>`, `<Path>`, `<Line>`, `<Shape>`):
 * - Si existe `badgeBorderEndColor`, entrega el degradado lineal proyectado sobre `width × height`.
 * - Si no existe, entrega `{ stroke: startColor }` idéntico al comportamiento sólido tradicional.
 */
export function borderStrokePaintProps(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "ink" | "design">,
  width: number,
  height: number,
  fallbackStroke?: string,
): Record<string, unknown> {
  const startColor = fallbackStroke ?? item.design?.badgeBorderColor ?? item.ink;
  const endColor = item.design?.badgeBorderEndColor;
  if (!endColor || !acceptsBadgeBorder(item)) {
    return { stroke: startColor };
  }
  const { start, end } = strokeLinearGradientEndpoints(width, height, borderGradientAngleOf(item));
  return {
    strokeLinearGradientStartPoint: start,
    strokeLinearGradientEndPoint: end,
    strokeLinearGradientColorStops: [0, startColor, 1, endColor],
  };
}

/**
 * Construye un `CanvasGradient` lineal para pintar bordes degradados en `CanvasRenderingContext2D`
 * (por ejemplo dentro de `renderFramedPhotoSurface` en fotografías con marco, sombra o viñeta).
 */
export function createCanvasBorderGradient(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  startColor: string,
  endColor: string,
  angle: number,
): CanvasGradient {
  const { start, end } = strokeLinearGradientEndpoints(width, height, angle);
  const gradient = ctx.createLinearGradient(start.x, start.y, end.x, end.y);
  gradient.addColorStop(0, startColor);
  gradient.addColorStop(1, endColor);
  return gradient;
}

/**
 * Valida dentro de `documentSchema` que `badgeBorderWidth` y `badgeBorderEndColor` solo existan
 * en capas que admiten borde configurable (`acceptsBadgeBorder`).
 */
export function validateBadgeBorder(
  item: LayerData,
  index: number,
  ctx: z.RefinementCtx,
) {
  if ((item.design?.badgeBorderWidth ?? 0) > 0 && !acceptsBadgeBorder(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "badgeBorderWidth"],
      message: "Usa el borde en una foto, una placa rellena, un rectángulo gráfico, un globo o una forma vectorial rellena sin imagen",
    });
  }
  if (item.design?.badgeBorderEndColor !== undefined && !acceptsBadgeBorder(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "badgeBorderEndColor"],
      message: "Usa el color final del borde en una foto, una placa rellena, un rectángulo gráfico, un globo o una forma vectorial rellena sin imagen",
    });
  }
}
