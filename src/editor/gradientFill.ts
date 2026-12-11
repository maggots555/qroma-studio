import { defaultGradientEnd, gradientAngleOf } from "./designs";
import { acceptsBadgeBorder } from "./badgeBorder";
import { acceptsBubbleTail } from "./bubbleGeometry";
import { acceptsLayerFlip } from "./layerFlip";
import type { LayerData } from "./model";

// Estos dos distintivos tienen un contorno simple que puede pintar el degradado completo.
export const badgeGradientStyles = ["plain", "badgeSquare"] as const satisfies readonly LayerData["style"][];

/** Identifica las cápsulas y placas rectangulares dibujadas por Qroma que aceptan degradado. */
export function acceptsBadgeGradient(item: Pick<LayerData, "kind" | "style" | "assetId">) {
  return item.kind === "badge" && !item.assetId && badgeGradientStyles.some((style) => style === item.style);
}

/** Proyecta la caja sobre el ángulo en grados y reparte las paradas de color de borde a borde. */
export function linearGradientProps(width: number, height: number, angle: number, stops: (string | number)[]) {
  const radians = angle * Math.PI / 180;
  const dx = Math.cos(radians);
  const dy = Math.sin(radians);
  // Los dos lados aportan al recorrido. Así el cambio de color alcanza las esquinas al girarlo.
  const reach = (Math.abs(dx) * width + Math.abs(dy) * height) / 2;
  return {
    fillLinearGradientStartPoint: { x: width / 2 - dx * reach, y: height / 2 - dy * reach },
    fillLinearGradientEndPoint: { x: width / 2 + dx * reach, y: height / 2 + dy * reach },
    fillLinearGradientColorStops: stops,
  };
}

/** Devuelve el relleno que se pinta dentro de la cápsula o placa, conservando sus colores al apagarlo. */
export function badgeFillProps(item: LayerData) {
  if (!item.design?.gradientFill || !acceptsBadgeGradient(item)) return { fill: item.color };
  return linearGradientProps(item.width, item.height, gradientAngleOf(item), [
    0, item.color, 1, item.design.endColor ?? defaultGradientEnd,
  ]);
}

/** Combina los ajustes y apaga el degradado o el borde al cambiar a una forma que no los admite. */
export function patchBadgeDesign(item: LayerData, patch: Partial<LayerData>) {
  let design = patch.design && { ...item.design, ...patch.design };
  const target = { ...item, ...patch };
  // Una solicitud explícita se valida contra la forma elegida. Solo se apaga el efecto que ya estaba puesto.
  if (item.design?.gradientFill && patch.design?.gradientFill === undefined && !acceptsBadgeGradient(target)) {
    design = { ...item.design, ...design, gradientFill: false };
  }
  if ((item.design?.badgeBorderWidth ?? 0) > 0 && patch.design?.badgeBorderWidth === undefined && !acceptsBadgeBorder(target)) {
    design = { ...item.design, ...design, badgeBorderWidth: 0 };
  }
  if (
    (item.design?.bubbleTailSide !== undefined || item.design?.bubbleTailOffset !== undefined)
    && patch.design?.bubbleTailSide === undefined
    && patch.design?.bubbleTailOffset === undefined
    && !acceptsBubbleTail(target)
  ) {
    const { bubbleTailSide: _side, bubbleTailOffset: _offset, ...rest } = { ...item.design, ...design };
    design = rest;
  }
  // Al pasar de una forma volteable a otra que no admite espejo (como un globo o rectángulo), limpia flip y flipY.
  if (
    (item.design?.flip !== undefined || item.design?.flipY !== undefined)
    && patch.design?.flip === undefined
    && patch.design?.flipY === undefined
    && !acceptsLayerFlip(target)
  ) {
    const { flip: _flip, flipY: _flipY, ...rest } = { ...item.design, ...design };
    design = rest;
  }
  return design;
}
