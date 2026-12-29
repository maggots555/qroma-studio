import type { PptxTransition } from "./deckSourcePlan";
import { applyExportSpeedMultiplier } from "./documentMotion";
import {
  motionExportFileName,
  motionExportFormatMeta,
  planMotionExportTimeline,
  recommendedWebmBitrate,
  type MotionExportFormat,
  type MotionTimelineFrame,
} from "./exportMotion";
import { buildGif, type GifFrameInput } from "./gifEncoder";
import type { TemplateDocument } from "./model";
import { compositeSlideTransition } from "./motionTransitions";
import { surface } from "./photoRender";
import { withAnimatedScene } from "./sceneMotion";
import type { SlidePptxTimingOverride } from "./slidePptxTiming";
import { download } from "./storage";
import { buildWebm, type WebmEncodedChunk, type WebmVideoCodec } from "./webmMuxer";

/** Resultado binario y metadatos reales de una exportación animada generada en el navegador. */
export type MotionExportResult = {
  blob: Blob;
  format: MotionExportFormat;
  fileName: string;
  width: number;
  height: number;
  fps: number;
  frameCount: number;
  durationMs: number;
  codec?: WebmVideoCodec;
};

/** Opciones compartidas entre el diálogo del navegador y las herramientas MCP/CLI. */
export type MotionExportOptions = {
  format: MotionExportFormat;
  title?: string;
  fps?: number;
  maxDimension?: number;
  /** Transición por defecto entre láminas de una serie cuando la lámina no fija una propia. */
  transition?: PptxTransition;
  /** Pausa opcional en segundos por lámina cuando la lámina no fija `autoAdvanceSeconds` propio. */
  autoAdvanceSeconds?: number;
  /** Sobrescrituras por id de documento elegidas en el diálogo del navegador. */
  slideOverrides?: Readonly<Record<string, SlidePptxTimingOverride>>;
  /** Multiplicador temporal opcional de ritmo (`0.5..2`) aplicado a todas las láminas al exportar. */
  speedMultiplier?: number;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number, stage: string) => void;
};

