import type { LayerData } from "./model";
import type { NormalizedOpaqueBounds } from "./opaqueBounds";
import { photoCropBox } from "./photoCrop";
import { decorativePhotoLayout, isDecorativePhotoFrame } from "./photoDecorativeFrames";
import type { MeasuredPhotoKeepZone } from "./photoKeepZones";
import { photoStickerInset } from "./photoStyle";

/**
 * Métricas puras de resolución y recorte efectivo para capas fotográficas (`kind: "photo"`).
 *
 * Calcula, usando exactamente la misma geometría que `PhotoArtwork` (`photoCropBox` y `photoStickerInset`),
 * las dimensiones naturales del archivo de imagen, su relación de aspecto, cuánto se amplió o redujo
 * al dibujarse (`scaleFactor`) y qué porcentaje del contenido real quedó recortado fuera del marco.
 * Emite los avisos informativos `PHOTO_HEAVY_CROP` y `PHOTO_LOW_RES` para orientar a la persona y a la IA.
 */

/** Porcentaje mínimo de recorte del contenido real para emitir el aviso informativo `PHOTO_HEAVY_CROP`. */
export const photoHeavyCropThreshold = 45;

/** Factor máximo de ampliación sobre los píxeles originales antes de emitir `PHOTO_LOW_RES` (1.5 = 150 %). */
export const photoLowResScaleThreshold = 1.5;

/** Resumen de resolución y recorte efectivo de una capa de foto en el informe de `qroma_medir`. */
export type MeasuredPhoto = {
  /** Ancho natural de la imagen en píxeles del archivo original. */
  naturalWidth: number;
  /** Alto natural de la imagen en píxeles del archivo original. */
  naturalHeight: number;
  /** Relación de aspecto original (`naturalWidth / naturalHeight`), redondeada a centésimas. */
  aspectRatio: number;
  /** Ancho en píxeles del anuncio al que se dibuja la imagen completa antes de recortar al marco. */
  renderedWidth: number;
  /** Alto en píxeles del anuncio al que se dibuja la imagen completa antes de recortar al marco. */
  renderedHeight: number;
  /** Factor de ampliación respecto al archivo original (`renderedWidth / naturalWidth`). > 1 amplía píxeles. */
  scaleFactor: number;
  /** Porcentaje del contenido real de la foto que queda visible dentro del marco (0 a 100). */
  visibleAreaPercent: number;
  /** Porcentaje del contenido real de la foto que queda recortado fuera del marco (0 a 100). */
  croppedPercent: number;
  /** Colores hex dominantes extraídos de la foto en OKLab (cuando la imagen tiene píxeles opacos). */
  dominantColors?: string[];
  /** Zonas protegidas proyectadas a píxeles del anuncio cuando la capa declara `design.photoKeepZones`. */
  keepZones?: MeasuredPhotoKeepZone[];
};

/** Avisos informativos sobre resolución insuficiente o recorte excesivo de una capa `photo`. */
export type PhotoMetricWarning =
  | {
    code: "PHOTO_HEAVY_CROP";
    severity: "info";
    layer: string;
    index: number;
    croppedPercent: number;
    visibleAreaPercent: number;
    fit: LayerData["fit"];
    photoZoom: number;
    hint: string;
  }
  | {
    code: "PHOTO_LOW_RES";
    severity: "info";
    layer: string;
    index: number;
    naturalWidth: number;
    naturalHeight: number;
    renderedWidth: number;
    renderedHeight: number;
    scaleFactor: number;
    hint: string;
  };

/** Redondea un número a centésimas limpias evitando ruido de punto flotante. */
function roundTwo(value: number): number {
  return Number(value.toFixed(2));
}

/**
 * Calcula las métricas de resolución y recorte real de una capa `photo` a partir de las dimensiones
 * naturales de su archivo de imagen y, si es un recorte transparente, de su caja opaca normalizada.
 *
 * En recortes transparentes (`opaqueBounds`), el porcentaje recortado mide cuánto del dibujo visible
 * (sin el aire transparente del margen) salió del marco, evitando falsos positivos al usar el `photoZoom`
 * sugerido por el catálogo para garabatos y stickers.
 */
