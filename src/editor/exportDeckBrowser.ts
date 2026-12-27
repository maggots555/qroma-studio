import { deckExportFileName, type DeckExportFormat } from "./exportDeck";
import { exportQualityLimits } from "./exportFormat";
import { renderExportImage } from "./exportImage";
import { buildSlidesPdf, type PdfSlideInput } from "./exportPdf";
import { buildSlidesPptx, type PptxImageFormat, type PptxSlideInput, type PptxTransition } from "./exportPptx";
import {
  resolveEffectiveSlidePptxTiming,
  type SlidePptxTimingOverride,
} from "./slidePptxTiming";
import type { TemplateDocument } from "./model";
import { extractDocumentPdfLinks } from "./pdfLinks";
import { download } from "./storage";

/**
 * Renderiza secuencialmente una lista de documentos en el navegador y devuelve un `Blob` PDF.
 * Se renderiza una lámina a la vez para evitar acumular lienzos grandes en memoria.
 */
export async function exportDocumentsToPdf(
  docs: readonly TemplateDocument[],
  options: {
    title?: string;
    quality?: number;
    onProgress?: (done: number, total: number) => void;
  } = {},
): Promise<Blob> {
  if (!docs.length) throw Error("Selecciona al menos una lámina para exportar a PDF.");
  const quality = options.quality ?? exportQualityLimits.default;
  const slides: PdfSlideInput[] = [];
  for (let i = 0; i < docs.length; i += 1) {
    const doc = docs[i];
    const blob = await renderExportImage(doc, "jpeg", quality);
    const links = extractDocumentPdfLinks(doc);
    slides.push({
      jpeg: new Uint8Array(await blob.arrayBuffer()),
      width: doc.width,
      height: doc.height,
      name: doc.name,
      ...(links.length ? { links } : {}),
    });
    options.onProgress?.(i + 1, docs.length);
  }
  const bytes = buildSlidesPdf(slides, options.title ?? docs[0].series?.name ?? docs[0].name);
  return new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
}

/**
 * Renderiza secuencialmente los documentos en el navegador y devuelve un `Blob` PowerPoint (`.pptx`).
 * Por defecto usa JPEG ligero; con `format: "png"` incrusta imágenes sin pérdida.
 */
export async function exportDocumentsToPptx(
  docs: readonly TemplateDocument[],
  options: {
    title?: string;
    format?: PptxImageFormat;
    quality?: number;
    transition?: PptxTransition;
    autoAdvanceSeconds?: number;
    slideOverrides?: Readonly<Record<string, SlidePptxTimingOverride>>;
    onProgress?: (done: number, total: number) => void;
  } = {},
): Promise<Blob> {
  if (!docs.length) throw Error("Selecciona al menos una lámina para exportar a PowerPoint.");
  const format = options.format ?? "jpeg";
  const quality = options.quality ?? exportQualityLimits.default;
  const defaultTransition = options.transition ?? "none";
  const defaultAutoAdvance = options.autoAdvanceSeconds;
  const slides: PptxSlideInput[] = [];
  for (let i = 0; i < docs.length; i += 1) {
    const doc = docs[i];
    const blob = await renderExportImage(doc, format, quality);
    const links = extractDocumentPdfLinks(doc);
    // Prioridad: override por lámina en el diálogo > metadato en `doc.series` > valor global del diálogo.
    const { transition: slideTransition, autoAdvanceSeconds: slideAutoAdvance } = resolveEffectiveSlidePptxTiming(
      options.slideOverrides?.[doc.id],
      doc.series,
      { transition: defaultTransition, autoAdvanceSeconds: defaultAutoAdvance },
    );
    slides.push({
      image: new Uint8Array(await blob.arrayBuffer()),
      format,
      width: doc.width,
      height: doc.height,
      name: doc.name,
      ...(doc.notes && { notes: doc.notes }),
      ...(links.length && { links }),
      ...(slideTransition !== "none" && { transition: slideTransition }),
      ...(slideAutoAdvance !== undefined && { autoAdvanceSeconds: slideAutoAdvance }),
    });
    options.onProgress?.(i + 1, docs.length);
  }
  const bytes = buildSlidesPptx(slides, options.title ?? docs[0].series?.name ?? docs[0].name);
  return new Blob(
    [new Uint8Array(bytes)],
    { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
  );
}

/** Renderiza y descarga la presentación elegida en PDF o PowerPoint (.pptx) directo desde el navegador. */
export async function downloadDeckExport(
  docs: readonly TemplateDocument[],
  format: DeckExportFormat,
  options: {
    title?: string;
    quality?: number;
    pptxImageFormat?: PptxImageFormat;
    transition?: PptxTransition;
    autoAdvanceSeconds?: number;
    slideOverrides?: Readonly<Record<string, SlidePptxTimingOverride>>;
    onProgress?: (done: number, total: number) => void;
  } = {},
): Promise<void> {
  const title = options.title ?? docs[0]?.series?.name ?? docs[0]?.name ?? "Presentación";
  const quality = options.quality ?? exportQualityLimits.default;
  const blob = format === "pdf"
    ? await exportDocumentsToPdf(docs, { title, quality, onProgress: options.onProgress })
    : await exportDocumentsToPptx(docs, {
        title,
        format: options.pptxImageFormat ?? "jpeg",
        quality,
        transition: options.transition ?? "none",
        autoAdvanceSeconds: options.autoAdvanceSeconds,
        slideOverrides: options.slideOverrides,
        onProgress: options.onProgress,
      });
  download(deckExportFileName(title, format), blob);
}
