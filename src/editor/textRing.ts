import type { z } from "zod";
import { localBoxOnLayer, type Bounds } from "./layerLayout";
import type { LayerData } from "./model";

/**
 * Reglas puras y caja interior segura para el sello tipográfico circular 360° (`style: "textRing"`).
 *
 * Permite componer sellos redondos con texto rodeando el perímetro completo de la caja en cualquier
 * capa de texto libre sin imagen (`kind: "text"`), reutilizando todas las propiedades de tipografía,
 * estilos por palabra, degradado, contorno, sombra desplazada y medición de contraste del motor curvo.
 */

/** Indica si un estilo corresponde al sello tipográfico circular de 360°. */
export function isTextRingStyle(style: string): style is "textRing" {
  return style === "textRing";
}

/** Indica si una capa se dibuja y mide como sello tipográfico circular 360° (solo texto libre sin imagen). */
export function isTextRing(item: Pick<LayerData, "kind" | "assetId"> & { style?: LayerData["style"] }): boolean {
  return item.kind === "text" && !item.assetId && item.style !== undefined && isTextRingStyle(item.style);
}

/** Devuelve el ángulo inicial en grados (`0..360°`, donde `0°` parte de la parte superior) del anillo de texto. */
export function textRingStartAngle(design: LayerData["design"]): number {
  const raw = design?.angle ?? 0;
  if (!Number.isFinite(raw)) return 0;
  return ((raw % 360) + 360) % 360;
}

/** Indica si el sello circular `textRing` debe orientar su mitad inferior para leerse derecha de izquierda a derecha. */
export function isTextRingUprightBottom(design: LayerData["design"]): boolean {
  return Boolean(design?.textRingUprightBottom);
}

/**
 * Calcula la zona interior libre (`contentBox`) dentro de un sello tipográfico circular `textRing`,
 * descontando el grosor estimado de la banda de letras para poder centrar un ícono, precio o monograma
 * mediante `anchor` (`place: "inside", side: "center"`).
 */
export function textRingContentBounds(
  item: Pick<LayerData, "x" | "y" | "width" | "height" | "rotation"> & { fontSize?: number },
): Bounds {
  const side = Math.max(1, Math.min(item.width, item.height));
  // Reserva el anillo ocupado por las letras (fontSize + respiro) dejando un cuadrado interior seguro.
  const fontPx = item.fontSize ?? side * 0.14;
  const ringBand = Math.min(side * 0.34, Math.max(fontPx * 1.15, side * 0.16));
  const innerRadius = Math.max(side * 0.16, side / 2 - ringBand);
  // Cuadrado inscrito al ~66 % del diámetro interior (esquina diagonal a 0.93× del radio) para no rozar las letras.
  const innerSide = Math.max(1, innerRadius * 1.32);
  return localBoxOnLayer(item, {
    x: (item.width - innerSide) / 2,
    y: (item.height - innerSide) / 2,
    width: innerSide,
    height: innerSide,
  });
}

/**
 * Valida dentro de `documentSchema` que `style: "textRing"` se utilice únicamente en capas de texto sin imagen.
 */
export function validateTextRing(
  item: LayerData,
  index: number,
  ctx: z.RefinementCtx,
) {
  if (isTextRingStyle(item.style) && (item.kind !== "text" || Boolean(item.assetId))) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "style"],
      message: "Usa textRing solo en una capa de texto sin imagen",
    });
    return;
  }
  if (item.design?.textRingUprightBottom !== undefined && !isTextRing(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "textRingUprightBottom"],
      message: "Usa textRingUprightBottom solo en un sello circular textRing sin imagen",
    });
  }
}
