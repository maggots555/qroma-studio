import { openAgentArchive } from "./agentArchive";
import { seriesDeckBaseName } from "./exportDeck";
import { exportQualityLimits } from "./exportFormat";
import { renderExportImage, renderExportPngAndJpeg } from "./exportImage";
import { buildSlidesPdf } from "./exportPdf";
import { buildSlidesPptx, type PptxImageFormat, type PptxTransition } from "./exportPptx";
import { extractDocumentPdfLinks, type PdfLinkAnnotation } from "./pdfLinks";
import { assets } from "./storage";

/**
 * Empaquetado y renderizado de presentaciones (PDF y PPTX) dentro de Chromium para el CLI y el MCP.
 * Reutiliza exactamente `exportPdf.ts`, `exportPptx.ts` y `pdfLinks.ts` del navegador.
 */

/** Convierte un Blob binario a base64 para transportarlo desde Playwright hacia Node. */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error ?? Error("No se pudo leer el archivo generado."));
    reader.readAsDataURL(blob);
  });
}

/** Decodifica base64 a `Uint8Array` dentro del navegador para empaquetar PDF o PPTX sin re-renderizar. */
function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * Abre un `.qroma`, extrae sus metadatos de serie, notas y enlaces clicables, y renderiza
 * únicamente las imágenes solicitadas (JPEG y/o PNG) en una sola pasada de Konva.
 */
export async function renderArchiveDeckSlide(
  archiveUrl: string,
  options: {
    needJpeg?: boolean;
    needPng?: boolean;
    quality?: number;
  } = {},
) {
  const needJpeg = options.needJpeg ?? true;
  const needPng = options.needPng ?? false;
  const quality = options.quality ?? exportQualityLimits.default;
  const archive = await openAgentArchive(archiveUrl, true);
  try {
    const doc = archive.doc;
    let jpegBlob: Blob | undefined;
    let pngBlob: Blob | undefined;
    if (needJpeg && needPng) {
      const both = await renderExportPngAndJpeg(doc, quality);
      jpegBlob = both.jpeg;
      pngBlob = both.png;
    } else if (needJpeg) {
      jpegBlob = await renderExportImage(doc, "jpeg", quality);
    } else if (needPng) {
      pngBlob = await renderExportImage(doc, "png");
    }
    const [jpegBase64, pngBase64] = await Promise.all([
      jpegBlob ? blobToBase64(jpegBlob) : Promise.resolve(undefined),
      pngBlob ? blobToBase64(pngBlob) : Promise.resolve(undefined),
    ]);
    const links = extractDocumentPdfLinks(doc);
    return {
      name: doc.name,
      width: doc.width,
      height: doc.height,
      createdAt: doc.createdAt,
      series: doc.series,
      ...(doc.notes && { notes: doc.notes }),
      ...(links.length && { links }),
      jpegBase64,
      pngBase64,
    };
  } finally {
    // Libera los blobs temporales del archivo en el IndexedDB aislado de esta página.
    for (const id of archive.embeddedIds) {
      await assets.remove?.(id).catch(() => {});
    }
  }
}

/**
 * Empaqueta PDF (con marcadores `/Outlines` y enlaces clicables `/Annot /Link`) o PowerPoint
 * (`.pptx`) a partir de imágenes ya renderizadas en la misma pasada.
 */
export async function packSeriesDeck(
  slides: readonly {
    jpegBase64?: string;
    pngBase64?: string;
    width: number;
    height: number;
    name?: string;
    notes?: string;
    transition?: PptxTransition;
    autoAdvanceSeconds?: number;
    links?: readonly PdfLinkAnnotation[];
  }[],
  format: "pdf" | "pptx",
  title: string,
  selectedSlides?: readonly number[],
  totalSlides?: number,
  pptxImageFormat: PptxImageFormat = "jpeg",
  transition: PptxTransition = "none",
) {
  const bytes = format === "pdf"
    ? buildSlidesPdf(
        slides.map((s, idx) => {
          if (!s.jpegBase64) throw Error(`Falta imagen JPEG para la lámina ${idx + 1} del PDF.`);
          return {
            jpeg: base64ToBytes(s.jpegBase64),
            width: s.width,
            height: s.height,
            name: s.name,
            ...(s.links?.length ? { links: s.links } : {}),
          };
        }),
        title,
      )
    : buildSlidesPptx(
        slides.map((s, idx) => {
          const raw = pptxImageFormat === "png" ? s.pngBase64 : s.jpegBase64;
          if (!raw) throw Error(`Falta imagen ${pptxImageFormat.toUpperCase()} para la lámina ${idx + 1} del PowerPoint.`);
          return {
            image: base64ToBytes(raw),
            format: pptxImageFormat,
            width: s.width,
            height: s.height,
            name: s.name,
            ...(s.notes ? { notes: s.notes } : {}),
            ...(s.links?.length ? { links: s.links } : {}),
            ...(s.transition !== undefined ? { transition: s.transition } : (transition !== "none" ? { transition } : {})),
            ...(s.autoAdvanceSeconds !== undefined ? { autoAdvanceSeconds: s.autoAdvanceSeconds } : {}),
          };
        }),
        title,
      );
  const baseName = seriesDeckBaseName(title, selectedSlides, totalSlides);
  const mime = format === "pdf"
    ? "application/pdf"
    : "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  const base64 = await blobToBase64(new Blob([new Uint8Array(bytes)], { type: mime }));
  return { fileName: `${baseName}.${format}`, base64 };
}
