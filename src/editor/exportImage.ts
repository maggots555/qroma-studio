import {
  exportFileName,
  exportFormatMeta,
  exportQualityLimits,
  normalizedExportQuality,
  type ExportFormat,
} from "./exportFormat";
import type { TemplateDocument } from "./model";
import { surface, withRenderedScene } from "./Scene";
import { download } from "./storage";

/**
 * Convierte el lienzo renderizado en un archivo PNG, JPG o WebP.
 * Para JPG coloca un fondo blanco detrás para evitar que áreas transparentes se exporten en negro.
 */
export function canvasToExportBlob(
  canvas: HTMLCanvasElement,
  format: ExportFormat,
  qualityPercent: number = exportQualityLimits.default,
): Promise<Blob> {
  const meta = exportFormatMeta[format];
  let source = canvas;
  if (format === "jpeg") {
    const flattened = surface(canvas.width, canvas.height);
    const ctx = flattened.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, flattened.width, flattened.height);
    ctx.drawImage(canvas, 0, 0);
    source = flattened;
  }
  const quality = meta.supportsQuality ? normalizedExportQuality(qualityPercent) : undefined;
  return new Promise((ok, fail) =>
    source.toBlob(
      (blob) => (blob ? ok(blob) : fail(Error(`No se pudo generar el archivo ${meta.label}.`))),
      meta.mime,
      quality,
    ),
  );
}

/** Renderiza el documento a tamaño real y devuelve el Blob de imagen en el formato elegido. */
export function renderExportImage(
  doc: TemplateDocument,
  format: ExportFormat,
  qualityPercent: number = exportQualityLimits.default,
): Promise<Blob> {
  return withRenderedScene(doc, (stage) =>
    canvasToExportBlob(stage.toCanvas({ pixelRatio: 1 }), format, qualityPercent),
  );
}

/**
 * Renderiza el documento una sola vez y devuelve tanto el PNG como el JPEG desde el mismo lienzo.
 * Evita volver a montar Konva y decodificar imágenes cuando CLI/MCP exportan láminas y PDF/PPTX juntos.
 */
export function renderExportPngAndJpeg(
  doc: TemplateDocument,
  qualityPercent: number = exportQualityLimits.default,
): Promise<{ png: Blob; jpeg: Blob }> {
  return withRenderedScene(doc, async (stage) => {
    const canvas = stage.toCanvas({ pixelRatio: 1 });
    const [png, jpeg] = await Promise.all([
      canvasToExportBlob(canvas, "png"),
      canvasToExportBlob(canvas, "jpeg", qualityPercent),
    ]);
    return { png, jpeg };
  });
}

/**
 * Renderiza el documento una sola vez y devuelve la imagen principal en `imageFormat` (`png`, `jpeg` o `webp`),
 * más `png` y/o `jpeg` adicionales cuando se requiere empaquetar PDF/PPTX sin volver a montar Konva.
 */
export function renderExportFormats(
  doc: TemplateDocument,
  imageFormat: ExportFormat = "png",
  includeDeckImages = false,
  qualityPercent: number = exportQualityLimits.default,
): Promise<{ image: Blob; png?: Blob; jpeg?: Blob }> {
  return withRenderedScene(doc, async (stage) => {
    const canvas = stage.toCanvas({ pixelRatio: 1 });
    const image = await canvasToExportBlob(canvas, imageFormat, qualityPercent);
    if (!includeDeckImages) {
      return { image, ...(imageFormat === "png" ? { png: image } : {}) };
    }
    const [png, jpeg] = await Promise.all([
      imageFormat === "png" ? Promise.resolve(image) : canvasToExportBlob(canvas, "png"),
      imageFormat === "jpeg" ? Promise.resolve(image) : canvasToExportBlob(canvas, "jpeg", qualityPercent),
    ]);
    return { image, png, jpeg };
  });
}

/** Renderiza y descarga la imagen del documento en PNG, JPG o WebP directo desde el navegador. */
export async function downloadExportImage(
  doc: TemplateDocument,
  format: ExportFormat,
  qualityPercent: number = exportQualityLimits.default,
) {
  const blob = await renderExportImage(doc, format, qualityPercent);
  download(exportFileName(doc.name, format), blob);
}
