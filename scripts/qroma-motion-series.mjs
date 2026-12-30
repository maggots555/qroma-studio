import { randomBytes } from "node:crypto";
import { rename, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import {
  deckOrderModes,
  resolvePptxAutoAdvanceSeconds,
  resolvePptxTransition,
  validateDeckSourceCount,
} from "../src/editor/deckSourcePlan.ts";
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
    transition,
    autoAdvanceSeconds,
    speedMultiplier,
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
  const resolvedTransition = resolvePptxTransition(transition);
  const resolvedAutoAdvance = resolvePptxAutoAdvanceSeconds(autoAdvanceSeconds);
  const resolvedSpeedMultiplier = validateOptionalNumberRange(speedMultiplier, 0.5, 2, "velocidad");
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
  let tmpPath;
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
              transition: resolvedTransition,
              autoAdvanceSeconds: resolvedAutoAdvance,
              speedMultiplier: resolvedSpeedMultiplier,
              audioSource,
              selectedSlides,
              totalSlides,
            },
          },
        ),
      );

      const outPath = join(targetDir, rendered.motionFileName);
      tmpPath = join(targetDir, `.qroma-tmp-${tempToken}-${rendered.motionFileName}`);
      const bytes = Buffer.from(rendered.motionBase64, "base64");
      await inPhase(`guardar ${format.toUpperCase()}`, async () => {
        await writeFile(tmpPath, bytes);
        await rename(tmpPath, outPath);
        tmpPath = undefined;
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
    } else if (tmpPath) {
      await rm(tmpPath, { force: true });
    }
    throw error;
  }
}
