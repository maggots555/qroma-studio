import { scaledBackdropBlurDesign } from "./backdropBlur";
import { badgeBorderLimits } from "./badgeBorder";
import { containerPaddingLimits } from "./badgeLayout";
import { scaledCornerRadiusDesign } from "./cornerRadius";
import { designLimits } from "./designs";
import type { LayerData } from "./model";
import { scaledPhotoShadowDesign } from "./photoShadow";
import { photoStickerLimits } from "./photoStyle";
import { scaledShapeBlurDesign } from "./shapeBlur";
import { scaledTextShadowDesign } from "./textEffects";

/**
 * Redondea un grosor en píxeles a una décima y lo acota al rango aceptado por el documento v1.
 */
function clampPx(value: number, min: number, max: number) {
  const rounded = Math.round(value * 10) / 10;
  return Math.min(max, Math.max(min, rounded));
}

/**
 * Escala los grosores, rellenos, desplazamientos de sombra de silueta y desenfoque guardados en píxeles
 * dentro de `layer.design` al cambiar el tamaño del lienzo.
 * Recibe el objeto `design` actual de la capa y el factor uniforme `scale`; devuelve un `design`
 * nuevo solo si había alguna medida en píxeles que ajustar.
 */
export function scaledLayerDesign(design: LayerData["design"], scale: number): LayerData["design"] {
  if (!design) return design;
  const hasOutline = (design.textOutlineWidth ?? 0) > 0;
  const hasBorder = (design.badgeBorderWidth ?? 0) > 0;
  const hasSticker = (design.photoStickerWidth ?? 0) > 0;
  const hasPadding = (design.padding ?? 0) > 0;
  const shadowScaled = scaledPhotoShadowDesign(design, scale);
  const textShadowScaled = scaledTextShadowDesign(design, scale);
  const blurScaled = scaledShapeBlurDesign(design, scale);
  const backdropScaled = scaledBackdropBlurDesign(design, scale);
  const cornerScaled = scaledCornerRadiusDesign(design, scale);
  const hasExtra = Object.keys(shadowScaled).length > 0
    || Object.keys(textShadowScaled).length > 0
    || Object.keys(blurScaled).length > 0
    || Object.keys(backdropScaled).length > 0
    || Object.keys(cornerScaled).length > 0;
  if (!hasOutline && !hasBorder && !hasSticker && !hasPadding && !hasExtra) return design;
  // Los contornos, bordes, rellenos, sombras y desenfoques están en píxeles del anuncio: al escalar conservan su proporción.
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
    ...(hasSticker && {
      photoStickerWidth: clampPx(
        design.photoStickerWidth! * scale,
        0.1,
        photoStickerLimits.max,
      ),
    }),
    ...(hasPadding && {
      padding: clampPx(
        design.padding! * scale,
        0.1,
        containerPaddingLimits.max,
      ),
    }),
    ...shadowScaled,
    ...textShadowScaled,
    ...blurScaled,
    ...backdropScaled,
    ...cornerScaled,
  };
}
