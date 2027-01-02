import { randomBytes } from "node:crypto";
import { rename, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import {
  deckOrderModes,
  resolvePptxAutoAdvanceSeconds,
  resolvePptxTransition,
  validateDeckSourceCount,
} from "../src/editor/deckSourcePlan.ts";
import { resolveSeriesMotionDelivery } from "../src/editor/motionDeliveryMode.ts";
import { resolveMotionVideoQuality } from "../src/editor/motionVideoQuality.ts";
import { inPhase } from "./qroma-diagnostics.mjs";
import {
  buildMotionAudioSource,
  resolveMotionAudioInput,
  splitMotionAudioOptions,
} from "./qroma-local-audio.mjs";
import {
  freshOutputDirectory,
  resolveExistingDirectory,
  withRenderer,
} from "./qroma-render.mjs";
import { listDirectoryQromaPaths, resolveExplicitQromaPaths } from "./qroma-source-files.mjs";

/** Valida un entero opcional dentro de un rango cerrado para opciones de video/GIF. */
function validateOptionalIntRange(value, min, max, label) {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw Error(`${label} debe ser un entero entre ${min} y ${max}.`);
  }
  return value;
}

/** Valida un número decimal opcional dentro de un rango cerrado (p. ej. multiplicador de velocidad). */
function validateOptionalNumberRange(value, min, max, label) {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw Error(`${label} debe ser un número entre ${min} y ${max}.`);
  }
  return value;
}

/**
 * Reúne archivos `.qroma` (desde una carpeta o una lista explícita) y exporta un solo video
 * MP4, WebM o GIF animado con transiciones entre láminas (y pista de audio opcional en MP4/WebM)
 * usando exactamente el mismo motor Konva, WebCodecs y GIF89a del navegador, escribiendo de forma atómica.
 * @param {Record<string, unknown>} [options] Selector de archivos/carpeta, formato, ritmo y opciones de audio.
 */
