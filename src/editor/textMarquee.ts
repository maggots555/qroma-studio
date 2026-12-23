import type { z } from "zod";
import type { LayerData } from "./model";

/**
 * Reglas puras para la banda tipográfica repetida (`style: "textMarquee"`).
 *
 * Permite componer cintas continuas al estilo cartel, festival o promoción (por ejemplo
 * `"★ 2×1 ★ ENVÍO GRATIS ★ "`), repitiendo automáticamente la frase a lo ancho de la caja
 * sin necesidad de adivinar cuántos espacios o copias caben.
 *
 * Solo aplica a capas de texto libre sin imagen (`kind: "text"`), igual que `textRing`.
 */

/** Identificador de estilo de la banda tipográfica repetida. */
export const textMarqueeStyle = "textMarquee" as const;

/** Indica si una clave de estilo corresponde a la banda tipográfica repetida. */
export function isTextMarqueeStyle(style: string): style is typeof textMarqueeStyle {
  return style === textMarqueeStyle;
}

/** Indica si una capa debe dibujarse y medirse como banda tipográfica repetida. */
export function isTextMarquee(item: Pick<LayerData, "kind" | "assetId"> & { style?: LayerData["style"] }): boolean {
  return item.kind === "text" && !item.assetId && item.style !== undefined && isTextMarqueeStyle(item.style);
}

/**
 * Normaliza la frase base de una banda repetida: reemplaza saltos de línea por espacios,
 * conserva los espacios intencionales entre palabras y asegura un separador al final para que
 * el final de una repetición nunca se pegue al inicio de la siguiente.
 */
export function normalizeMarqueeUnit(raw: string): string {
  const collapsed = raw.replace(/\r\n|[\r\n\u2028\u2029]+/gu, " ").trim();
  if (!collapsed) return "";
  return `${collapsed} `;
}

/**
 * Calcula cuántas repeticiones consecutivas hacen falta para cubrir completamente `boxWidth`
 * dado el ancho medido de una sola repetición (`unitWidth`), sumando una copia de resguardo.
 */
export function marqueeRepeatCount(boxWidth: number, unitWidth: number): number {
  const safeBox = Math.max(1, boxWidth);
  const safeUnit = Math.max(1, unitWidth);
  // Tope razonable para evitar construir cadenas gigantes cuando el tamaño de letra es mínimo.
  return Math.min(200, Math.max(1, Math.ceil(safeBox / safeUnit) + 1));
}

/**
 * Valida dentro de `documentSchema` que `style: "textMarquee"` se utilice únicamente en capas
 * de texto libre sin imagen.
 */
export function validateTextMarquee(
  item: LayerData,
  index: number,
  ctx: z.RefinementCtx,
) {
  if (isTextMarqueeStyle(item.style) && (item.kind !== "text" || Boolean(item.assetId))) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "style"],
      message: "Usa textMarquee solo en una capa de texto sin imagen",
    });
  }
}
