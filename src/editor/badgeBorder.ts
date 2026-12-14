import { acceptsBubbleTail } from "./bubbleGeometry";
import type { LayerData } from "./model";
import { isInfographicGraphicStyle } from "./infographicGraphics";
import { isReactionGraphicStyle } from "./reactionGraphics";
import { isPlainGraphicRect } from "./rectDesign";

// El grosor se guarda en píxeles del anuncio, igual que el contorno de texto. 0 apaga el borde.
export const badgeBorderLimits = { min: 0, max: 16 } as const;

// Estos dos estilos ya se dibujan a partir de trazos propios y no usan un contorno extra sobre relleno.
const outlineOnlyBadgeStyles = new Set<LayerData["style"]>(["badgeOutline", "badgeDouble"]);

/**
 * Formas vectoriales rellenas del catálogo (además de los stickers de reacción, el rectángulo y los globos)
 * cuyo contorno cerrado admite un borde exterior estilo cómic sin deformarse al escalar.
 * Lo consultan el motor de dibujo (`GraphicArtwork.tsx`), el inspector (`DesignFields.tsx`) y la validación (`model.ts`).
 */
export const borderedGraphicStyles = new Set<LayerData["style"]>([
  "circle",
  "diamond",
  "shield",
  "arrow",
  "curvedArrow",
  "chevrons",
  "ribbon",
  "seal",
  "priceTag",
  "ticket",
  "sparkle",
  "star",
  "star4",
  "heart",
  "triangle",
  "hexagon",
  "tapeStrip",
  "quoteMarks",
]);

/** Indica si una forma vectorial del catálogo (reacción, infografía o forma geométrica/editorial rellena) pinta borde cómic. */
export function isBorderedGraphicStyle(style: LayerData["style"]) {
  return isReactionGraphicStyle(style) || isInfographicGraphicStyle(style) || borderedGraphicStyles.has(style);
}

/** Indica si un distintivo relleno, rectángulo gráfico, globo o forma vectorial rellena admite un borde configurable alrededor. */
export function acceptsBadgeBorder(item: Pick<LayerData, "kind" | "style" | "assetId">) {
  return (item.kind === "badge" && !item.assetId && !outlineOnlyBadgeStyles.has(item.style))
    || isPlainGraphicRect(item)
    || acceptsBubbleTail(item)
    || (item.kind === "graphic" && !item.assetId && isBorderedGraphicStyle(item.style));
}

/**
 * Devuelve las propiedades de trazo para Konva cuando el distintivo tiene un borde activo.
 * Si no se eligió un color propio para el borde, hereda la tinta del distintivo para mantener contraste.
 */
export function badgeBorderProps(item: Pick<LayerData, "kind" | "style" | "assetId" | "ink" | "design">) {
  const width = item.design?.badgeBorderWidth ?? 0;
  if (!(width > 0) || !acceptsBadgeBorder(item)) return {};
  return {
    stroke: item.design?.badgeBorderColor ?? item.ink,
    strokeWidth: width,
    lineJoin: "round" as const,
  };
}

/**
 * Calcula el grosor acotado, el margen interior y el color del borde cómic para una forma vectorial
 * (como los stickers de reacción), evitando que el trazo sobresalga de la caja o aplaste formas chicas.
 */
export function shapeBorderGeometry(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "width" | "height" | "ink" | "design">,
) {
  const border = badgeBorderProps(item);
  if (!border.strokeWidth) return { strokeWidth: 0, inset: 0, stroke: undefined as string | undefined };
  const strokeWidth = Math.min(border.strokeWidth, Math.min(item.width, item.height) * 0.2);
  return {
    strokeWidth,
    inset: strokeWidth / 2,
    stroke: border.stroke,
  };
}
