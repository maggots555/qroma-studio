import { randomBytes } from "node:crypto";
import { rename, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import {
  deckOrderModes,
  orderDeckSourceEntries,
  parseDeckExportFormats,
  resolveDeckOutputTitle,
  resolveDeckQuality,
  resolvePptxImageFormat,
  resolvePptxTransition,
  shouldRepackDirectoryDeckOnPartialUpdate,
  validateDeckSourceCount,
} from "../src/editor/deckSourcePlan.ts";
import { inPhase } from "./qroma-diagnostics.mjs";
import { resolveMotionAudioInput } from "./qroma-local-audio.mjs";
import { exportMotionFromQromaFiles } from "./qroma-motion-series.mjs";
import {
  freshOutputDirectory,
  resolveExistingDirectory,
  withRenderer,
  writeSeriesComposition,
} from "./qroma-render.mjs";
import { listDirectoryQromaPaths, resolveExplicitQromaPaths } from "./qroma-source-files.mjs";

/**
 * Reúne cualquier cantidad de archivos `.qroma` (de una carpeta o una lista explícita)
 * y genera una sola presentación en PDF y/o PowerPoint (`.pptx`) usando el mismo motor
 * del navegador, renderizando una lámina a la vez y escribiendo de forma atómica.
 */
export async function exportDeckFromQromaFiles({
  directory,
  files,
  format,
  title,
  output,
  quality,
  pptxImageFormat,
  transition,
  autoAdvanceSeconds,
  speedMultiplier,
  fps,
  maxDimension,
  audioPath,
  audioPreset,
  audioVolume,
  audioStart,
  audioFadeIn,
  audioFadeOut,
  audioLoop,
  order = "auto",
} = {}) {
  if (format === "webm" || format === "gif" || format === "mp4") {
    if (quality !== undefined || pptxImageFormat !== undefined) {
      throw Error("Usa calidad e imagenPptx solo con formatos pdf, pptx o ambos.");
    }
    return exportMotionFromQromaFiles({
      directory,
      files,
      format,
      title,
      output,
      fps,
      maxDimension,
      transition,
      autoAdvanceSeconds,
      speedMultiplier,
      audioPath,
      audioVolume,
      audioStart,
      audioFadeIn,
  audioFadeOut,
  audioLoop,
      order,
    });
  }
  if (fps !== undefined || maxDimension !== undefined || autoAdvanceSeconds !== undefined || speedMultiplier !== undefined) {
    throw Error("Usa fps, ladoMaximoAnimacion, avanceAutomatico y velocidad solo con formato mp4, webm o gif.");
  }
  if (audioPath !== undefined || audioPreset !== undefined || audioVolume !== undefined || audioStart !== undefined || audioFadeIn !== undefined || audioFadeOut !== undefined || audioLoop !== undefined) {
    throw Error("Usa audio, volumenAudio, inicioAudio y desvanecidoAudio solo con formato mp4 o webm.");
  }
  const hasDir = directory !== undefined;
  const hasFiles = files !== undefined;
  if (hasDir === hasFiles) {
    throw Error("Indica exactamente uno: directorio o archivos.");
  }
  if (!deckOrderModes.includes(order)) {
    throw Error(`Modo de orden inválido (${String(order)}). Usa auto, serie, archivo o explicito.`);
  }

  const formats = parseDeckExportFormats(format);
  const resolvedQuality = resolveDeckQuality(quality);
  const resolvedPptxFormat = resolvePptxImageFormat(pptxImageFormat);
  const resolvedTransition = resolvePptxTransition(transition);

  let sourceFolder;
  let archivePaths;
  if (hasDir) {
    const listed = await inPhase("listar archivos .qroma", () => listDirectoryQromaPaths(directory));
    sourceFolder = listed.folder;
    archivePaths = listed.paths;
  } else {
    archivePaths = await inPhase("validar rutas .qroma", () => resolveExplicitQromaPaths(files));
  }
  validateDeckSourceCount(archivePaths.length);

  // Determina dónde guardar los archivos finales: reutiliza la carpeta de origen o crea una subcarpeta en Descargas.
  const targetDir = output !== undefined
    ? await inPhase("validar carpeta de salida", () => resolveExistingDirectory(output))
    : sourceFolder
      ? sourceFolder
      : await inPhase("crear carpeta de salida", () => freshOutputDirectory(undefined, "qroma-presentacion-"));

  const needJpeg = formats.includes("pdf") || (formats.includes("pptx") && resolvedPptxFormat === "jpeg");
  const needPng = formats.includes("pptx") && resolvedPptxFormat === "png";
  const tempToken = randomBytes(6).toString("hex");
  const tempFiles = [];
  const pendingRenames = [];

  try {
    return await withRenderer(async (page, entry, { archiveUrls }) => {
      const renderedSlides = [];
      for (let i = 0; i < archivePaths.length; i += 1) {
        const archiveUrl = archiveUrls[i];
        const filePath = archivePaths[i];
        const fileName = basename(filePath);
        let slide;
        try {
          slide = await inPhase(`renderizar lámina ${i + 1} de ${archivePaths.length}`, () =>
            page.evaluate(
              async ({ entry, archiveUrl, needJpeg, needPng, resolvedQuality }) =>
                (await import(entry)).renderArchiveDeckSlide(archiveUrl, {
                  needJpeg,
                  needPng,
                  quality: resolvedQuality,
                }),
              { entry, archiveUrl, needJpeg, needPng, resolvedQuality },
            ),
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          throw Error(`Error al procesar «${fileName}»: ${message}`);
        }
        renderedSlides.push({
          inputIndex: i,
          file: filePath,
          fileName,
          ...slide,
        });
      }

      const { ordered, orderBy } = orderDeckSourceEntries(renderedSlides, order, hasFiles);
      const fallbackFolder = sourceFolder ? basename(sourceFolder) : undefined;
      const finalTitle = resolveDeckOutputTitle(title, ordered, fallbackFolder);
      const deckPaths = {};
      const deckSizes = {};

      for (const fmt of formats) {
        const deck = await inPhase(`empaquetar ${fmt.toUpperCase()}`, () =>
          page.evaluate(
            async ({ entry, ordered, fmt, finalTitle, resolvedPptxFormat, resolvedTransition }) =>
              (await import(entry)).packSeriesDeck(
                ordered.map((item) => ({
                  jpegBase64: item.jpegBase64,
                  pngBase64: item.pngBase64,
                  width: item.width,
                  height: item.height,
                  name: item.name,
                  ...(item.notes ? { notes: item.notes } : {}),
                  ...(item.links?.length ? { links: item.links } : {}),
                  ...(item.series?.transition ? { transition: item.series.transition } : {}),
                  ...(item.series?.autoAdvanceSeconds ? { autoAdvanceSeconds: item.series.autoAdvanceSeconds } : {}),
                })),
                fmt,
                finalTitle,
                undefined,
                undefined,
                resolvedPptxFormat,
                resolvedTransition,
              ),
            { entry, ordered, fmt, finalTitle, resolvedPptxFormat, resolvedTransition },
          ),
        );
        const outPath = join(targetDir, deck.fileName);
        const tmpPath = join(targetDir, `.qroma-tmp-${tempToken}-${deck.fileName}`);
        const deckBytes = Buffer.from(deck.base64, "base64");
        tempFiles.push(tmpPath);
        await writeFile(tmpPath, deckBytes);
        pendingRenames.push({ from: tmpPath, to: outPath });
        deckPaths[fmt] = outPath;
        deckSizes[fmt] = deckBytes.length;
      }

      // Mueve todos los archivos generados solo cuando el paquete completo quedó escrito sin errores.
      await inPhase("confirmar archivos de presentación", () =>
        Promise.all(pendingRenames.map(({ from, to }) => rename(from, to))),
      );

      const totalLinks = ordered.reduce((sum, item) => sum + (item.links?.length ?? 0), 0);
      const pptxNotesCount = ordered.filter((item) => typeof item.notes === "string" && item.notes.trim().length > 0).length;
      const pdfLinks = formats.includes("pdf") ? totalLinks : 0;
      const pptxLinks = formats.includes("pptx") ? totalLinks : 0;
      return {
        directory: targetDir,
        title: finalTitle,
        count: ordered.length,
        orderBy,
        slides: ordered.map((item, idx) => ({
          index: idx + 1,
          name: item.name,
          width: item.width,
          height: item.height,
          file: item.file,
          ...(item.series ? { series: item.series } : {}),
        })),
        ...(deckPaths.pdf ? { pdf: deckPaths.pdf, pdfLinks, pdfBytes: deckSizes.pdf } : {}),
        ...(deckPaths.pptx ? { pptx: deckPaths.pptx, pptxLinks, pptxBytes: deckSizes.pptx, pptxNotesCount } : {}),
      };
    }, { archivePaths });
  } catch (error) {
    // Limpia cualquier archivo temporal si falló la lectura, renderizado o escritura.
    await Promise.all(tempFiles.map((file) => rm(file, { force: true })));
    throw error;
  }
}

/**
 * Compone una serie en PNG y `.qroma` y, cuando se combina `update: true` con un subconjunto
 * parcial de `slides` y `deckFormat`, re-empaqueta automáticamente el PDF y/o PowerPoint (`.pptx`)
 * completo leyendo todos los `.qroma` actualizados de la carpeta destino mediante el mismo motor
 * de `exportDeckFromQromaFiles`.
 */
export async function composeSeriesWithDeck(input, options = {}) {
  const {
    motionFormat,
    motionFps,
    motionMaxDimension,
    audioPath,
    audioPreset,
    audioVolume,
    audioStart,
    audioFadeIn,
    audioFadeOut,
    audioLoop,
    ...seriesOptions
  } = options;
  if (motionFormat !== undefined && motionFormat !== "mp4" && motionFormat !== "webm" && motionFormat !== "gif") {
    throw Error("Formato de animación inválido. Usa mp4, webm o gif.");
  }
  const hasAudioOptions = audioPath !== undefined || audioPreset !== undefined || audioVolume !== undefined || audioStart !== undefined || audioFadeIn !== undefined || audioFadeOut !== undefined || audioLoop !== undefined;
  if (hasAudioOptions) {
    // Valida formato, rangos y legibilidad del archivo local antes de renderizar todas las láminas de la serie.
    await resolveMotionAudioInput({
      audioPath,
      audioPreset,
      audioVolume,
      audioStart,
      audioFadeIn,
      audioFadeOut,
      audioLoop,
      format: motionFormat,
    });
  }
  const totalSlideCount = input && typeof input === "object" && Array.isArray(input.slides)
    ? input.slides.length
    : undefined;
  const repackFullDirectory = shouldRepackDirectoryDeckOnPartialUpdate({
    update: Boolean(seriesOptions.update),
    deckFormat: seriesOptions.deckFormat,
    selectedSlides: seriesOptions.slides,
    totalSlideCount,
  });
  const repackFullMotion = Boolean(
    motionFormat &&
    seriesOptions.update &&
    Array.isArray(seriesOptions.slides) &&
    seriesOptions.slides.length > 0 &&
    (totalSlideCount === undefined || seriesOptions.slides.length < totalSlideCount),
  );
  const seriesTitle = input && typeof input === "object" && typeof input.name === "string" && input.name.trim()
    ? input.name.trim()
    : undefined;

  // Valida temprano opciones de presentación/transición/animación antes de renderizar láminas.
  if (repackFullDirectory) {
    parseDeckExportFormats(seriesOptions.deckFormat);
    resolveDeckQuality(seriesOptions.quality);
    resolvePptxImageFormat(seriesOptions.pptxImageFormat);
  }
  if (repackFullDirectory || motionFormat) {
    resolvePptxTransition(seriesOptions.transition);
  }
  if (motionFps !== undefined && (!Number.isInteger(motionFps) || motionFps < 6 || motionFps > 60)) {
    throw Error("fps debe ser un entero entre 6 y 60.");
  }
  if (motionMaxDimension !== undefined && (!Number.isInteger(motionMaxDimension) || motionMaxDimension < 240 || motionMaxDimension > 1920)) {
    throw Error("ladoMaximoAnimacion debe ser un entero entre 240 y 1920.");
  }

  let composed;
  if (!repackFullDirectory) {
    composed = await writeSeriesComposition(input, seriesOptions);
  } else {
    // Primero actualiza atómicamente los pares `.png` + `.qroma` solicitados sin emitir un deck parcial.
    const partial = await writeSeriesComposition(input, {
      ...seriesOptions,
      deckFormat: undefined,
    });
    // Con la carpeta ya actualizada, re-empaqueta el deck completo respetando el orden de la serie.
    const deck = await exportDeckFromQromaFiles({
      directory: partial.directory,
      format: seriesOptions.deckFormat,
      title: seriesTitle,
      quality: seriesOptions.quality,
      pptxImageFormat: seriesOptions.pptxImageFormat,
      transition: seriesOptions.transition,
      order: "auto",
    });
    composed = {
      ...partial,
      ...(deck.pdf ? { pdf: deck.pdf, pdfLinks: deck.pdfLinks, pdfBytes: deck.pdfBytes } : {}),
      ...(deck.pptx
        ? {
            pptx: deck.pptx,
            pptxLinks: deck.pptxLinks,
            pptxBytes: deck.pptxBytes,
            pptxNotesCount: deck.pptxNotesCount,
          }
        : {}),
      deckSlideCount: deck.count,
      deckOrderBy: deck.orderBy,
    };
  }

  if (!motionFormat) return composed;

  // Empaqueta el video MP4/WebM/GIF de la serie reutilizando exactamente los archivos `.qroma` ya generados.
  const motionOut = await exportMotionFromQromaFiles(
    repackFullMotion
      ? {
          directory: composed.directory,
          format: motionFormat,
          title: seriesTitle,
          output: composed.directory,
          fps: motionFps,
          maxDimension: motionMaxDimension,
          transition: seriesOptions.transition,
          audioPath,
          audioPreset,
          audioVolume,
          audioStart,
          audioFadeIn,
  audioFadeOut,
  audioLoop,
          order: "auto",
        }
      : {
          files: composed.slides.map((slide) => slide.qroma),
          format: motionFormat,
          title: seriesTitle,
          output: composed.directory,
          fps: motionFps,
          maxDimension: motionMaxDimension,
          transition: seriesOptions.transition,
          audioPath,
          audioPreset,
          audioVolume,
          audioStart,
          audioFadeIn,
  audioFadeOut,
  audioLoop,
          order: "explicito",
          selectedSlides: seriesOptions.slides,
          totalSlides: totalSlideCount,
        },
  );

  return {
    ...composed,
    [motionFormat]: motionOut[motionFormat],
    motionDurationMs: motionOut.motionDurationMs,
    motionFrameCount: motionOut.motionFrameCount,
    motionWidth: motionOut.motionWidth,
    motionHeight: motionOut.motionHeight,
    motionBytes: motionOut.motionBytes,
    ...(repackFullMotion ? { motionSlideCount: motionOut.count } : {}),
  };
}
