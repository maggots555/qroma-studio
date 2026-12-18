import type { z } from "zod";
import type { LayerData } from "./model";

/**
 * Reglas puras y cálculo de propiedades para la sombra proyectada de silueta en fotos (`photo`).
 *
 * A diferencia de `contactShadow` (sombra ovalada de piso), esta sombra sigue el contorno real
 * de la imagen (incluido el canal alfa de un PNG recortado, su máscara o su marco geométrico)
 * con opacidad, color, difuminado y desplazamiento horizontal/vertical en píxeles del anuncio.
 */

/** Límites permitidos por el documento v1 para los ajustes de sombra de silueta en fotos. */
export const photoShadowLimits = {
  opacity: { min: 0, max: 1 },
  blur: { min: 0, max: 80 },
  offset: { min: -80, max: 80 },
} as const;

/** Valores iniciales usados cuando se enciende la sombra de silueta sin fijar cada detalle. */
export const photoShadowDefaults = {
  color: "#000000",
  blur: 18,
  offsetX: 0,
  offsetY: 12,
} as const;

/** Configuración activa de sombra de silueta lista para dibujar en Konva o Canvas 2D. */
export type PhotoShadow = {
  opacity: number;
  color: string;
  blur: number;
  offsetX: number;
  offsetY: number;
};

/**
 * Indica si la capa acepta sombra proyectada de silueta.
 * Solo las capas `photo` disponen de silueta fotográfica recortada o enmarcada.
 */
export function acceptsPhotoShadow(item: Pick<LayerData, "kind">): boolean {
  return item.kind === "photo";
}

/**
 * Devuelve la configuración completa de sombra de silueta cuando está activa (`opacity > 0`),
 * o `null` si está apagada o si la capa no es una foto.
 */
export function photoShadowProps(item: Pick<LayerData, "kind" | "design">): PhotoShadow | null {
  const opacity = item.design?.photoShadowOpacity ?? 0;
  if (!acceptsPhotoShadow(item) || !(opacity > 0)) return null;
  return {
    opacity,
    color: item.design?.photoShadowColor ?? photoShadowDefaults.color,
    blur: item.design?.photoShadowBlur ?? photoShadowDefaults.blur,
    offsetX: item.design?.photoShadowOffsetX ?? photoShadowDefaults.offsetX,
    offsetY: item.design?.photoShadowOffsetY ?? photoShadowDefaults.offsetY,
  };
}

/**
 * Traduce la sombra de silueta a atributos nativos de Konva para `<Image>` o `<Shape>`.
 * Las medidas están en píxeles del anuncio: `blur = 0` genera una sombra nítida estilo sticker/cómic.
 */
export function photoShadowKonvaProps(shadow: PhotoShadow | null) {
  if (!shadow) return {};
  return {
    shadowColor: shadow.color,
    shadowOpacity: shadow.opacity,
    shadowBlur: shadow.blur,
    shadowOffsetX: shadow.offsetX,
    shadowOffsetY: shadow.offsetY,
    shadowEnabled: true,
  };
}

/**
 * Indica si la foto necesita recortarse o voltearse en un lienzo auxiliar antes de proyectar su sombra de silueta.
 *
 * En fotos `plain` con `fit: "contain"`, sin zoom extra, sin reflejo y sin espejo (`flip`/`flipY`), la imagen
 * ya cabe entera con escala positiva y Konva proyecta la sombra directamente sobre el canal alfa sin recortar el blur.
 * En cambio, si tiene marco geométrico (`photoRound`, `photoArch`, etc.), `fit: "cover"`, `photoZoom > 1`, reflejo
 * o espejo (`flip`/`flipY`), primero se compone la silueta en un lienzo auxiliar con escala `+1`: así la sombra
 * respeta el recorte externo y conserva siempre la dirección real de `offsetX`/`offsetY` (evitando que Konva
 * invierta el signo de `shadowOffset` al descomponer una matriz con escala negativa).
 */
export function photoShadowNeedsFrameBuffer(
  item: Pick<LayerData, "style" | "fit" | "photoZoom" | "reflection" | "design">,
): boolean {
  return item.style !== "plain"
    || item.fit === "cover"
    || (item.photoZoom ?? 1) > 1
    || item.reflection
    || Boolean(item.design?.flip)
    || Boolean(item.design?.flipY);
}

/** Redondea una medida en píxeles a décimas y la acota al intervalo permitido del contrato v1. */
function clampShadowPx(value: number, min: number, max: number): number {
  const rounded = Math.round(value * 10) / 10;
  return Math.min(max, Math.max(min, rounded));
}

/**
 * Escala los valores en píxeles de la sombra de silueta (`blur`, `offsetX`, `offsetY`)
 * al redimensionar el lienzo con un factor uniforme `scale`.
 * Devuelve un objeto parcial con solo los campos presentes que cambiaron.
 */
export function scaledPhotoShadowDesign(
  design: LayerData["design"],
  scale: number,
): Partial<NonNullable<LayerData["design"]>> {
  if (!design) return {};
  const scaled: Partial<NonNullable<LayerData["design"]>> = {};
  if (design.photoShadowBlur !== undefined && design.photoShadowBlur > 0) {
    scaled.photoShadowBlur = clampShadowPx(
      design.photoShadowBlur * scale,
      photoShadowLimits.blur.min,
      photoShadowLimits.blur.max,
    );
  }
  if (design.photoShadowOffsetX !== undefined && design.photoShadowOffsetX !== 0) {
    scaled.photoShadowOffsetX = clampShadowPx(
      design.photoShadowOffsetX * scale,
      photoShadowLimits.offset.min,
      photoShadowLimits.offset.max,
    );
  }
  if (design.photoShadowOffsetY !== undefined && design.photoShadowOffsetY !== 0) {
    scaled.photoShadowOffsetY = clampShadowPx(
      design.photoShadowOffsetY * scale,
      photoShadowLimits.offset.min,
      photoShadowLimits.offset.max,
    );
  }
  return scaled;
}

/**
 * Valida dentro de `documentSchema` que los ajustes de sombra de silueta se guarden
 * únicamente en capas de tipo `photo`.
 */
export function validatePhotoShadow(
  item: LayerData,
  index: number,
  ctx: z.RefinementCtx,
) {
  const field = item.design?.photoShadowOpacity !== undefined ? "photoShadowOpacity"
    : item.design?.photoShadowColor !== undefined ? "photoShadowColor"
    : item.design?.photoShadowBlur !== undefined ? "photoShadowBlur"
    : item.design?.photoShadowOffsetX !== undefined ? "photoShadowOffsetX"
    : item.design?.photoShadowOffsetY !== undefined ? "photoShadowOffsetY" : null;
  if (field && !acceptsPhotoShadow(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", field],
      message: "Usa la sombra de silueta solo en capas de foto",
    });
  }
}
