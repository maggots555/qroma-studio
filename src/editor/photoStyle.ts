import type { z } from "zod";
import type { LayerData } from "./model";
import { validatePhotoKeepZones } from "./photoKeepZones";

/**
 * Acabados de color que una foto puede guardar en `design.photoFilter`.
 * "none" (o ausente) conserva los colores originales de la imagen.
 */
export const photoFilters = [
  "none",
  "bw",
  "warm",
  "cool",
  "contrast",
  "warmFilm",
  "pastelInstant",
  "editorialMatte",
  "duotone",
  "risograph",
] as const;
export type PhotoFilter = (typeof photoFilters)[number];

/** Etiquetas visibles para el selector de acabado fotográfico en el inspector. */
export const photoFilterLabels: Record<PhotoFilter, string> = {
  none: "Original",
  bw: "Blanco y negro",
  warm: "Cálido",
  cool: "Frío",
  contrast: "Alto contraste",
  warmFilm: "Película cálida",
  pastelInstant: "Instantánea suave",
  editorialMatte: "Mate editorial",
  duotone: "Duotono",
  risograph: "Risografía (semitono)",
};

/** Rango de intensidad del acabado fotográfico (`photoFilter`), de 0 (sin efecto) a 1 (efecto completo). */
export const photoFilterIntensityLimits = { min: 0, max: 1 } as const;

/** Rango de ajustes básicos de tono (brillo, contraste y saturación) en porcentaje relativo (-100 a 100; 0 = neutro). */
export const photoToneLimits = { min: -100, max: 100 } as const;

/** Rango de opacidad del velo de color sobre la foto, de 0 (apagado) a 1 (opaco). */
export const photoOverlayLimits = { min: 0, max: 1 } as const;

/** Color inicial del velo cuando la persona sube la opacidad por primera vez. */
export const defaultPhotoOverlayColor = "#0f172a";

/** Rango del borde tipo sticker en píxeles del anuncio: 0 lo apaga y 40 deja un contorno muy grueso. */
export const photoStickerLimits = { min: 0, max: 40 } as const;

/** Color inicial del borde tipo sticker, inspirado en calcomanías troqueladas clásicas. */
export const defaultPhotoStickerColor = "#ffffff";

/** Configuración activa del velo de color que se compone sobre la silueta visible de una foto. */
export type PhotoOverlay = {
  fill: string;
  opacity: number;
};

/** Configuración activa del borde tipo sticker de una foto, en píxeles del anuncio. */
export type PhotoSticker = {
  width: number;
  color: string;
};

/** Ajustes numéricos de intensidad del acabado y tono básico (brillo, contraste y saturación) de una foto. */
export type PhotoToneAdjustments = {
  /** Fuerza del acabado `photoFilter`, de 0 (apagado) a 1 (efecto completo, valor por defecto). */
  filterIntensity: number;
  /** Ajuste relativo de brillo de -100 a 100 (0 conserva el original). */
  brightness: number;
  /** Ajuste relativo de contraste de -100 a 100 (0 conserva el original). */
  contrast: number;
  /** Ajuste relativo de saturación de -100 a 100 (0 conserva el original). */
  saturation: number;
};

/** Indica si la capa acepta ajustes de velo de color, borde sticker, tono básico y acabado fotográfico. */
export function acceptsPhotoStyle(item: Pick<LayerData, "kind">) {
  return item.kind === "photo";
}

/**
 * Extrae los ajustes de intensidad de filtro y tono básico de una capa de foto con sus valores por defecto.
 * En capas que no son `photo` devuelve valores neutros para no alterar otros recursos.
 */
export function photoToneAdjustments(item: Pick<LayerData, "kind" | "design">): PhotoToneAdjustments {
  if (!acceptsPhotoStyle(item)) {
    return { filterIntensity: 1, brightness: 0, contrast: 0, saturation: 0 };
  }
  return {
    filterIntensity: item.design?.photoFilterIntensity ?? 1,
    brightness: item.design?.photoBrightness ?? 0,
    contrast: item.design?.photoContrast ?? 0,
    saturation: item.design?.photoSaturation ?? 0,
  };
}

/** Formatea un número CSS con hasta 3 decimales limpios sin ceros innecesarios. */
function cssFactor(value: number): string {
  return Number(Math.max(0, value).toFixed(3)).toString();
}

/**
 * Arma la cadena CSS `ctx.filter` combinando la mejora rápida (`enhanced`), el acabado elegido
 * escalado por su intensidad (`0..1`) y los ajustes básicos de brillo, contraste y saturación (`-100..100`).
 * Devuelve cadena vacía cuando no hay ningún ajuste activo para evitar crear un lienzo auxiliar innecesario.
 */
