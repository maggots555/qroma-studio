import { acceptsBubbleTail } from "./bubbleGeometry";
import { isCollageGraphicStyle } from "./collageGraphics";
import { isEditorialGraphicStyle } from "./editorialGraphics";
import { isHandDrawnGraphicStyle } from "./handDrawnGraphics";
import type { LayerData } from "./model";
import { isInfographicGraphicStyle } from "./infographicGraphics";
import { isQrCodeStyle } from "./qrCodeGeometry";
import { isReactionGraphicStyle } from "./reactionGraphics";
import { isPlainGraphicRect } from "./rectDesign";

// El grosor se guarda en píxeles del anuncio, igual que el contorno de texto. 0 apaga el borde.
export const badgeBorderLimits = { min: 0, max: 16 } as const;

/** Patrones de trazo disponibles para bordes de distintivos, tarjetas, globos y formas rellenas. */
export const badgeBorderDashes = ["solid", "dashed", "dotted"] as const;
export type BadgeBorderDash = (typeof badgeBorderDashes)[number];

/** Etiquetas en español para el selector de estilo de borde en el inspector. */
export const badgeBorderDashLabels: Record<BadgeBorderDash, string> = {
  solid: "Continua",
  dashed: "Guiones",
  dotted: "Punteada",
};

/**
 * Convierte el estilo de borde (`solid`, `dashed` o `dotted`) y su grosor en el patrón `dash` de Konva.
 * Devuelve `undefined` para trazo continuo a fin de no alterar capas anteriores.
 */
export function borderDashPattern(dash: BadgeBorderDash | undefined, strokeWidth: number): number[] | undefined {
  if (!dash || dash === "solid" || !(strokeWidth > 0)) return undefined;
  if (dash === "dotted") {
    return [Math.max(1, strokeWidth * 0.25), Math.max(4, strokeWidth * 2)];
  }
  return [Math.max(4, strokeWidth * 2.6), Math.max(3, strokeWidth * 1.8)];
}

/**
 * Calcula el patrón `dash` compensado para bordes trazados al doble de grosor dentro de un recorte `clipFunc`
 * (como marcos geométricos de fotos). Al duplicarse `lineWidth = 2 * strokeWidth`, las tapas redondas
 * ocupan `2 * strokeWidth` en total; ampliar el hueco evita que los guiones o puntos se cierren entre sí.
 */
export function clippedBorderDashPattern(dash: BadgeBorderDash | undefined, strokeWidth: number): number[] | undefined {
  if (!dash || dash === "solid" || !(strokeWidth > 0)) return undefined;
  if (dash === "dotted") {
    return [Math.max(0.5, strokeWidth * 0.25), Math.max(6, strokeWidth * 3.2)];
  }
  return [Math.max(4, strokeWidth * 2.2), Math.max(6, strokeWidth * 2.8)];
}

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
  "arch",
]);

/** Indica si una forma vectorial del catálogo (reacción, infografía, editorial o geométrica rellena) pinta borde cómic. */
export function isBorderedGraphicStyle(style: LayerData["style"]) {
  return isReactionGraphicStyle(style)
    || isInfographicGraphicStyle(style)
    || isEditorialGraphicStyle(style)
    || isCollageGraphicStyle(style)
    || isHandDrawnGraphicStyle(style)
    || borderedGraphicStyles.has(style);
}

/** Indica si un distintivo relleno, foto, rectángulo gráfico, globo, código QR o forma vectorial rellena admite un borde configurable alrededor. */
export function acceptsBadgeBorder(item: Pick<LayerData, "kind" | "style" | "assetId">) {
  return item.kind === "photo"
    || (item.kind === "badge" && !item.assetId && !outlineOnlyBadgeStyles.has(item.style))
    || isPlainGraphicRect(item)
    || acceptsBubbleTail(item)
    || (item.kind === "graphic" && !item.assetId && (isBorderedGraphicStyle(item.style) || isQrCodeStyle(item.style)));
}

/** Propiedades de trazo Konva devueltas para un borde configurable de distintivo o forma. */
export type BadgeBorderKonvaProps = {
  stroke?: string;
  strokeWidth?: number;
  lineJoin?: "round";
  dash?: number[];
  lineCap?: "round";
};

/**
 * Devuelve las propiedades de trazo para Konva cuando el distintivo o forma tiene un borde activo.
 * Si no se eligió un color propio para el borde, hereda la tinta de la capa para mantener contraste.
 */
export function badgeBorderProps(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "ink" | "design">,
): BadgeBorderKonvaProps {
  const width = item.design?.badgeBorderWidth ?? 0;
  if (!(width > 0) || !acceptsBadgeBorder(item)) return {};
  const dash = borderDashPattern(item.design?.badgeBorderDash, width);
  return {
    stroke: item.design?.badgeBorderColor ?? item.ink,
    strokeWidth: width,
    lineJoin: "round",
    ...(dash ? { dash, lineCap: "round" as const } : {}),
  };
}

/**
 * Calcula el grosor acotado, el margen interior, el color y el patrón discontinuo del borde cómic para
 * una forma vectorial, evitando que el trazo sobresalga de la caja o aplaste formas chicas.
 */
export function shapeBorderGeometry(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "width" | "height" | "ink" | "design">,
): { strokeWidth: number; inset: number; stroke: string | undefined; dash?: number[] } {
  const border = badgeBorderProps(item);
  if (!border.strokeWidth) return { strokeWidth: 0, inset: 0, stroke: undefined };
  const strokeWidth = Math.min(border.strokeWidth, Math.min(item.width, item.height) * 0.2);
  const dash = borderDashPattern(item.design?.badgeBorderDash, strokeWidth);
  return {
    strokeWidth,
    inset: strokeWidth / 2,
    stroke: border.stroke,
    ...(dash ? { dash } : {}),
  };
}