/** Cede brevemente el hilo principal para mantener la barra de progreso y la cancelación responsivas. */
function yieldFrame(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Comprueba si el navegador actual dispone de la API WebCodecs (`VideoEncoder` y `VideoFrame`). */
export function hasWebCodecsSupport(): boolean {
  return typeof VideoEncoder === "function" && typeof VideoFrame === "function";
}

/**
 * Selecciona el códec WebM soportado por el navegador (`VP9` preferido, `VP8` como respaldo universal).
 * Devuelve `null` si WebCodecs no está disponible o no soporta ninguno de los dos códecs.
 */
async function resolveWebmCodecConfig(
  width: number,
  height: number,
  fps: number,
): Promise<{ webCodec: string; muxCodec: WebmVideoCodec; config: VideoEncoderConfig } | null> {
  if (!hasWebCodecsSupport()) return null;
  const bitrate = recommendedWebmBitrate(width, height, fps);
  // Prioriza software (libvpx) para evitar fallos de VA-API en Linux y asegurar salida determinista en Playwright.
  const candidates: Array<{
    webCodec: string;
    muxCodec: WebmVideoCodec;
    hardwareAcceleration: HardwareAcceleration;
  }> = [
    { webCodec: "vp8", muxCodec: "V_VP8", hardwareAcceleration: "prefer-software" },
    { webCodec: "vp8", muxCodec: "V_VP8", hardwareAcceleration: "no-preference" },
    { webCodec: "vp09.00.10.08", muxCodec: "V_VP9", hardwareAcceleration: "prefer-software" },
    { webCodec: "vp09.00.10.08", muxCodec: "V_VP9", hardwareAcceleration: "no-preference" },
  ];
  for (const candidate of candidates) {
    const config: VideoEncoderConfig = {
      codec: candidate.webCodec,
      width,
      height,
      bitrate,
      framerate: fps,
      hardwareAcceleration: candidate.hardwareAcceleration,
    };
    try {
      const support = await VideoEncoder.isConfigSupported(config);
      if (support.supported) {
        return { webCodec: candidate.webCodec, muxCodec: candidate.muxCodec, config: support.config ?? config };
      }
    } catch {
      // Prueba la siguiente combinación compatible.
    }
  }
  return null;
}

/**
 * Dibuja un cuadro rasterizado de Konva dentro del lienzo escalado destino con proporción intacta
 * y fondo blanco detrás para evitar halos negros en VP8/GIF si el diseño tiene transparencias.
 */
function drawScaledFrame(
  source: HTMLCanvasElement,
  targetCtx: CanvasRenderingContext2D,
  targetW: number,
  targetH: number,
): void {
  targetCtx.globalAlpha = 1;
  targetCtx.fillStyle = "#ffffff";
  targetCtx.fillRect(0, 0, targetW, targetH);
  const scale = Math.min(targetW / source.width, targetH / source.height);
  const drawW = Math.round(source.width * scale);
  const drawH = Math.round(source.height * scale);
  const x = Math.round((targetW - drawW) / 2);
  const y = Math.round((targetH - drawH) / 2);
  targetCtx.imageSmoothingEnabled = true;
  targetCtx.imageSmoothingQuality = "high";
  targetCtx.drawImage(source, x, y, drawW, drawH);
}

/**
 * Recorre los cuadros planificados de uno o varios documentos montando Konva una sola vez por lámina.
 * Cuando la línea de tiempo incluye transiciones entre láminas (`fade`, `push`, `wipe`), guarda solo
 * una instantánea 2D del último cuadro saliente y la mezcla con la lámina entrante sin montar dos Stage.
 */
async function renderPlannedFrames(
  docs: readonly TemplateDocument[],
  frames: readonly MotionTimelineFrame[],
  targetW: number,
  targetH: number,
  onFrame: (frame: MotionTimelineFrame, canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) => void | Promise<void>,
  options: Pick<MotionExportOptions, "signal" | "onProgress">,
): Promise<void> {
  const scaled = surface(targetW, targetH);
  const ctx = scaled.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw Error("No se pudo inicializar el lienzo 2D para exportar la animación.");

  // Solo reserva lienzos auxiliares cuando la serie realmente usa alguna transición entre láminas.
  const hasTransitions = docs.length > 1 && frames.some((frame) => frame.transition !== undefined);
  const prevEndCanvas = hasTransitions ? surface(targetW, targetH) : null;
  const prevEndCtx = prevEndCanvas ? prevEndCanvas.getContext("2d") : null;
  const incomingCanvas = hasTransitions ? surface(targetW, targetH) : null;
  const incomingCtx = incomingCanvas ? incomingCanvas.getContext("2d") : null;
  let hasPrevSnapshot = false;

  // Agrupa los cuadros por índice de lámina para montar Konva una sola vez por documento.
  let cursor = 0;
  while (cursor < frames.length) {
    const slideIndex = frames[cursor].slideIndex;
    const batch: MotionTimelineFrame[] = [];
    while (cursor < frames.length && frames[cursor].slideIndex === slideIndex) {
      batch.push(frames[cursor]);
      cursor += 1;
    }

    const doc = docs[slideIndex];
    const renderScale = Math.min(1, Math.min(targetW / doc.width, targetH / doc.height));
    const stageLabel = docs.length > 1
      ? `Lámina ${slideIndex + 1} de ${docs.length} · Capturando cuadros`
      : "Capturando cuadros";
    await withAnimatedScene(
      doc,
      async ({ renderAt }) => {
        let lastFrameWasTransition = false;
        for (const frame of batch) {
          if (options.signal?.aborted) {
            throw Error("Exportación cancelada.");
          }
          const rawCanvas = renderAt(frame.slideTimeMs);
          if (frame.transition && hasPrevSnapshot && prevEndCanvas && incomingCanvas && incomingCtx) {
            drawScaledFrame(rawCanvas, incomingCtx, targetW, targetH);
            compositeSlideTransition(ctx, prevEndCanvas, incomingCanvas, frame.transition, targetW, targetH);
            lastFrameWasTransition = true;
          } else {
            drawScaledFrame(rawCanvas, ctx, targetW, targetH);
            lastFrameWasTransition = false;
          }
          await onFrame(frame, scaled, ctx);
          options.onProgress?.(frame.frameIndex + 1, frames.length, stageLabel);
          // Cede cada 3 cuadros para que la interfaz muestre progreso fluido sin frenar la captura.
          if ((frame.frameIndex + 1) % 3 === 0) {
            await yieldFrame();
          }
        }
        // Conserva la instantánea final de esta lámina para mezclar la transición de entrada de la siguiente.
        if (hasTransitions && slideIndex < docs.length - 1 && prevEndCtx) {
          const sourceSnapshot = lastFrameWasTransition && incomingCanvas ? incomingCanvas : scaled;
          prevEndCtx.globalAlpha = 1;
          prevEndCtx.drawImage(sourceSnapshot, 0, 0, targetW, targetH);
          hasPrevSnapshot = true;
        }
      },
      { scale: renderScale, initialTimeMs: batch[0]?.slideTimeMs },
    );
  }
}

/**
 * Renderiza y empaqueta uno o varios documentos animados a WebM o GIF 100 % en el navegador.
 * Reutilizado tanto por el diálogo del editor como por el MCP/CLI dentro de Chromium.
 */
export async function renderMotionExport(
  docs: readonly TemplateDocument[],
  options: MotionExportOptions,
): Promise<MotionExportResult> {
  // Aplica el multiplicador una sola vez para que el planificador y Konva evalúen exactamente el mismo ritmo.
  const effectiveDocs = options.speedMultiplier !== undefined
    ? docs.map((doc) => applyExportSpeedMultiplier(doc, options.speedMultiplier))
    : docs;
  const plan = planMotionExportTimeline(effectiveDocs, {
    format: options.format,
    fps: options.fps,
    maxDimension: options.maxDimension,
    transition: options.transition,
    autoAdvanceSeconds: options.autoAdvanceSeconds,
    slideOverrides: options.slideOverrides,
  });
  const baseName = options.title ?? effectiveDocs[0].series?.name ?? effectiveDocs[0].name;
  const fileName = motionExportFileName(baseName, options.format);
  const meta = motionExportFormatMeta[options.format];

  if (options.format === "gif") {
    const gifFrames: GifFrameInput[] = [];
    await renderPlannedFrames(
      effectiveDocs,
      plan.frames,
      plan.width,
      plan.height,
      (frame, _canvas, ctx) => {
        const imageData = ctx.getImageData(0, 0, plan.width, plan.height);
        gifFrames.push({ rgba: imageData.data, delayMs: frame.delayMs });
      },
      options,
    );
    if (options.signal?.aborted) throw Error("Exportación cancelada.");
    options.onProgress?.(plan.frames.length, plan.frames.length, "Empaquetando GIF");
    await yieldFrame();
    const bytes = buildGif(gifFrames, { width: plan.width, height: plan.height, loopCount: 0 });
    return {
      blob: new Blob([new Uint8Array(bytes)], { type: meta.mime }),
      format: "gif",
      fileName,
      width: plan.width,
      height: plan.height,
      fps: plan.fps,
      frameCount: plan.frames.length,
      durationMs: plan.totalDurationMs,
    };
  }

  // Exportación WebM determinista mediante WebCodecs (`VideoEncoder`) + muxer EBML propio.
  const resolvedCodec = await resolveWebmCodecConfig(plan.width, plan.height, plan.fps);
  if (!resolvedCodec) {
    throw Error("Este navegador no soporta la exportación de video WebM (WebCodecs). Usa el formato GIF como alternativa.");
  }

  const encodedChunks: WebmEncodedChunk[] = [];
  let encoderError: unknown = null;
  const encoder = new VideoEncoder({
    output: (chunk) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      encodedChunks.push({
        data,
        timestampUs: chunk.timestamp,
        isKeyFrame: chunk.type === "key",
      });
    },
    error: (err) => {
      encoderError = err;
    },
  });

  try {
    encoder.configure(resolvedCodec.config);
    // Un cuadro clave cada ~2 segundos facilita la búsqueda y mantiene el tamaño compacto.
    const keyFrameInterval = Math.max(1, plan.fps * 2);
    await renderPlannedFrames(
      effectiveDocs,
      plan.frames,
      plan.width,
      plan.height,
      async (frame, canvas) => {
        if (encoderError) throw encoderError;
        // Evita acumular demasiados cuadros sin comprimir en memoria en equipos lentos.
        while (encoder.encodeQueueSize > 8) {
          await yieldFrame();
          if (encoderError) throw encoderError;
          if (options.signal?.aborted) throw Error("Exportación cancelada.");
        }
        const videoFrame = new VideoFrame(canvas, {
          timestamp: frame.timestampUs,
          duration: frame.durationUs,
        });
        try {
          encoder.encode(videoFrame, { keyFrame: frame.frameIndex % keyFrameInterval === 0 });
        } finally {
          videoFrame.close();
        }
      },
      options,
    );
    if (options.signal?.aborted) throw Error("Exportación cancelada.");
    options.onProgress?.(plan.frames.length, plan.frames.length, "Empaquetando WebM");
    await encoder.flush();
    if (encoderError) throw encoderError;
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }

  const bytes = buildWebm(encodedChunks, {
    width: plan.width,
    height: plan.height,
    codec: resolvedCodec.muxCodec,
    durationMs: plan.totalDurationMs,
  });

  return {
    blob: new Blob([new Uint8Array(bytes)], { type: meta.mime }),
    format: "webm",
    fileName,
    width: plan.width,
    height: plan.height,
    fps: plan.fps,
    frameCount: plan.frames.length,
    durationMs: plan.totalDurationMs,
    codec: resolvedCodec.muxCodec,
  };
}

