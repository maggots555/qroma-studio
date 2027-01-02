import type { NormalizedOpaqueBounds } from "./opaqueBounds";
import type { PhotoBackground, PhotoCrop } from "./assetCard";

/** Orientación visual de una fotografía a partir de su relación ancho/alto. */
export type ImageOrientation = "portrait" | "landscape" | "square";

/** Tope de imágenes locales en una sola hoja de contacto PNG para evitar lienzos desmedidos en memoria. */
export const maxLocalImagePreviewBatch = 24;

/** Resumen geométrico de una imagen (archivo original y, en recortes transparentes, proporción de la silueta visible). */
export type ImageDimensionsSummary = {
  /** Ancho natural del archivo original en píxeles. */
  width: number;
  /** Alto natural del archivo original en píxeles. */
  height: number;
  /** Relación ancho / alto del archivo original redondeada a centésimas (ej. 0.75 para 3:4, 1.33 para 4:3). */
  aspectRatio: number;
  /** Orientación general (`portrait`, `landscape` o `square`) para elegir marcos sin recorte excesivo. */
  orientation: ImageOrientation;
  /**
   * Relación ancho / alto real de la silueta visible sin aire transparente, redondeada a centésimas.
   * Solo se incluye en recortes transparentes con `opaqueBounds` válido y ayuda a dimensionar la caja
   * cuando la figura ocupa una franja mucho más ancha o más alta que el lienzo completo del PNG.
   */
  opaqueAspectRatio?: number;
};

/** Ficha de análisis que devuelve `qroma_medir` al inspeccionar una imagen local antes de maquetar. */
export type LocalImageInfo = ImageDimensionsSummary & {
  /** Identificador enviado en `imagenes` para referenciar esta foto como `assetId`. */
  id: string;
  /** Clasificación del borde exterior (`dark`, `light`, `transparent` o `mixed`). */
  background: PhotoBackground;
  /** Nota orientativa sobre si conviene o no aplicar `clear-light` o usar `fit: contain`. */
  note: string;
  /** Punto de partida de encuadre (`focusX`, `focusY` de 0 a 1 y `photoZoom` de 1 a 8). */
  crop: PhotoCrop;
  /** Caja visible real sin aire transparente (0 a 1), solo en recortes con fondo transparente. */
  opaqueBounds?: NormalizedOpaqueBounds;
  /** true cuando un recorte transparente tiene trazo exterior oscuro (conviene borde sticker claro en fondos oscuros). */
  darkOutline?: true;
  /** Hasta 4 colores hex dominantes extraídos de la imagen para armonizar `palette`. */
  dominantColors?: string[];
};

/** Datos mínimos de la ficha visual calculada por `describePhoto` necesarios para armar `LocalImageInfo`. */
export type LocalImageCardInput = {
  background: PhotoBackground;
  note: string;
  crop: PhotoCrop;
  opaqueBounds?: NormalizedOpaqueBounds;
  darkOutline?: true;
  dominantColors?: string[];
};

/**
 * Clasifica la orientación de una imagen a partir de sus dimensiones en píxeles.
 * Considera `square` cualquier proporción entre 0.95 y 1.05 para tolerar recortes casi cuadrados,
 * `landscape` cuando es más ancha y `portrait` cuando es más alta.
 */
export function imageOrientation(width: number, height: number): ImageOrientation {
  if (!(width > 0) || !(height > 0)) return "square";
  const ratio = width / height;
  if (ratio > 1.05) return "landscape";
  if (ratio < 0.95) return "portrait";
  return "square";
}

/**
 * Calcula la relación ancho / alto real de la silueta visible de un recorte transparente (`opaqueBounds`)
 * proyectada sobre las dimensiones naturales en píxeles del archivo.
 * Devuelve `undefined` si no hay `opaqueBounds` válido o si su área es degenerada.
 */
export function opaqueAspectRatioOf(
  width: number,
  height: number,
  opaqueBounds?: NormalizedOpaqueBounds,
): number | undefined {
  if (!opaqueBounds || !(width > 0) || !(height > 0)) return undefined;
  const visibleWidth = (opaqueBounds.right - opaqueBounds.left) * width;
  const visibleHeight = (opaqueBounds.bottom - opaqueBounds.top) * height;
  if (!(visibleWidth > 0) || !(visibleHeight > 0)) return undefined;
  return Number((visibleWidth / visibleHeight).toFixed(2));
}

/**
 * Calcula el resumen geométrico compartido entre las fichas de catálogo (`assetCard.ts`) y la inspección
 * de imágenes locales (`buildLocalImageInfo`): dimensiones naturales en píxeles, relación de aspecto,
 * orientación y, en recortes transparentes, la relación de aspecto de la silueta visible (`opaqueAspectRatio`).
 */
export function imageDimensionsOf(
  width: number,
  height: number,
  opaqueBounds?: NormalizedOpaqueBounds,
): ImageDimensionsSummary {
  const safeWidth = Math.max(1, Math.round(width));
  const safeHeight = Math.max(1, Math.round(height));
  const opaqueAspectRatio = opaqueAspectRatioOf(safeWidth, safeHeight, opaqueBounds);
  return {
    width: safeWidth,
    height: safeHeight,
    aspectRatio: Number((safeWidth / safeHeight).toFixed(2)),
    orientation: imageOrientation(safeWidth, safeHeight),
    ...(opaqueAspectRatio !== undefined && { opaqueAspectRatio }),
  };
}

/**
 * Arma la ficha de inspección previa de una imagen local combinando sus dimensiones naturales,
 * su relación de aspecto, su orientación y el análisis de píxeles (`background`, `crop`, `opaqueBounds`,
 * `darkOutline` y `dominantColors`) que comparte con el catálogo nativo de Qroma.
 */
export function buildLocalImageInfo(
  id: string,
  width: number,
  height: number,
  card: LocalImageCardInput,
): LocalImageInfo {
  const dimensions = imageDimensionsOf(width, height, card.opaqueBounds);
  return {
    id,
    ...dimensions,
    background: card.background,
    note: card.note,
    crop: card.crop,
    ...(card.opaqueBounds && { opaqueBounds: card.opaqueBounds }),
    ...(card.darkOutline && { darkOutline: true as const }),
    ...(card.dominantColors?.length && { dominantColors: [...card.dominantColors] }),
  };
}
