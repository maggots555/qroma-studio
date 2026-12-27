import type { z } from "zod";
import { localBoxOnLayer, type Bounds } from "./layerLayout";
import type { LayerData } from "./model";

/**
 * Reglas puras y caja interior segura para el sello tipográfico circular/elíptico 360° (`style: "textRing"`).
 *
 * Permite componer sellos redondos u ovalados con texto rodeando el perímetro completo de la caja
 * en cualquier capa de texto libre sin imagen (`kind: "text"`), reutilizando todas las propiedades
 * de tipografía, estilos por palabra, degradado, contorno, sombra desplazada y medición de contraste.
 */

/** Geometrías admitidas por el sello tipográfico 360°. */
export const textRingShapes = ["circle", "ellipse"] as const;
export type TextRingShape = (typeof textRingShapes)[number];

/** Indica si un estilo corresponde al sello tipográfico circular/elíptico de 360°. */
export function isTextRingStyle(style: string): style is "textRing" {
  return style === "textRing";
}

/** Indica si una capa se dibuja y mide como sello tipográfico 360° (solo texto libre sin imagen). */
export function isTextRing(item: Pick<LayerData, "kind" | "assetId"> & { style?: LayerData["style"] }): boolean {
  return item.kind === "text" && !item.assetId && item.style !== undefined && isTextRingStyle(item.style);
}

/** Devuelve el ángulo inicial en grados (`0..360°`, donde `0°` parte de la parte superior) del anillo de texto. */
export function textRingStartAngle(design: LayerData["design"]): number {
  const raw = design?.angle ?? 0;
  if (!Number.isFinite(raw)) return 0;
  return ((raw % 360) + 360) % 360;
}

/** Indica si el sello `textRing` debe orientar su mitad inferior para leerse derecha de izquierda a derecha. */
export function isTextRingUprightBottom(design: LayerData["design"]): boolean {
  return Boolean(design?.textRingUprightBottom);
}

/** Devuelve la forma efectiva del anillo (`"circle"` por defecto para conservar compatibilidad total). */
export function textRingShapeOf(design: LayerData["design"]): TextRingShape {
  return design?.textRingShape === "ellipse" ? "ellipse" : "circle";
}

/** Indica si el sello `textRing` debe repetir la frase automáticamente para llenar el perímetro. */
export function isTextRingRepeat(design: LayerData["design"]): boolean {
  return Boolean(design?.textRingRepeat);
}

/**
 * Calcula la zona interior libre (`contentBox`) dentro de un sello tipográfico `textRing`,
 * descontando el grosor estimado de la banda de letras para poder centrar una foto, ícono o precio
 * mediante `anchor` (`place: "inside", side: "center"`).
 * Cuando `design.textRingShape === "ellipse"`, inscribe el rectángulo dentro de la elipse real.
 */
export function textRingContentBounds(
  item: Pick<LayerData, "x" | "y" | "width" | "height" | "rotation"> & { fontSize?: number; design?: LayerData["design"] },
): Bounds {
  const shape = textRingShapeOf(item.design);
  const side = Math.max(1, Math.min(item.width, item.height));
  const fontPx = item.fontSize ?? side * 0.14;
  const ringBand = Math.min(side * 0.34, Math.max(fontPx * 1.15, side * 0.16));

  let innerW: number;
  let innerH: number;
  if (shape === "ellipse") {
    const rx = Math.max(side * 0.16, item.width / 2 - ringBand);
    const ry = Math.max(side * 0.16, item.height / 2 - ringBand);
    // Rectángulo inscrito al ~66 % de cada eje (esquina a 0.93× del radio elíptico).
    innerW = Math.max(1, rx * 1.32);
    innerH = Math.max(1, ry * 1.32);
  } else {
    const innerRadius = Math.max(side * 0.16, side / 2 - ringBand);
    const innerSide = Math.max(1, innerRadius * 1.32);
    innerW = innerSide;
    innerH = innerSide;
  }

  return localBoxOnLayer(item, {
    x: (item.width - innerW) / 2,
    y: (item.height - innerH) / 2,
    width: innerW,
    height: innerH,
  });
}

/**
 * Valida dentro de `documentSchema` que `style: "textRing"` y sus opciones (`textRingUprightBottom`,
 * `textRingShape` y `textRingRepeat`) se utilicen únicamente en capas de texto sin imagen.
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
  const ringField = item.design?.textRingUprightBottom !== undefined ? "textRingUprightBottom"
    : item.design?.textRingShape !== undefined ? "textRingShape"
      : item.design?.textRingRepeat !== undefined ? "textRingRepeat" : null;
  if (ringField && !isTextRing(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", ringField],
      message: `Usa ${ringField} solo en un sello textRing sin imagen`,
    });
  }
}
