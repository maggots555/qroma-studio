import type { LayerData } from "./model";

/**
 * Acabados de color que una foto puede guardar en `design.photoFilter`.
 * "none" (o ausente) conserva los colores originales de la imagen.
 */
export const photoFilters = ["none", "bw", "warm", "cool", "contrast", "duotone"] as const;
export type PhotoFilter = (typeof photoFilters)[number];

/** Etiquetas visibles para el selector de acabado fotográfico en el inspector. */
export const photoFilterLabels: Record<PhotoFilter, string> = {
  none: "Original",
  bw: "Blanco y negro",
  warm: "Cálido",
  cool: "Frío",
  contrast: "Alto contraste",
  duotone: "Duotono",
};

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

/** Indica si la capa acepta ajustes de velo de color, borde sticker y acabado fotográfico. */
export function acceptsPhotoStyle(item: Pick<LayerData, "kind">) {
  return item.kind === "photo";
}

/**
 * Arma la cadena CSS `ctx.filter` combinando la mejora rápida (`enhanced`) y el acabado elegido.
 * Devuelve cadena vacía cuando no hay ningún ajuste activo para evitar crear un lienzo auxiliar innecesario.
 */
export function photoCanvasFilter(enhanced: boolean, filter?: PhotoFilter): string {
  const parts: string[] = [];
  if (enhanced) parts.push("contrast(1.12) saturate(1.12)");
  if (filter === "bw") parts.push("grayscale(1) contrast(1.08)");
  else if (filter === "warm") parts.push("sepia(0.28) saturate(1.22) brightness(1.03)");
  else if (filter === "cool") parts.push("saturate(0.88) hue-rotate(12deg) brightness(1.02)");
  else if (filter === "contrast") parts.push("contrast(1.32) saturate(1.16)");
  return parts.join(" ");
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
