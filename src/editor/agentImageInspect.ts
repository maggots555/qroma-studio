import { stageAgentImages, type AgentImageSource } from "./agentImages";
import { photoCard, photoThumbnail } from "./assetCard";
import { renderContactSheet, type ContactSheetEntry } from "./contactSheet";
import {
  buildLocalImageInfo,
  maxLocalImagePreviewBatch,
  type LocalImageInfo,
} from "./localImageInfo";
import { loadImage } from "./Scene";

/** Resultado completo de inspeccionar un lote de imágenes locales antes de armar la receta. */
export type LocalImageInspectionReport = {
  /** Cantidad total de imágenes locales analizadas. */
  count: number;
  /** Fichas en el mismo orden en que llegaron en `imagenes`. */
  images: LocalImageInfo[];
  /** Hoja de contacto PNG en base64 (etiquetada por `id`) cuando se pidió `includePreview: true`. */
  preview?: string;
};

/**
 * Valida y analiza imágenes locales cargadas por MCP o consola sin crear ningún anuncio ni escribir archivos.
 * Reutiliza `stageAgentImages` (mismas reglas de formato, 24 MB, 50 MP y colisión de claves), `photoCard`
 * (fondo, encuadre sugerido, silueta opaca y colores dominantes) y `renderContactSheet` si se solicita
 * `includePreview: true`, devolviendo dimensiones, orientación y colores listos para diseñar.
 */
export async function inspectAgentImages(
  imageSources: readonly AgentImageSource[],
  includePreview = false,
): Promise<LocalImageInspectionReport> {
  if (!imageSources.length) {
    throw Error("Indica al menos una imagen local para inspeccionar.");
  }
  if (includePreview && imageSources.length > maxLocalImagePreviewBatch) {
    throw Error(
      `La vista previa de imágenes locales admite hasta ${maxLocalImagePreviewBatch} archivos por llamada; consulta sin vistaPrevia o en lotes más cortos.`,
    );
  }
  // Valida que cada archivo sea JPG/PNG/WebP decodificable y que ningún id choque con el catálogo.
  await stageAgentImages(imageSources);

  const inspected: Array<{ info: LocalImageInfo; thumbnail?: string }> = new Array(imageSources.length);
  // Decodifica de cuatro en cuatro para no agotar memoria si se envían muchas fotografías grandes.
  for (let start = 0; start < imageSources.length; start += 4) {
    const slice = imageSources.slice(start, start + 4);
    await Promise.all(slice.map(async ({ id }, offset) => {
      const [image, card] = await Promise.all([loadImage(id), photoCard(id)]);
      const info = buildLocalImageInfo(id, image.naturalWidth, image.naturalHeight, card);
      const thumbnail = includePreview ? await photoThumbnail(id) : undefined;
      inspected[start + offset] = { info, thumbnail };
    }));
  }

  const images = inspected.map((entry) => entry.info);
  const sheetEntries: ContactSheetEntry[] = includePreview
    ? inspected.flatMap((entry) => (entry.thumbnail ? [{ id: entry.info.id, preview: entry.thumbnail }] : []))
    : [];
  const preview = includePreview && sheetEntries.length ? await renderContactSheet(sheetEntries) : undefined;
  return {
    count: images.length,
    images,
    ...(preview && { preview }),
  };
}
