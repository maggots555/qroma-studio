import { shapeBorderGeometry } from "./badgeBorder";
import { connectorDashArray, type ConnectorDash } from "./connectors";
import { layerFlipState } from "./layerFlip";
import type { LayerData } from "./model";

/**
 * Geometría pura para el boleto / cupón (`style: "ticket"`).
 *
 * Separa el contorno exterior (con sus muescas semicirculares laterales) de la línea de perforación
 * vertical ubicada al ~74.2 % del ancho. De ese modo, el borde exterior cómic (`badgeBorderWidth`)
 * rodea únicamente el perímetro del boleto sin engrosar las perforaciones interiores, y la persona
 * o la IA pueden configurar grosor (`design.stroke`), color (`design.symbolColor`) y estilo
 * (`design.lineDash`: `solid`, `dashed` o `dotted`).
 */

/** Dimensiones base de la silueta SVG de `ticket` (deben coincidir con `graphics.ticket`). */
export const ticketBaseSize = { width: 120, height: 62 } as const;

/** Posición horizontal relativa de la línea de perforación (`89 / 120 ≈ 74.17 %`). */
export const ticketPerforationRatio = 89 / ticketBaseSize.width;

/** Contorno exterior cerrado de `ticket`, sin las perforaciones interiores fijas. */
export const ticketOuterSvgPath =
  "M4 0H116Q120 0 120 4V21C106 21 106 41 120 41V58Q120 62 116 62H4Q0 62 0 58V41C14 41 14 21 0 21V4Q0 0 4 0Z";

/** Indica si el estilo corresponde al boleto o cupón (`ticket`). */
export function isTicketStyle(style: string): style is "ticket" {
  return style === "ticket";
}

/** Indica si la capa admite ajustes de perforación de boleto (`lineDash`, `stroke` y `symbolColor`). */
export function acceptsTicketPerforation(
  item: Pick<LayerData, "kind" | "style" | "assetId">,
): boolean {
  return item.kind === "graphic" && !item.assetId && isTicketStyle(item.style);
}

/** Datos calculados en píxeles locales para dibujar la línea de perforación de un `ticket`. */
export type TicketPerforationGeometry = {
  /** Extremos `[x1, y1, x2, y2]` en píxeles locales de la capa. */
  points: [number, number, number, number];
  /** Grosor real del trazo en píxeles del anuncio. */
  strokeWidth: number;
  /** Patrón `dash` de Konva en píxeles, o `undefined` si es continua (`solid`). */
  dash: number[] | undefined;
  /** Remate de la perforación: redondo en guiones/puntos y plano en continua. */
  lineCap: "butt" | "round";
  /** Color efectivo del trazo de perforación. */
  color: string;
  /** Opacidad sugerida: `1` cuando el usuario eligió color propio, `0.6` cuando hereda el borde/tinta. */
  opacity: number;
};

/**
 * Calcula la ubicación, grosor, patrón y color de la perforación vertical de un `ticket`
 * en píxeles reales de la capa, descontando el borde exterior (`badgeBorderWidth`) y respetando
 * el espejo horizontal/vertical (`flip` / `flipY`).
 */
export function ticketPerforationGeometry(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "width" | "height" | "ink" | "design">,
): TicketPerforationGeometry {
  const w = Math.max(1, item.width);
  const h = Math.max(1, item.height);
  const { inset } = shapeBorderGeometry(item);
  const innerW = Math.max(1, w - inset * 2);
  const innerH = Math.max(1, h - inset * 2);
  const { flipX } = layerFlipState(item);
  const ratioX = flipX ? 1 - ticketPerforationRatio : ticketPerforationRatio;
  const x = inset + innerW * ratioX;

  // 100 % equivale a un trazo editorial limpio (~1.8 % del alto, mínimo 1.5 px y máximo 8 px antes de escalar por stroke).
  const weight = (item.design?.stroke ?? 100) / 100;
  const baseStroke = Math.max(1.5, Math.min(8, innerH * 0.018));
  const strokeWidth = Math.max(1, Math.min(18, baseStroke * weight));

  const dashKind: ConnectorDash = item.design?.lineDash ?? "dashed";
  const dash = connectorDashArray(dashKind, strokeWidth, 0);
  const lineCap: "butt" | "round" = dash ? "round" : "butt";

  // Deja aire superior e inferior para que la perforación no choque con el borde exterior del boleto.
  const padY = Math.max(strokeWidth + 4, innerH * 0.1);
  const y1 = inset + padY;
  const y2 = Math.max(y1, h - inset - padY);

  const customColor = item.design?.symbolColor;
  return {
    points: [x, y1, x, y2],
    strokeWidth,
    dash,
    lineCap,
    color: customColor ?? item.design?.badgeBorderColor ?? item.ink,
    opacity: customColor ? 1 : 0.65,
  };
}
