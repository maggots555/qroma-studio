import type { z } from "zod";
import { isBorderedGraphicStyle } from "./badgeBorder";
import { badgeCornerRadius } from "./badgeLayout";
import { acceptsBubbleTail } from "./bubbleGeometry";
import { isChartStyle } from "./chartGeometry";
import { clipFramePath } from "./layerClipDraw";
import type { LayerData } from "./model";
import { isProgressBarStyle } from "./progressBarGeometry";
import { isRatingStarsStyle } from "./ratingStarsGeometry";
import { isPlainGraphicRect } from "./rectDesign";

/**
 * Reglas puras y cálculo de silueta para el efecto de vidrio esmerilado (`design.backdropBlur`).
 *
 * A diferencia de `design.blur` (que difumina la forma en sí), `backdropBlur` desenfoca
 * las capas que quedaron dibujadas *detrás* de una tarjeta, distintivo o forma rellena,
 * permitiendo combinar un tinte semitransparente (`color` + `opacity`) y borde nítido encima.
 */

/** Rango permitido para el desenfoque de fondo en píxeles del anuncio: 0 lo apaga y 60 crea vidrio muy difuso. */
export const backdropBlurLimits = { min: 0, max: 60 } as const;

/** Opacidad sugerida al activar vidrio esmerilado desde el inspector si la capa estaba totalmente opaca (100 %). */
export const defaultGlassOpacity = 0.28;

/**
 * Indica si la capa admite vidrio esmerilado (`design.backdropBlur`).
 * Aplica a rectángulos `plain`, globos, formas cerradas rellenas (excluyendo barras/gráficas)
 * y distintivos `plain`/`badgeSquare` sin imagen.
 */
export function acceptsBackdropBlur(
  item: Pick<LayerData, "kind" | "style" | "assetId">,
): boolean {
  if (item.assetId) return false;
  if (item.kind === "badge") return item.style === "plain" || item.style === "badgeSquare";
  if (item.kind !== "graphic") return false;
  if (isProgressBarStyle(item.style) || isRatingStarsStyle(item.style) || isChartStyle(item.style)) return false;
  return isPlainGraphicRect(item) || acceptsBubbleTail(item) || isBorderedGraphicStyle(item.style);
}

/**
 * Devuelve el radio efectivo de vidrio esmerilado en píxeles del anuncio, o `0` si está apagado,
 * si la capa no lo admite o si la opacidad es `0` (capa completamente oculta).
 */
export function backdropBlurRadius(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "opacity" | "design">,
): number {
  if (!acceptsBackdropBlur(item) || item.opacity <= 0) return 0;
  const raw = item.design?.backdropBlur ?? 0;
  if (!(raw > 0)) return 0;
  return Math.min(backdropBlurLimits.max, raw);
}

/**
 * Construye el `Path2D` local (en píxeles de la capa) que recorta el área de vidrio esmerilado.
 * Reutiliza la geometría exacta de `clipFramePath` para formas gráficas y el radio de esquina
 * real (`badgeCornerRadius`) para distintivos `plain` y `badgeSquare`.
 */
export function backdropBlurPath(item: LayerData): Path2D {
  if (item.kind === "badge") {
    const path = new Path2D();
    const radius = badgeCornerRadius(item);
    if (radius > 0 && typeof path.roundRect === "function") {
      path.roundRect(0, 0, item.width, item.height, radius);
    } else {
      path.rect(0, 0, item.width, item.height);
    }
    return path;
  }
  return clipFramePath(item);
}

/**
 * Escala el radio de vidrio esmerilado (`design.backdropBlur`) proporcionalmente al redimensionar el lienzo.
 */
export function scaledBackdropBlurDesign(
  design: LayerData["design"],
  scale: number,
): Partial<NonNullable<LayerData["design"]>> {
  if (!design?.backdropBlur || !(design.backdropBlur > 0)) return {};
  const rounded = Math.round(design.backdropBlur * scale * 10) / 10;
  return {
    backdropBlur: Math.min(backdropBlurLimits.max, Math.max(0.1, rounded)),
  };
}

/**
 * Valida dentro de `documentSchema` que `design.backdropBlur` solo se guarde en capas
 * que admiten vidrio esmerilado.
 */
export function validateBackdropBlur(
  item: LayerData,
  index: number,
  ctx: z.RefinementCtx,
) {
  if (item.design?.backdropBlur !== undefined && !acceptsBackdropBlur(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "backdropBlur"],
      message: "Usa backdropBlur solo en rectángulos plain, globos, formas cerradas rellenas o distintivos plain/badgeSquare sin imagen",
    });
  }
}
