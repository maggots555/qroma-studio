import { zipSync } from "fflate";
import { renderMotionExport, type MotionExportOptions } from "./exportMotionBrowser";
import {
  planPerSlideMotionSummary,
  seriesClipsZipFileName,
  slideClipFileName,
} from "./exportMotionClipsPlan";
import type { TemplateDocument } from "./model";
import { download } from "./storage";

export {
  combinedPerSlideWeightPlan,
  planPerSlideMotionSummary,
  seriesClipsZipFileName,
  slideClipFileName,
  type PerSlideMotionSummary,
} from "./exportMotionClipsPlan";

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
  // Nivel 0 (sin recompresión): MP4/WebM/GIF ya están comprimidos y así el empaquetado tarda milisegundos.
  const zipBytes = zipSync(files, { level: 0 });
  const zipBuffer = new ArrayBuffer(zipBytes.byteLength);
  new Uint8Array(zipBuffer).set(zipBytes);
  const zipBlob = new Blob([zipBuffer], { type: "application/zip" });
  const fileName = seriesClipsZipFileName(options.title || docs[0]?.series?.name || "serie", options.format);
  download(fileName, zipBlob);
  return { fileName, clipCount: docs.length, totalBytes: zipBytes.byteLength };
}
