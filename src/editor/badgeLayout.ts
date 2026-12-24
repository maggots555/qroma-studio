import type { z } from "zod";
import { acceptsBadgeBorder } from "./badgeBorder";
import { resolveCornerRadiusPx } from "./cornerRadius";
import { localBoxOnLayer, type Bounds } from "./layerLayout";
import type { LayerData } from "./model";
import { isPlainGraphicRect } from "./rectDesign";

// Rango permitido en píxeles del anuncio para el relleno interior (`design.padding`) de distintivos y tarjetas.
export const containerPaddingLimits = { min: 0, max: 400 } as const;

// Tope máximo de lado de capa permitido por model.ts.
const maxBadgeSide = 8192;

/**
 * Indica si una capa admite relleno interior configurable (`design.padding`).
 * Solo aplica a distintivos (`badge`) y rectángulos gráficos básicos (`graphic` con `style: "plain"`) sin imagen.
 */
export function acceptsContainerPadding(item: Pick<LayerData, "kind" | "style" | "assetId">): boolean {
  return !item.assetId && (item.kind === "badge" || isPlainGraphicRect(item));
}

/**
 * Valida dentro de `documentSchema` que `design.padding` solo se guarde en distintivos o rectángulos gráficos `plain` sin imagen.
 */
export function validateContainerPadding(item: LayerData, index: number, ctx: z.RefinementCtx) {
  if (item.design?.padding !== undefined && !acceptsContainerPadding(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "padding"],
      message: "Usa el relleno interior (padding) en un distintivo o en un rectángulo gráfico sin imagen",
    });
  }
}

/**
 * Calcula el radio de esquinas redondeadas en píxeles del anuncio para una placa `badge` rectangular o cápsula.
 * En `badgeSquare` siempre es 0. En `plain`, `design.cornerRadius` (px fijos) manda si se definió;
 * si no, `design.frameCut` (1 a 50 % del lado más corto) aplica redondeo proporcional o cápsula clásica.
 */
export function badgeCornerRadius(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "width" | "height" | "design">,
): number {
  if (item.style === "badgeSquare") return 0;
  const cut = item.design?.frameCut;
  const fallback = item.style === "plain" && cut !== undefined && cut > 0
    ? Math.min(item.width, item.height) * (Math.min(50, cut) / 100)
    : Math.min(item.height / 2, 35);
  return resolveCornerRadiusPx(item, fallback);
}

/**
 * Calcula la caja interior útil (en coordenadas locales de la capa, en píxeles del anuncio) donde se dibuja
 * el texto de un distintivo (`badge`).
 *
 * Respeta primero los márgenes estructurales de cada silueta (`badgeStamp`, `badgeTag`, `badgeTicket`, etc.)
 * para no alterar diseños previos. Cuando `design.padding` es mayor que 0, descuenta además el grosor del
 * borde activo (`badgeBorderWidth`) y el relleno pedido en los cuatro lados, garantizando al menos 1 × 1 px.
 */
export function badgeTextBox(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "width" | "height" | "ink" | "design">,
): Bounds {
  const { width, height, style } = item;
  const edge = Math.min(width, height);
  const stamp = style === "badgeStamp";
  // Conserva los márgenes originales de las placas perforadas o recortadas para mantener compatibilidad exacta.
  const structuralLeft = stamp
    ? width * 0.19
    : style === "badgeTag"
      ? edge * 0.43
      : style === "badgeTicket" || style === "badgeDouble" || style === "badgePennant" || style === "badgeFold"
        ? edge * 0.16
        : 0;
  const structuralRight = stamp
    ? structuralLeft
    : style === "badgePennant" || style === "badgeFold" || style === "badgeTab"
      ? edge * 0.31
      : structuralLeft && edge * 0.16;
  const structuralTop = stamp ? height * 0.19 : style === "badgeDouble" ? edge * 0.13 : 0;
  const structuralBottom = structuralTop;

  const rawPadding = item.design?.padding ?? 0;
  const borderWidth = acceptsBadgeBorder(item) ? Math.min(item.design?.badgeBorderWidth ?? 0, edge * 0.4) : 0;
  // Si el distintivo define relleno interior, se mide desde el borde interno real (descontando también el trazo).
  const extra = rawPadding > 0 ? rawPadding + borderWidth : 0;

  const maxInsetX = Math.max(0, width - 1);
  const rawLeft = structuralLeft + extra;
  const rawRight = structuralRight + extra;
  const scaleX = rawLeft + rawRight > maxInsetX && rawLeft + rawRight > 0 ? maxInsetX / (rawLeft + rawRight) : 1;
  const left = rawLeft * scaleX;
  const right = rawRight * scaleX;

  const maxInsetY = Math.max(0, height - 1);
  const rawTop = structuralTop + extra;
  const rawBottom = structuralBottom + extra;
  const scaleY = rawTop + rawBottom > maxInsetY && rawTop + rawBottom > 0 ? maxInsetY / (rawTop + rawBottom) : 1;
  const top = rawTop * scaleY;
  const bottom = rawBottom * scaleY;

  return {
    x: left,
    y: top,
    width: Math.max(1, width - left - right),
    height: Math.max(1, height - top - bottom),
  };
}

