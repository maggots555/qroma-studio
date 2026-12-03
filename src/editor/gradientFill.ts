import { defaultGradientEnd, gradientAngleOf } from "./designs";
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

/** Combina los ajustes y apaga el degradado al cambiar a una forma que no lo puede pintar. */
export function patchBadgeDesign(item: LayerData, patch: Partial<LayerData>) {
  const design = patch.design && { ...item.design, ...patch.design };
  // Una solicitud explícita se valida contra la forma elegida. Solo se apaga el efecto que ya estaba puesto.
  if (item.design?.gradientFill && patch.design?.gradientFill === undefined && !acceptsBadgeGradient({ ...item, ...patch })) {
    return { ...item.design, ...design, gradientFill: false };
  }
  return design;
}