/** Genera y descarga el archivo animado WebM o GIF de una lámina o serie directo en el navegador. */
export async function downloadMotionExport(
  docOrDocs: TemplateDocument | readonly TemplateDocument[],
  options: MotionExportOptions,
): Promise<MotionExportResult> {
  const docs = Array.isArray(docOrDocs) ? docOrDocs : [docOrDocs];
  const result = await renderMotionExport(docs, options);
  download(result.fileName, result.blob);
  return result;
}

/** Convierte un Blob binario a base64 dentro del navegador para entregarlo al CLI/MCP. */
function motionBlobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(Error("No se pudieron leer los bytes de la animación exportada."));
        return;
      }
      const commaIndex = reader.result.indexOf(",");
      resolve(commaIndex >= 0 ? reader.result.slice(commaIndex + 1) : reader.result);
    };
    reader.onerror = () => reject(Error("No se pudo convertir la animación exportada a base64."));
    reader.readAsDataURL(blob);
  });
}

/**
 * Renderiza la animación de una o varias láminas dentro de Chromium y devuelve sus bytes en base64
 * junto con duración, cuadros y dimensiones para que CLI y MCP escriban el mismo archivo
 * que descarga la persona en el navegador.
 */
export async function renderSeriesMotionBase64(
  docs: readonly TemplateDocument[],
  options: Pick<MotionExportOptions, "format" | "title" | "fps" | "maxDimension" | "transition" | "autoAdvanceSeconds" | "speedMultiplier">,
): Promise<{
  motionFileName: string;
  motionBase64: string;
  motionExtension: MotionExportFormat;
  motionDurationMs: number;
  motionFrameCount: number;
  motionWidth: number;
  motionHeight: number;
}> {
  const result = await renderMotionExport(docs, options);
  const motionBase64 = await motionBlobToBase64(result.blob);
  return {
    motionFileName: result.fileName,
    motionBase64,
    motionExtension: result.format,
    motionDurationMs: result.durationMs,
    motionFrameCount: result.frameCount,
    motionWidth: result.width,
    motionHeight: result.height,
  };
}

/** Atajo para renderizar a base64 una sola lámina animada dentro de Chromium. */
export async function renderMotionBase64(
  doc: TemplateDocument,
  options: Pick<MotionExportOptions, "format" | "fps" | "maxDimension">,
): Promise<{
  motionBase64: string;
  motionExtension: MotionExportFormat;
  motionDurationMs: number;
  motionFrameCount: number;
  motionWidth: number;
  motionHeight: number;
}> {
  const { motionFileName: _fileName, ...rest } = await renderSeriesMotionBase64([doc], options);
  return rest;
}