/**
 * Indica si un distintivo tiene una zona interior útil más pequeña que su caja exterior
 * (ya sea por `design.padding`, por bordes estructurales de la silueta como `badgeTag` o `badgeStamp`).
 */
export function hasBadgeContentBox(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "width" | "height" | "ink" | "design">,
): boolean {
  if (item.kind !== "badge" || item.assetId) return false;
  const box = badgeTextBox(item);
  return box.x > 0 || box.y > 0 || box.width < item.width || box.height < item.height;
}

/**
 * Proyecta la caja interior útil de un distintivo (`badgeTextBox`) a coordenadas del anuncio,
 * respetando su posición y giro en el lienzo.
 */
export function badgeContentBounds(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "x" | "y" | "width" | "height" | "rotation" | "ink" | "design">,
): Bounds {
  return localBoxOnLayer(item, badgeTextBox(item));
}

/**
 * Devuelve una vista de la capa con las dimensiones reales de su caja de texto interior.
 * En capas `text` devuelve la capa sin cambios; en distintivos (`badge`) sustituye `width` y `height`
 * por el área útil de `badgeTextBox` para que dibujo, medición, contraste y edición coincidan al píxel.
 */
export function innerTextLayer(item: LayerData): LayerData {
  if (item.kind !== "badge" || item.assetId) return item;
  const box = badgeTextBox(item);
  if (box.width === item.width && box.height === item.height) return item;
  return { ...item, width: box.width, height: box.height };
}

/**
 * Calcula las dimensiones exteriores (ancho y alto enteros en píxeles del anuncio) que necesita un distintivo
 * para que su zona de texto `badgeTextBox` mida al menos `targetInnerWidth × targetInnerHeight`.
 * Resuelve tanto márgenes fijos (borde + padding) como márgenes proporcionales (`badgeTag`, `badgeStamp`, etc.).
 */
export function badgeOuterSizeForInner(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "width" | "height" | "ink" | "design">,
  targetInnerWidth: number,
  targetInnerHeight: number,
): { width: number; height: number } {
  const currentInner = badgeTextBox(item);
  const insetX = Math.max(0, item.width - currentInner.width);
  const insetY = Math.max(0, item.height - currentInner.height);
  let width = Math.min(maxBadgeSide, Math.max(Math.ceil(item.width), Math.ceil(targetInnerWidth + insetX)));
  let height = Math.min(maxBadgeSide, Math.max(Math.ceil(item.height), Math.ceil(targetInnerHeight + insetY)));

  // Refina iterativamente porque en estilos como badgeStamp o badgeTag el margen crece con el tamaño de la placa.
  for (let step = 0; step < 10; step += 1) {
    const inner = badgeTextBox({ ...item, width, height });
    const missW = targetInnerWidth - inner.width;
    const missH = targetInnerHeight - inner.height;
    if (missW <= 0 && missH <= 0) break;
    if (missW > 0 && width < maxBadgeSide) {
      width = Math.min(maxBadgeSide, width + Math.max(1, Math.ceil(missW)));
    }
    if (missH > 0 && height < maxBadgeSide) {
      height = Math.min(maxBadgeSide, height + Math.max(1, Math.ceil(missH)));
    }
    if (width === maxBadgeSide && height === maxBadgeSide) break;
  }

  return { width, height };
}
