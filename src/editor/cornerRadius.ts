import type { z } from "zod";
import type { LayerData } from "./model";

/** Rango permitido en píxeles del anuncio para el radio fijo de esquinas (`design.cornerRadius`). */
export const cornerRadiusLimits = { min: 0, max: 400 } as const;

/**
 * Indica si una capa admite radio de esquina fijo en píxeles (`design.cornerRadius`).
 * Aplica a rectángulos gráficos `plain` sin imagen, tablas nativas `table` sin imagen, distintivos
 * `plain` sin imagen y fotos con marco `photoRounded`, para compartir la misma curvatura exacta.
 */
export function acceptsCornerRadius(item: Pick<LayerData, "kind" | "style" | "assetId">): boolean {
  if (item.kind === "photo") return item.style === "photoRounded";
  if (item.assetId) return false;
  return (item.kind === "graphic" && (item.style === "plain" || item.style === "table"))
    || (item.kind === "badge" && item.style === "plain");
}

/**
 * Devuelve el radio efectivo de esquina en píxeles del anuncio.
 * Cuando `design.cornerRadius` está definido en una capa compatible, manda sobre `frameCut`
 * y se acota a la mitad del lado más corto para que las esquinas nunca se crucen.
 */
export function resolveCornerRadiusPx(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "width" | "height" | "design">,
  fallbackPx: number,
): number {
  const fixed = item.design?.cornerRadius;
  if (fixed !== undefined && acceptsCornerRadius(item)) {
    const maxRadius = Math.max(0, Math.min(item.width, item.height) / 2);
    return Math.min(maxRadius, Math.max(0, fixed));
  }
  return fallbackPx;
}

/**
 * Valida dentro de `documentSchema` que `design.cornerRadius` solo se guarde en rectángulos `plain`,
 * tablas `table`, distintivos `plain` sin imagen o fotos con marco `photoRounded`.
 */
export function validateCornerRadius(item: LayerData, index: number, ctx: z.RefinementCtx): void {
  if (item.design?.cornerRadius !== undefined && !acceptsCornerRadius(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "cornerRadius"],
      message: "Usa cornerRadius en un rectángulo, tabla o distintivo plain sin imagen, o en una foto con marco photoRounded",
    });
  }
}

/**
 * Escala `design.cornerRadius` en píxeles al redimensionar todo el lienzo (`resizeCanvas`)
 * para conservar exactamente la misma curvatura visual relativa.
 */
export function scaledCornerRadiusDesign(
  design: LayerData["design"],
  scale: number,
): Partial<NonNullable<LayerData["design"]>> {
  const radius = design?.cornerRadius;
  if (!(radius !== undefined && radius > 0)) return {};
  const rounded = Math.round(radius * scale * 10) / 10;
  return {
    cornerRadius: Math.min(cornerRadiusLimits.max, Math.max(0.1, rounded)),
  };
}
