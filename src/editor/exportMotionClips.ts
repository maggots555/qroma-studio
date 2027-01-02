import { zipSync } from "fflate";
import { renderMotionExport, type MotionExportOptions } from "./exportMotionBrowser";
import {
  planPerSlideMotionSummary,
  seriesBothZipFileName,
  seriesClipsZipFileName,
  slideClipFileName,
} from "./exportMotionClipsPlan";
import { renderSeriesMotionBoth } from "./exportMotionDual";
import type { TemplateDocument } from "./model";
import { download } from "./storage";

export {
  combinedPerSlideWeightPlan,
  motionDeliveryActionLabel,
  planBothMotionSummary,
  planPerSlideMotionSummary,
  resolveSeriesMotionDelivery,
  seriesBothZipFileName,
  seriesClipsZipFileName,
  slideClipFileName,
  type BothMotionSummary,
  type PerSlideMotionSummary,
  type SeriesMotionDeliveryMode,
} from "./exportMotionClipsPlan";

/** Empaqueta un mapa de archivos ya comprimidos dentro de un `.zip` (nivel 0) y dispara su descarga. */
function downloadUncompressedZip(files: Record<string, Uint8Array>, fileName: string): number {
  const zipBytes = zipSync(files, { level: 0 });
  const zipBuffer = new ArrayBuffer(zipBytes.byteLength);
  new Uint8Array(zipBuffer).set(zipBytes);
  download(fileName, new Blob([zipBuffer], { type: "application/zip" }));
  return zipBytes.byteLength;
}

/**
 * Empaquetador ZIP en el navegador para exportar una serie como «un clip por lámina»
 * (`01-<slug>.mp4` .. `09-<slug>.mp4`), descargando un único `.zip` sin compresión extra
 * para evitar que el navegador bloquee descargas múltiples simultáneas.
 */
export async function downloadSeriesMotionClipsZip(
  docs: readonly TemplateDocument[],
  options: MotionExportOptions,
): Promise<{ fileName: string; clipCount: number; totalBytes: number }> {
  const summary = planPerSlideMotionSummary(docs, options);
  const files: Record<string, Uint8Array> = {};
  let completedFrames = 0;

  for (let i = 0; i < docs.length; i += 1) {
    if (options.signal?.aborted) throw Error("Exportación cancelada.");
    const doc = docs[i];
    const clipPlan = summary.clipPlans[i];
    const clipName = slideClipFileName(i, docs.length, doc.name, options.format);
    const rendered = await renderMotionExport([doc], {
      ...options,
      title: clipName.replace(/\.[^.]+$/, ""),
      transition: "none",
      allowStaticSingle: docs.length > 1,
      onProgress: (done, _total, stage) => {
        options.onProgress?.(
          completedFrames + done,
          summary.totalFrames,
          `Clip ${i + 1} de ${docs.length} · ${stage}`,
        );
      },
    });
    completedFrames += clipPlan.frames.length;
    files[clipName] = new Uint8Array(await rendered.blob.arrayBuffer());
  }

  options.onProgress?.(summary.totalFrames, summary.totalFrames, "Empaquetando ZIP de clips");
  const fileName = seriesClipsZipFileName(options.title || docs[0]?.series?.name || "serie", options.format);
  const totalBytes = downloadUncompressedZip(files, fileName);
  return { fileName, clipCount: docs.length, totalBytes };
}

/**
 * Exporta en una sola pasada de Konva el video completo de la serie junto con los clips individuales
 * de cada lámina y los entrega en un único archivo `.zip` sin recompresión (`level: 0`).
 */
export async function downloadSeriesMotionBothZip(
  docs: readonly TemplateDocument[],
  options: MotionExportOptions,
): Promise<{ fileName: string; clipCount: number; totalBytes: number }> {
  const { full, clips } = await renderSeriesMotionBoth(docs, options);
  const files: Record<string, Uint8Array> = {
    [full.fileName]: new Uint8Array(await full.blob.arrayBuffer()),
  };
  for (const clip of clips) {
    files[clip.fileName] = new Uint8Array(await clip.blob.arrayBuffer());
  }
  options.onProgress?.(full.frameCount, full.frameCount, "Empaquetando ZIP con video y clips");
  const fileName = seriesBothZipFileName(options.title || docs[0]?.series?.name || "serie", options.format);
  const totalBytes = downloadUncompressedZip(files, fileName);
  return { fileName, clipCount: clips.length, totalBytes };
}
