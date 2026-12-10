import { acceptsBubbleTail } from "./bubbleGeometry";
import type { LayerData } from "./model";
import { isPlainGraphicRect } from "./rectDesign";

// El grosor se guarda en píxeles del anuncio, igual que el contorno de texto. 0 apaga el borde.
export const badgeBorderLimits = { min: 0, max: 16 } as const;

// Estos dos estilos ya se dibujan a partir de trazos propios y no usan un contorno extra sobre relleno.
const outlineOnlyBadgeStyles = new Set<LayerData["style"]>(["badgeOutline", "badgeDouble"]);

/** Indica si un distintivo relleno, rectángulo gráfico o globo admite un borde configurable alrededor. */
export function acceptsBadgeBorder(item: Pick<LayerData, "kind" | "style" | "assetId">) {
  return (item.kind === "badge" && !item.assetId && !outlineOnlyBadgeStyles.has(item.style))
    || isPlainGraphicRect(item)
    || acceptsBubbleTail(item);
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
