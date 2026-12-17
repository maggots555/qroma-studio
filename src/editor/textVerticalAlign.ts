import type { LayerData } from "./model";

/**
 * Posiciones verticales permitidas para el bloque de texto dentro de su caja.
 * Si se omite en una capa de texto, se mantiene "top" para conservar todos los diseños anteriores.
 */
export const textVerticalAligns = ["top", "middle", "bottom"] as const;
export type TextVerticalAlign = (typeof textVerticalAligns)[number];

/** Indica si la capa permite elegir la alineación vertical de su contenido textual (texto libre o distintivo sin imagen). */
export function acceptsTextVerticalAlign(item: Pick<LayerData, "kind" | "assetId">) {
  return !item.assetId && (item.kind === "text" || item.kind === "badge");
}

/**
 * Resuelve la alineación vertical efectiva que usará Konva o el trazador por palabra.
 * Una referencia explícita (por ejemplo en logos) tiene prioridad sobre el campo guardado;
 * en distintivos conserva `"middle"` por defecto cuando `design.verticalAlign` se omite.
 */
export function effectiveVerticalAlign(
  item: Pick<LayerData, "kind" | "assetId" | "design">,
  override?: TextVerticalAlign,
): TextVerticalAlign {
  if (override) return override;
  if (item.kind === "badge" && !item.assetId) return item.design?.verticalAlign ?? "middle";
  return acceptsTextVerticalAlign(item) ? (item.design?.verticalAlign ?? "top") : "top";
}

/**
 * Calcula cuántos píxeles hacia abajo se desplaza un bloque de texto de alto `contentHeight`
 * dentro de una caja de alto `boxHeight` según la alineación vertical elegida.
 */
export function verticalTextOffset(boxHeight: number, contentHeight: number, align: TextVerticalAlign): number {
  const remaining = Math.max(0, boxHeight - contentHeight);
  if (align === "middle") return remaining / 2;
  if (align === "bottom") return remaining;
  return 0;
}