export function photoCanvasFilter(
  enhanced: boolean,
  filter?: PhotoFilter,
  adjustments?: Partial<PhotoToneAdjustments>,
): string {
  const parts: string[] = [];
  if (enhanced) parts.push("contrast(1.12) saturate(1.12)");
  const intensity = Math.min(1, Math.max(0, adjustments?.filterIntensity ?? 1));
  if (intensity > 0) {
    if (filter === "bw") {
      parts.push(`grayscale(${cssFactor(intensity)}) contrast(${cssFactor(1 + 0.08 * intensity)})`);
    } else if (filter === "warm") {
      parts.push(
        `sepia(${cssFactor(0.28 * intensity)}) saturate(${cssFactor(1 + 0.22 * intensity)}) brightness(${cssFactor(1 + 0.03 * intensity)})`,
      );
    } else if (filter === "cool") {
      parts.push(
        `saturate(${cssFactor(1 - 0.12 * intensity)}) hue-rotate(${cssFactor(12 * intensity)}deg) brightness(${cssFactor(1 + 0.02 * intensity)})`,
      );
    } else if (filter === "contrast") {
      parts.push(`contrast(${cssFactor(1 + 0.32 * intensity)}) saturate(${cssFactor(1 + 0.16 * intensity)})`);
    } else if (filter === "warmFilm") {
      // Unifica fotos tomadas bajo distinta luz con calidez sutil de rollo analógico sin sobre-saturar.
      parts.push(
        `sepia(${cssFactor(0.16 * intensity)}) saturate(${cssFactor(1 + 0.06 * intensity)}) contrast(${cssFactor(1 + 0.04 * intensity)}) brightness(${cssFactor(1 + 0.02 * intensity)})`,
      );
    } else if (filter === "pastelInstant") {
      // Suaviza sombras duras y altas luces al estilo de una foto instantánea impresa.
      parts.push(
        `contrast(${cssFactor(1 - 0.08 * intensity)}) brightness(${cssFactor(1 + 0.06 * intensity)}) saturate(${cssFactor(1 - 0.12 * intensity)}) sepia(${cssFactor(0.1 * intensity)})`,
      );
    } else if (filter === "editorialMatte") {
      // Acabado calmado tipo revista/zine que armoniza tonos de piel, flores y fondos en una serie.
      parts.push(
        `contrast(${cssFactor(1 - 0.05 * intensity)}) saturate(${cssFactor(1 - 0.16 * intensity)}) brightness(${cssFactor(1 + 0.03 * intensity)}) sepia(${cssFactor(0.05 * intensity)})`,
      );
    }
  }
  const brightness = adjustments?.brightness ?? 0;
  const contrast = adjustments?.contrast ?? 0;
  const saturation = adjustments?.saturation ?? 0;
  // Los ajustes básicos son lineales respecto al valor neutro 0: +25 suma 25 % y -25 resta 25 %.
  if (brightness !== 0) parts.push(`brightness(${cssFactor(1 + brightness / 100)})`);
  if (contrast !== 0) parts.push(`contrast(${cssFactor(1 + contrast / 100)})`);
  if (saturation !== 0) parts.push(`saturate(${cssFactor(1 + saturation / 100)})`);
  return parts.join(" ");
}

/**
 * Valida dentro de `documentSchema` que los campos de estilo, tono básico, velo y sticker
 * fotográficos se guarden únicamente en capas de tipo `photo`.
 */
export function validatePhotoStyle(item: LayerData, index: number, ctx: z.RefinementCtx) {
  const design = item.design;
  const photoField = design?.photoOverlayOpacity !== undefined ? "photoOverlayOpacity"
    : design?.photoOverlayColor !== undefined ? "photoOverlayColor"
    : design?.photoFilter !== undefined ? "photoFilter"
    : design?.photoFilterIntensity !== undefined ? "photoFilterIntensity"
    : design?.photoBrightness !== undefined ? "photoBrightness"
    : design?.photoContrast !== undefined ? "photoContrast"
    : design?.photoSaturation !== undefined ? "photoSaturation"
    : design?.photoStickerWidth !== undefined ? "photoStickerWidth"
    : design?.photoStickerColor !== undefined ? "photoStickerColor" : null;
  if (photoField && !acceptsPhotoStyle(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", photoField],
      message: "Usa el velo de color, el borde sticker, los ajustes de tono y el acabado fotográfico solo en capas de foto",
    });
  }
  validatePhotoKeepZones(item, index, ctx);
}

/**
 * Devuelve el color y la opacidad del velo sobre la foto cuando está activo, o null si está apagado.
 * El velo se aplica respetando la transparencia real de la foto para no teñir fondos recortados.
 */
export function photoOverlayProps(item: Pick<LayerData, "kind" | "design">): PhotoOverlay | null {
  const opacity = item.design?.photoOverlayOpacity ?? 0;
  if (!acceptsPhotoStyle(item) || !(opacity > 0)) return null;
  return {
    fill: item.design?.photoOverlayColor ?? defaultPhotoOverlayColor,
    opacity,
  };
}

/**
 * Devuelve el grosor en píxeles del anuncio y el color del borde tipo sticker cuando está activo,
 * o null si está apagado o la capa no es una foto.
 */
export function photoStickerProps(item: Pick<LayerData, "kind" | "design">): PhotoSticker | null {
  const width = item.design?.photoStickerWidth ?? 0;
  if (!acceptsPhotoStyle(item) || !(width > 0)) return null;
  return {
    width,
    color: item.design?.photoStickerColor ?? defaultPhotoStickerColor,
  };
}

/**
 * Devuelve el margen interior en píxeles que reserva una foto `plain` en modo `contain`
 * para que el borde tipo sticker quepa completo dentro de su caja sin recortarse.
 * Lo comparten PhotoArtwork, ContactShadow y usePhotoCropGesture para usar la misma geometría.
 */
export function photoStickerInset(item: Pick<LayerData, "kind" | "style" | "fit" | "design">): number {
  if (item.style !== "plain" || item.fit !== "contain") return 0;
  const sticker = photoStickerProps(item);
  return sticker ? Math.ceil(sticker.width) : 0;
}
