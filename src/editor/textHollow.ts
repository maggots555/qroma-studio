import type { z } from "zod";
import { designLimits } from "./designs";
import type { LayerData } from "./model";

/**
 * Reglas puras para el modo de texto hueco / solo contorno (`design.textHollow`).
 *
 * Cuando está activo en una capa de texto o distintivo sin imagen, las letras dibujan únicamente
 * su trazo exterior sin relleno interior, logrando el recurso editorial de carteles, portadas
 * y ecos tipográficos en texto recto, con estilos por palabra o curvo (`textCurve`).
 */

/** Indica si una capa admite el modo de texto hueco (capas `text` o `badge` sin imagen). */
export function acceptsTextHollow(
  item: Pick<LayerData, "kind" | "assetId">,
): boolean {
  return (item.kind === "text" || item.kind === "badge") && !item.assetId;
}

/** Devuelve `true` cuando la capa tiene activo el modo de texto hueco y es compatible con él. */
export function isTextHollow(
  item: Pick<LayerData, "kind" | "assetId" | "design">,
): boolean {
  return acceptsTextHollow(item) && Boolean(item.design?.textHollow);
}

/**
 * Calcula el grosor efectivo del contorno en píxeles cuando el texto está en modo hueco.
 * Si la persona aún no fijó `textOutlineWidth` (> 0), propone un trazo proporcional al tamaño
 * de letra (`~4.5 %` de `fontSize`, mínimo `2 px`) para que las letras nunca queden invisibles.
 */
export function textHollowStrokeWidth(
  design: LayerData["design"],
  fontSize: number,
): number {
  const configured = design?.textOutlineWidth ?? 0;
  if (configured > 0) return Math.min(designLimits.textOutlineWidth.max, configured);
  const auto = Math.round(Math.max(2, fontSize * 0.045) * 2) / 2;
  return Math.min(designLimits.textOutlineWidth.max, auto);
}

/**
 * Devuelve el color efectivo del contorno en modo texto hueco:
 * usa `design.textOutlineColor` si se eligió uno, o hereda `item.ink` para que activar el modo
 * hueco sobre un titular claro en fondo oscuro mantenga su visibilidad de inmediato.
 */
export function textHollowStrokeColor(
  item: Pick<LayerData, "ink" | "design">,
): string {
  return item.design?.textOutlineColor ?? item.ink;
}

/**
 * Valida dentro de `documentSchema` que `design.textHollow` solo se guarde en capas
 * de texto o distintivo sin imagen.
 */
export function validateTextHollow(
  item: LayerData,
  index: number,
  ctx: z.RefinementCtx,
) {
  if (item.design?.textHollow !== undefined && !acceptsTextHollow(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "textHollow"],
      message: "Usa textHollow solo en capas de texto o distintivos sin imagen",
    });
  }
}