export function measurePhotoMetrics(
  item: Pick<LayerData, "kind" | "style" | "fit" | "width" | "height" | "photoZoom" | "focusX" | "focusY" | "reflection" | "design">,
  imageSize: { width: number; height: number },
  opaqueBounds?: NormalizedOpaqueBounds,
  dominantColors?: readonly string[],
): MeasuredPhoto | null {
  if (item.kind !== "photo" || !(imageSize.width > 0) || !(imageSize.height > 0)) return null;
  const box = photoCropBox(item, imageSize);
  const decorativeFrame = isDecorativePhotoFrame(item.style) ? item.style : null;
  const stickerPad = photoStickerInset(item);

  // Replica exactamente el encuadre que PhotoArtwork aplica en Polaroid/35 mm (ventana interior) o con borde sticker.
  let frameW = item.width;
  let frameH = box.height;
  let drawX = box.x;
  let drawY = box.y;
  let drawWidth = box.width;
  let drawHeight = box.imageHeight;
  if (decorativeFrame) {
    const { window: win } = decorativePhotoLayout(decorativeFrame, item.width, box.height);
    const windowBox = photoCropBox({ ...item, width: win.width, height: win.height, reflection: false }, imageSize);
    frameW = win.width;
    frameH = win.height;
    drawX = windowBox.x;
    drawY = windowBox.y;
    drawWidth = windowBox.width;
    drawHeight = windowBox.imageHeight;
  } else if (stickerPad > 0) {
    const cutoutBox = photoCropBox({
      ...item,
      width: Math.max(1, item.width - stickerPad * 2),
      height: Math.max(1, box.height - stickerPad * 2),
      reflection: false,
    }, imageSize);
    drawX = stickerPad + cutoutBox.x;
    drawY = stickerPad + cutoutBox.y;
    drawWidth = cutoutBox.width;
    drawHeight = cutoutBox.imageHeight;
  }

  // En recortes transparentes evalúa el área útil (`opaqueBounds`) para no contar aire transparente como recorte.
  const subject = opaqueBounds ?? { left: 0, top: 0, right: 1, bottom: 1 };
  const rawLeft = drawX + subject.left * drawWidth;
  const rawRight = drawX + subject.right * drawWidth;
  const rawTop = drawY + subject.top * drawHeight;
  const rawBottom = drawY + subject.bottom * drawHeight;
  const subjectWidth = Math.max(0, rawRight - rawLeft);
  const subjectHeight = Math.max(0, rawBottom - rawTop);
  const subjectArea = subjectWidth * subjectHeight;

  // Respeta el espejo horizontal/vertical antes de intersectar contra el marco visible [0..frameW, 0..frameH].
  const left = item.design?.flip ? frameW - rawRight : rawLeft;
  const right = item.design?.flip ? frameW - rawLeft : rawRight;
  const top = item.design?.flipY ? frameH - rawBottom : rawTop;
  const bottom = item.design?.flipY ? frameH - rawTop : rawBottom;

  const visibleWidth = Math.max(0, Math.min(frameW, right) - Math.max(0, left));
  const visibleHeight = Math.max(0, Math.min(frameH, bottom) - Math.max(0, top));
  const visibleRatio = subjectArea > 0 ? Math.min(1, Math.max(0, (visibleWidth * visibleHeight) / subjectArea)) : 1;
  const visibleAreaPercent = roundTwo(visibleRatio * 100);
  const croppedPercent = roundTwo(Math.max(0, 100 - visibleAreaPercent));

  const scaleFactor = roundTwo(Math.max(drawWidth / imageSize.width, drawHeight / imageSize.height));
  return {
    naturalWidth: Math.round(imageSize.width),
    naturalHeight: Math.round(imageSize.height),
    aspectRatio: roundTwo(imageSize.width / imageSize.height),
    renderedWidth: roundTwo(drawWidth),
    renderedHeight: roundTwo(drawHeight),
    scaleFactor,
    visibleAreaPercent,
    croppedPercent,
    ...(dominantColors?.length ? { dominantColors: [...dominantColors] } : {}),
  };
}

/**
 * Emite avisos informativos (`PHOTO_HEAVY_CROP` y `PHOTO_LOW_RES`) cuando una foto pierde demasiado
 * encuadre o se amplía por encima de su resolución nativa.
 */
export function photoMetricWarnings(
  item: Pick<LayerData, "name" | "fit" | "photoZoom">,
  index: number,
  metrics: MeasuredPhoto,
): PhotoMetricWarning[] {
  const warnings: PhotoMetricWarning[] = [];
  if (metrics.croppedPercent >= photoHeavyCropThreshold) {
    warnings.push({
      code: "PHOTO_HEAVY_CROP",
      severity: "info",
      layer: item.name,
      index,
      croppedPercent: metrics.croppedPercent,
      visibleAreaPercent: metrics.visibleAreaPercent,
      fit: item.fit,
      photoZoom: item.photoZoom ?? 1,
      hint: `Se recorta el ${metrics.croppedPercent} % de la foto (proporción original ${metrics.naturalWidth}×${metrics.naturalHeight}); acerca la proporción de la caja o reduce photoZoom.`,
    });
  }
  if (metrics.scaleFactor > photoLowResScaleThreshold) {
    warnings.push({
      code: "PHOTO_LOW_RES",
      severity: "info",
      layer: item.name,
      index,
      naturalWidth: metrics.naturalWidth,
      naturalHeight: metrics.naturalHeight,
      renderedWidth: metrics.renderedWidth,
      renderedHeight: metrics.renderedHeight,
      scaleFactor: metrics.scaleFactor,
      hint: `La imagen (${metrics.naturalWidth}×${metrics.naturalHeight} px) se amplía ${metrics.scaleFactor}×; reduce la caja, baja photoZoom o usa una foto de mayor resolución para mantener nitidez.`,
    });
  }
  return warnings;
}