export async function exportMotionFromQromaFiles(options = {}) {
  const { audioOptions, rest } = splitMotionAudioOptions(options);
  const {
    directory,
    files,
    format,
    title,
    output,
    fps,
    maxDimension,
    videoQuality,
    transition,
    autoAdvanceSeconds,
    speedMultiplier,
    perSlide = false,
    order = "auto",
    selectedSlides,
    totalSlides,
  } = rest;
  const hasDir = directory !== undefined;
  const hasFiles = files !== undefined;
  if (hasDir === hasFiles) {
    throw Error("Indica exactamente uno: directorio o archivos.");
  }
  if (format !== "webm" && format !== "gif" && format !== "mp4") {
    throw Error("Formato de animación inválido. Usa mp4, webm o gif.");
  }
  if (!deckOrderModes.includes(order)) {
    throw Error(`Modo de orden inválido (${String(order)}). Usa auto, serie, archivo o explicito.`);
  }

  const resolvedFps = validateOptionalIntRange(fps, 6, 60, "fps");
  const resolvedMaxDim = validateOptionalIntRange(maxDimension, 240, 1920, "ladoMaximoAnimacion");
  const resolvedVideoQuality = resolveMotionVideoQuality(videoQuality, format);
  const resolvedTransition = resolvePptxTransition(transition);
  const resolvedAutoAdvance = resolvePptxAutoAdvanceSeconds(autoAdvanceSeconds);
  const resolvedSpeedMultiplier = validateOptionalNumberRange(speedMultiplier, 0.5, 2, "velocidad");
  const resolvedDelivery = resolveSeriesMotionDelivery(perSlide);
  // Valida y lee la pista de audio (local o preset offline) antes de abrir Chromium para fallar rápido.
  const resolvedAudio = await resolveMotionAudioInput({
    ...audioOptions,
    format,
  });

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

  // Reutiliza la carpeta de origen o crea una subcarpeta en Descargas cuando se pasan archivos sueltos.
  const ownedDir = output === undefined && !sourceFolder;
  const targetDir = output !== undefined
    ? await inPhase("validar carpeta de salida", () => resolveExistingDirectory(output))
    : sourceFolder
      ? sourceFolder
      : await inPhase("crear carpeta de salida", () => freshOutputDirectory(undefined, "qroma-animacion-"));

  const tempToken = randomBytes(6).toString("hex");
  const tempPaths = [];
  try {
    return await withRenderer(async (page, entry, { archiveUrls, audioUrl }) => {
      const sources = archivePaths.map((filePath, index) => ({
        inputIndex: index,
        url: archiveUrls[index],
        fileName: basename(filePath),
        file: filePath,
      }));
      const fallbackFolder = sourceFolder ? basename(sourceFolder) : undefined;
      const audioSource = buildMotionAudioSource(audioUrl, resolvedAudio);
      const rendered = await inPhase(`renderizar animación ${format.toUpperCase()}`, () =>
        page.evaluate(
          async ({ entry, sources, options }) =>
            (await import(entry)).renderArchiveSeriesMotion(sources, options),
          {
            entry,
            sources,
            options: {
              format,
              title,
              fallbackFolder,
              order,
              preferExplicit: hasFiles,
              fps: resolvedFps,
              maxDimension: resolvedMaxDim,
              videoQuality: resolvedVideoQuality,
              transition: resolvedTransition,
              autoAdvanceSeconds: resolvedAutoAdvance,
              speedMultiplier: resolvedSpeedMultiplier,
              audioSource,
              perSlide: resolvedDelivery,
              selectedSlides,
              totalSlides,
            },
          },
        ),
      );

      if (rendered.perSlide === "ambos" && Array.isArray(rendered.clips)) {
        const outPath = join(targetDir, rendered.motionFileName);
        const fullTmp = join(targetDir, `.qroma-tmp-${tempToken}-${rendered.motionFileName}`);
        const fullBytes = Buffer.from(rendered.motionBase64, "base64");
        const pendingRenames = [{ from: fullTmp, to: outPath }];
        const savedClips = [];
        await inPhase(`guardar video completo y ${rendered.clips.length} clips ${format.toUpperCase()}`, async () => {
          tempPaths.push(fullTmp);
          await writeFile(fullTmp, fullBytes);
          for (const clip of rendered.clips) {
            const clipPath = join(targetDir, clip.fileName);
            const clipTmp = join(targetDir, `.qroma-tmp-${tempToken}-${clip.fileName}`);
            const bytes = Buffer.from(clip.base64, "base64");
            tempPaths.push(clipTmp);
            await writeFile(clipTmp, bytes);
            pendingRenames.push({ from: clipTmp, to: clipPath });
            savedClips.push({
              index: clip.index,
              name: clip.name,
              [format]: clipPath,
              durationMs: clip.durationMs,
              frameCount: clip.frameCount,
              width: clip.width,
              height: clip.height,
              bytes: bytes.length,
            });
          }
          await Promise.all(pendingRenames.map(({ from, to }) => rename(from, to)));
          tempPaths.length = 0;
        });

        return {
          directory: targetDir,
          title: rendered.title,
          count: rendered.slides.length,
          orderBy: rendered.orderBy,
          perSlide: "ambos",
          slides: rendered.slides,
          [format]: outPath,
          clips: savedClips,
          motionDurationMs: rendered.motionDurationMs,
          motionFrameCount: rendered.motionFrameCount,
          motionWidth: rendered.motionWidth,
          motionHeight: rendered.motionHeight,
          motionBytes: fullBytes.length,
          clipsBytes: savedClips.reduce((sum, item) => sum + item.bytes, 0),
        };
      }

      if (rendered.perSlide && Array.isArray(rendered.clips)) {
        const pendingRenames = [];
        const savedClips = [];
        await inPhase(`guardar ${rendered.clips.length} clips ${format.toUpperCase()}`, async () => {
          for (const clip of rendered.clips) {
            const outPath = join(targetDir, clip.fileName);
            const clipTmp = join(targetDir, `.qroma-tmp-${tempToken}-${clip.fileName}`);
            const bytes = Buffer.from(clip.base64, "base64");
            tempPaths.push(clipTmp);
            await writeFile(clipTmp, bytes);
            pendingRenames.push({ from: clipTmp, to: outPath });
            savedClips.push({
              index: clip.index,
              name: clip.name,
              [format]: outPath,
              durationMs: clip.durationMs,
              frameCount: clip.frameCount,
              width: clip.width,
              height: clip.height,
              bytes: bytes.length,
            });
          }
          await Promise.all(pendingRenames.map(({ from, to }) => rename(from, to)));
          tempPaths.length = 0;
        });

        return {
          directory: targetDir,
          title: rendered.title,
          count: rendered.slides.length,
          orderBy: rendered.orderBy,
          perSlide: true,
          slides: rendered.slides,
          clips: savedClips,
          motionDurationMs: savedClips.reduce((sum, item) => sum + item.durationMs, 0),
          motionFrameCount: savedClips.reduce((sum, item) => sum + item.frameCount, 0),
          motionWidth: savedClips[0]?.width ?? 0,
          motionHeight: savedClips[0]?.height ?? 0,
          motionBytes: savedClips.reduce((sum, item) => sum + item.bytes, 0),
        };
      }

      const outPath = join(targetDir, rendered.motionFileName);
      const singleTmp = join(targetDir, `.qroma-tmp-${tempToken}-${rendered.motionFileName}`);
      tempPaths.push(singleTmp);
      const bytes = Buffer.from(rendered.motionBase64, "base64");
      await inPhase(`guardar ${format.toUpperCase()}`, async () => {
        await writeFile(singleTmp, bytes);
        await rename(singleTmp, outPath);
        tempPaths.length = 0;
      });

      return {
        directory: targetDir,
        title: rendered.title,
        count: rendered.slides.length,
        orderBy: rendered.orderBy,
        slides: rendered.slides,
        [format]: outPath,
        motionDurationMs: rendered.motionDurationMs,
        motionFrameCount: rendered.motionFrameCount,
        motionWidth: rendered.motionWidth,
        motionHeight: rendered.motionHeight,
        motionBytes: bytes.length,
      };
    }, { archivePaths, audio: resolvedAudio?.file });
  } catch (error) {
    if (ownedDir) {
      await rm(targetDir, { recursive: true, force: true });
    } else if (tempPaths.length) {
      await Promise.all(tempPaths.map((file) => rm(file, { force: true })));
    }
    throw error;
  }
}
