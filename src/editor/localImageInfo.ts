import type { NormalizedOpaqueBounds } from "./opaqueBounds";
import type { PhotoBackground, PhotoCrop } from "./assetCard";

/** Orientación visual de una fotografía a partir de su relación ancho/alto. */
export type ImageOrientation = "portrait" | "landscape" | "square";

/** Tope de imágenes locales en una sola hoja de contacto PNG para evitar lienzos desmedidos en memoria. */
export const maxLocalImagePreviewBatch = 24;

/** Ficha de análisis que devuelve `qroma_medir` al inspeccionar una imagen local antes de maquetar. */
export type LocalImageInfo = {
  /** Identificador enviado en `imagenes` para referenciar esta foto como `assetId`. */
  id: string;
  /** Ancho natural del archivo original en píxeles. */
  width: number;
  /** Alto natural del archivo original en píxeles. */
  height: number;
  /** Relación ancho / alto redondeada a centésimas (ej. 0.75 para 3:4, 1.33 para 4:3). */
  aspectRatio: number;
  /** Orientación general (`portrait`, `landscape` o `square`) para elegir marcos sin recorte excesivo. */
  orientation: ImageOrientation;
  /** Clasificación del borde exterior (`dark`, `light`, `transparent` o `mixed`). */
  background: PhotoBackground;
  /** Nota orientativa sobre si conviene o no aplicar `clear-light` o usar `fit: contain`. */
  note: string;
  /** Punto de partida de encuadre (`focusX`, `focusY` de 0 a 1 y `photoZoom` de 1 a 8). */
  crop: PhotoCrop;
  /** Caja visible real sin aire transparente (0 a 1), solo en recortes con fondo transparente. */
  opaqueBounds?: NormalizedOpaqueBounds;
  /** Hasta 4 colores hex dominantes extraídos de la imagen para armonizar `palette`. */
  dominantColors?: string[];
};

/** Datos mínimos de la ficha visual calculada por `describePhoto` necesarios para armar `LocalImageInfo`. */
export type LocalImageCardInput = {
  background: PhotoBackground;
  note: string;
  crop: PhotoCrop;
  opaqueBounds?: NormalizedOpaqueBounds;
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
 * Arma la ficha de inspección previa de una imagen local combinando sus dimensiones naturales,
 * su relación de aspecto, su orientación y el análisis de píxeles (`background`, `crop`, `opaqueBounds`
 * y `dominantColors`) que comparte con el catálogo nativo de Qroma.
 */
export function buildLocalImageInfo(
  id: string,
  width: number,
  height: number,
  card: LocalImageCardInput,
): LocalImageInfo {
  const safeWidth = Math.max(1, Math.round(width));
  const safeHeight = Math.max(1, Math.round(height));
  return {
    id,
    width: safeWidth,
    height: safeHeight,
    aspectRatio: Number((safeWidth / safeHeight).toFixed(2)),
    orientation: imageOrientation(safeWidth, safeHeight),
    background: card.background,
    note: card.note,
    crop: card.crop,
    ...(card.opaqueBounds && { opaqueBounds: card.opaqueBounds }),
    ...(card.dominantColors?.length && { dominantColors: [...card.dominantColors] }),
  };
}
