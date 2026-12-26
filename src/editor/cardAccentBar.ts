import type { z } from "zod";
import type { LayerData } from "./model";

/**
 * Geometría pura para la franja de acento en un solo borde (`top`, `left`, `right`, `bottom`)
 * de tarjetas rectangulares `plain` sin imagen.
 *
 * Permite diferenciar tarjetas por categoría con un filete limpio de 1 a 32 px recortado
 * automáticamente al radio de esquina (`cornerRadius` / `frameCut`), sin añadir capas extra.
 */

/** Bordes admitidos para la franja de acento de una tarjeta `plain`. */
export const accentBarSides = ["top", "left", "right", "bottom"] as const;
export type AccentBarSide = (typeof accentBarSides)[number];

/** Etiquetas legibles en español para el selector del Inspector. */
export const accentBarSideLabels: Record<AccentBarSide, string> = {
  top: "Superior",
  left: "Izquierda",
  right: "Derecha",
  bottom: "Inferior",
};

/** Límites en píxeles del anuncio para `design.accentBarWidth`. */
export const accentBarLimits = { min: 1, max: 32 } as const;

/** Grosor por defecto (px) cuando se activa `design.accentBarSide` sin especificar ancho. */
export const defaultAccentBarWidth = 4;

/** Indica si una capa admite franja de acento en un borde (solo rectángulos gráficos `plain` sin imagen). */
export function acceptsCardAccentBar(item: Pick<LayerData, "kind" | "assetId" | "style">): boolean {
  return item.kind === "graphic" && !item.assetId && item.style === "plain";
}

/** Caja geométrica y color resuelto para dibujar la franja recortada dentro de la tarjeta. */
export type CardAccentBarGeometry = {
  side: AccentBarSide;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
};

/**
 * Calcula la caja local de la franja de acento dentro de `(inset, inset, rectW, rectH)`.
 * Devuelve `null` si la capa no es `plain` o no define `design.accentBarSide`.
 */
export function cardAccentBarGeometry(
  item: Pick<LayerData, "kind" | "assetId" | "style" | "ink" | "design">,
  rectW: number,
  rectH: number,
  inset = 0,
): CardAccentBarGeometry | null {
  const side = item.design?.accentBarSide;
  if (!side || !acceptsCardAccentBar(item)) return null;
  const maxThick = side === "left" || side === "right" ? rectW * 0.5 : rectH * 0.5;
  const rawWidth = item.design?.accentBarWidth ?? defaultAccentBarWidth;
  const thickness = Math.max(1, Math.min(maxThick, rawWidth));
  const color = item.design?.accentBarColor ?? item.design?.badgeBorderColor ?? item.ink;

  if (side === "top") {
    return { side, x: inset, y: inset, width: rectW, height: thickness, color };
  }
  if (side === "bottom") {
    return { side, x: inset, y: inset + rectH - thickness, width: rectW, height: thickness, color };
  }
  if (side === "left") {
    return { side, x: inset, y: inset, width: thickness, height: rectH, color };
  }
  return { side, x: inset + rectW - thickness, y: inset, width: thickness, height: rectH, color };
}

/**
 * Valida dentro de `documentSchema` que `accentBarSide`, `accentBarWidth` y `accentBarColor`
 * solo se guarden en rectángulos gráficos `plain` sin imagen, igual que `validateTimelineDesign`
 * y `validateCornerRadius`.
 */
export function validateCardAccentBar(item: LayerData, index: number, ctx: z.RefinementCtx): void {
  const design = item.design;
  if (!design) return;
  const field = design.accentBarSide !== undefined
    ? "accentBarSide"
    : design.accentBarWidth !== undefined
      ? "accentBarWidth"
      : design.accentBarColor !== undefined
        ? "accentBarColor"
        : null;
  if (!field) return;
  if (!acceptsCardAccentBar(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", field],
      message: "Usa accentBarSide, accentBarWidth y accentBarColor únicamente en rectángulos gráficos plain sin imagen",
    });
  }
}
