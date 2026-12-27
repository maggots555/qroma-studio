import { randomBytes } from "node:crypto";
import { readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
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
import {
  freshOutputDirectory,
  resolveExistingDirectory,
  withRenderer,
  writeSeriesComposition,
} from "./qroma-render.mjs";

/**
 * Comprueba que cada ruta exista, sea un archivo regular y termine en `.qroma`.
 */
async function resolveExplicitQromaPaths(files) {
  if (!Array.isArray(files)) throw Error("La lista de archivos debe ser un arreglo de rutas .qroma.");
  const resolved = [];
  for (const item of files) {
    if (typeof item !== "string" || !item.trim() || extname(item).toLowerCase() !== ".qroma") {
      throw Error(`Ruta inválida: ${String(item)}. Indica archivos con extensión .qroma.`);
    }
    const fullPath = resolve(item);
    const info = await stat(fullPath).catch(() => {
      throw Error(`No se encontró el archivo .qroma: ${item}`);
    });
    if (!info.isFile()) {
      throw Error(`La ruta debe apuntar a un archivo regular .qroma: ${item}`);
    }
    resolved.push(fullPath);
  }
  return resolved;
}

/**
 * Lista los archivos `.qroma` regulares dentro de una carpeta, ignorando subcarpetas y temporales.
 */
async function listDirectoryQromaPaths(directoryPath) {
  const folder = await resolveExistingDirectory(directoryPath);
  const entries = await readdir(folder, { withFileTypes: true });
  const paths = entries
    .filter((entry) =>
      entry.isFile() &&
      !entry.name.startsWith(".qroma-tmp-") &&
      extname(entry.name).toLowerCase() === ".qroma",
    )
    .map((entry) => join(folder, entry.name));
  if (!paths.length) {
    throw Error("La carpeta indicada no contiene archivos .qroma.");
  }
  return { folder, paths };
}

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
  order = "auto",
} = {}) {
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
  const totalSlideCount = input && typeof input === "object" && Array.isArray(input.slides)
    ? input.slides.length
    : undefined;
  const repackFullDirectory = shouldRepackDirectoryDeckOnPartialUpdate({
    update: Boolean(options.update),
    deckFormat: options.deckFormat,
    selectedSlides: options.slides,
    totalSlideCount,
  });

  if (!repackFullDirectory) {
    return writeSeriesComposition(input, options);
  }

  // Valida las opciones de presentación antes de renderizar láminas para fallar rápido si algo viene mal.
  parseDeckExportFormats(options.deckFormat);
  resolveDeckQuality(options.quality);
  resolvePptxImageFormat(options.pptxImageFormat);
  resolvePptxTransition(options.transition);

  // Primero actualiza atómicamente los pares `.png` + `.qroma` solicitados sin emitir un deck parcial.
  const composed = await writeSeriesComposition(input, {
    ...options,
    deckFormat: undefined,
  });

  // Con la carpeta ya actualizada, re-empaqueta el deck completo respetando el orden de la serie.
  const seriesTitle = input && typeof input === "object" && typeof input.name === "string" && input.name.trim()
    ? input.name.trim()
    : undefined;
  const deck = await exportDeckFromQromaFiles({
    directory: composed.directory,
    format: options.deckFormat,
    title: seriesTitle,
    quality: options.quality,
    pptxImageFormat: options.pptxImageFormat,
    transition: options.transition,
    order: "auto",
  });

  return {
    ...composed,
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
