import { badgeBorderLimits } from "./badgeBorder";
import { designLimits } from "./designs";
import type { LayerData } from "./model";

/**
 * Redondea un grosor en píxeles a una décima y lo acota al rango aceptado por el documento v1.
 */
function clampPx(value: number, min: number, max: number) {
  const rounded = Math.round(value * 10) / 10;
  return Math.min(max, Math.max(min, rounded));
}

/**
 * Escala los grosores guardados en píxeles dentro de `layer.design` al cambiar el tamaño del lienzo.
 * Recibe el objeto `design` actual de la capa y el factor uniforme `scale`; devuelve un `design`
 * nuevo solo si había contorno de texto o borde de distintivo que ajustar, o el original si no cambia.
 */
export function scaledLayerDesign(design: LayerData["design"], scale: number): LayerData["design"] {
  if (!design) return design;
  const hasOutline = (design.textOutlineWidth ?? 0) > 0;
  const hasBorder = (design.badgeBorderWidth ?? 0) > 0;
  if (!hasOutline && !hasBorder) return design;
  // Los contornos y bordes están en píxeles del anuncio: al escalar conservan su peso visual sin apagarse.
  return {
    ...design,
    ...(hasOutline && {
      textOutlineWidth: clampPx(
        design.textOutlineWidth! * scale,
        0.1,
        designLimits.textOutlineWidth.max,
      ),
    }),
    ...(hasBorder && {
      badgeBorderWidth: clampPx(
        design.badgeBorderWidth! * scale,
        0.1,
        badgeBorderLimits.max,
      ),
    }),
  };
}
