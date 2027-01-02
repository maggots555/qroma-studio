import type { AmbientAudioPreset } from "./ambientAudioSynth";
import { encodeAudioTrack, type EncodedAudioTrack } from "./audioEncoder";
import { prepareAudioTrackPcm, type MotionAudioInput } from "./audioTrack";
import type { PptxTransition } from "./deckSourcePlan";
import { applyExportSpeedMultiplier } from "./documentMotion";
import {
  motionExportFileName,
  motionExportFormatMeta,
  planMotionExportTimeline,
  type MotionExportFormat,
  type MotionTimelineFrame,
} from "./exportMotion";
import { buildGif, type GifFrameInput } from "./gifEncoder";
import type { TemplateDocument } from "./model";
import { collectMotionSfxEvents, type MotionSfxMode } from "./motionSfxSynth";
import { compositeSlideTransition } from "./motionTransitions";
import { recommendedAudioBitrate, type MotionVideoQuality } from "./motionVideoQuality";
import { surface } from "./photoRender";
import { withAnimatedScene } from "./sceneMotion";
import type { SlidePptxTimingOverride } from "./slidePptxTiming";
import { download } from "./storage";
import { encodeVideoToMp4, encodeVideoToWebm, yieldFrame } from "./videoEncoders";
import type { WebmVideoCodec } from "./webmMuxer";

export { hasWebCodecsSupport, probeMp4Support } from "./videoEncoders";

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
  /** Perfil de compresión para MP4/WebM (`"ligera"`, `"estandar"` o `"alta"`). */
  videoQuality?: MotionVideoQuality;
  /** Transición por defecto entre láminas de una serie cuando la lámina no fija una propia. */
  transition?: PptxTransition;
  /** Pausa opcional en segundos por lámina cuando la lámina no fija `autoAdvanceSeconds` propio. */
  autoAdvanceSeconds?: number;
  /** Sobrescrituras por id de documento elegidas en el diálogo del navegador. */
  slideOverrides?: Readonly<Record<string, SlidePptxTimingOverride>>;
  /** Multiplicador temporal opcional de ritmo (`0.5..2`) aplicado a todas las láminas al exportar. */
  speedMultiplier?: number;
  /** Pista de audio opcional (MP3, WAV, M4A, OGG o WebM) solo para MP4 y WebM. */
  audio?: MotionAudioInput;
  /** Permite renderizar una lámina estática aislada (usado por `perSlide` en series mixtas). */
  allowStaticSingle?: boolean;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number, stage: string) => void;
};

/**
 * Dibuja un cuadro rasterizado de Konva dentro del lienzo escalado destino con proporción intacta
 * y fondo blanco detrás para evitar halos negros en H.264/VP8/GIF si el diseño tiene transparencias.
 */
export function drawScaledFrame(
  source: HTMLCanvasElement,
  targetCtx: CanvasRenderingContext2D,
  targetW: number,
  targetH: number,
): void {
  targetCtx.globalAlpha = 1;
  targetCtx.fillStyle = "#ffffff";
  targetCtx.fillRect(0, 0, targetW, targetH);
  targetCtx.drawImage(source, 0, 0, targetW, targetH);
}

/**
 * Captura cuadro a cuadro todas las láminas planificadas montando un único escenario Konva por lámina
 * y conservando solo la instantánea final de la lámina anterior cuando hay transiciones activas.
 */
async function renderPlannedFrames(
  docs: readonly TemplateDocument[],
  frames: readonly MotionTimelineFrame[],
  _totalDurationMs: number,
  targetW: number,
  targetH: number,
  onFrame: (
    frame: MotionTimelineFrame,
    canvas: HTMLCanvasElement,
    ctx: CanvasRenderingContext2D,
  ) => void | Promise<void>,
  options: Pick<MotionExportOptions, "signal" | "onProgress">,
): Promise<void> {
  const scaled = surface(targetW, targetH);
  const ctx = scaled.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw Error("No se pudo crear el lienzo 2D para capturar la animación.");

  const hasTransitions = frames.some((frame) => frame.transition !== undefined);
  const prevEndCanvas = hasTransitions ? surface(targetW, targetH) : null;
  const prevEndCtx = prevEndCanvas?.getContext("2d") ?? null;
  const incomingCanvas = hasTransitions ? surface(targetW, targetH) : null;
  const incomingCtx = incomingCanvas?.getContext("2d") ?? null;
  let hasPrevSnapshot = false;

  // Agrupa los cuadros por lámina para montar Konva una sola vez por lámina (memoria constante en series largas).
  const bySlide = new Map<number, MotionTimelineFrame[]>();
  for (const frame of frames) {
    const list = bySlide.get(frame.slideIndex);
    if (list) list.push(frame);
    else bySlide.set(frame.slideIndex, [frame]);
  }

  for (let slideIndex = 0; slideIndex < docs.length; slideIndex += 1) {
    const batch = bySlide.get(slideIndex);
    if (!batch || !batch.length) continue;
    if (options.signal?.aborted) {
      throw Error("Exportación cancelada.");
    }
    const doc = docs[slideIndex];
    const renderScale = Math.min(targetW / doc.width, targetH / doc.height);
    const stageLabel = docs.length > 1
      ? `Renderizando lámina ${slideIndex + 1} de ${docs.length}`
      : "Renderizando cuadros";

    await withAnimatedScene(
      doc,
      async ({ renderAt }) => {
        let lastFrameWasTransition = false;
        for (const frame of batch) {
          if (options.signal?.aborted) {
            throw Error("Exportación cancelada.");
          }
          // Alcanza exactamente 1.0 en el último cuadro de la serie para coincidir con SeriesPreviewPlayer.
          const seriesProgress = docs.length > 1
            ? (frames.length > 1 ? frame.frameIndex / (frames.length - 1) : 1)
            : undefined;
          const rawCanvas = renderAt(frame.slideTimeMs, frame.slideDurationMs, seriesProgress);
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
      {
        scale: renderScale,
        initialTimeMs: batch[0]?.slideTimeMs,
        initialDurationMs: batch[0]?.slideDurationMs,
        initialSeriesProgress: docs.length > 1 && batch[0]
          ? (frames.length > 1 ? batch[0].frameIndex / (frames.length - 1) : 1)
          : undefined,
      },
    );
  }
}

/**
 * Renderiza y empaqueta uno o varios documentos animados a MP4, WebM o GIF 100 % en el navegador.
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
    allowStaticSingle: options.allowStaticSingle,
  });
  const baseName = options.title ?? effectiveDocs[0].series?.name ?? effectiveDocs[0].name;
  const fileName = motionExportFileName(baseName, options.format);
  const meta = motionExportFormatMeta[options.format];

  if (options.format === "gif") {
    const gifFrames: GifFrameInput[] = [];
    await renderPlannedFrames(
      effectiveDocs,
      plan.frames,
      plan.totalDurationMs,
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

  const exactVideoDurationMs = Math.round((plan.frames.length / plan.fps) * 1000);
  // Prepara y codifica la pista de audio (música, archivo local y/o micro-SFX) con la duración exacta del video.
  let audioTrack: EncodedAudioTrack | undefined;
  const hasEffectiveAudio = Boolean(
    options.audio && (options.audio.preset || options.audio.data || (options.audio.sfx && options.audio.sfx !== "none")),
  );
  if (hasEffectiveAudio && options.audio) {
    const sfxEvents = options.audio.sfx && options.audio.sfx !== "none"
      ? collectMotionSfxEvents(effectiveDocs, plan)
      : [];
    options.onProgress?.(0, plan.frames.length, "Preparando pista de audio");
    const pcm = await prepareAudioTrackPcm(options.audio, exactVideoDurationMs, sfxEvents, options.signal);
    if (options.signal?.aborted) throw Error("Exportación cancelada.");
    options.onProgress?.(0, plan.frames.length, "Codificando audio");
    audioTrack = await encodeAudioTrack(pcm, options.format, options.signal, recommendedAudioBitrate(options.videoQuality));
  }

  const pumpFrames = (onFrame: (frame: MotionTimelineFrame, canvas: HTMLCanvasElement) => Promise<void>) =>
    renderPlannedFrames(
      effectiveDocs,
      plan.frames,
      plan.totalDurationMs,
      plan.width,
      plan.height,
      (frame, canvas) => onFrame(frame, canvas),
      options,
    );

  if (options.format === "mp4") {
    const bytes = await encodeVideoToMp4({
      width: plan.width,
      height: plan.height,
      fps: plan.fps,
      totalFrames: plan.frames.length,
      videoQuality: options.videoQuality,
      audioTrack,
      signal: options.signal,
      onProgress: options.onProgress,
      pumpFrames,
    });
    return {
      blob: new Blob([new Uint8Array(bytes)], { type: meta.mime }),
      format: "mp4",
      fileName,
      width: plan.width,
      height: plan.height,
      fps: plan.fps,
      frameCount: plan.frames.length,
      durationMs: plan.totalDurationMs,
    };
  }

  const { bytes, codec } = await encodeVideoToWebm({
    width: plan.width,
    height: plan.height,
    fps: plan.fps,
    durationMs: exactVideoDurationMs,
    totalFrames: plan.frames.length,
    videoQuality: options.videoQuality,
    audioTrack,
    signal: options.signal,
    onProgress: options.onProgress,
    pumpFrames,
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
    codec,
  };
}

/** Genera y dispara la descarga directa del archivo MP4, WebM o GIF en el navegador. */
export async function downloadMotionExport(
  docs: readonly TemplateDocument[],
  options: MotionExportOptions,
): Promise<MotionExportResult> {
  const result = await renderMotionExport(docs, options);
  download(result.fileName, result.blob);
  return result;
}

/** Convierte un Blob binario de video/GIF a cadena base64 para transportarlo desde Playwright a Node. */
export function motionBlobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? "");
      resolve(dataUrl.slice(dataUrl.indexOf(",") + 1));
    };
    reader.onerror = () => reject(Error("No se pudo convertir la animación exportada a base64."));
    reader.readAsDataURL(blob);
  });
}

/** Referencia serializable de audio servido en memoria o ambiente integrado dentro de Chromium para CLI y MCP. */
export type MotionAudioSource = {
  url?: string;
  preset?: AmbientAudioPreset;
  sfx?: MotionSfxMode;
  volume?: number;
  trimStartSeconds?: number;
  fadeInSeconds?: number;
  fadeOutSeconds?: number;
  loop?: boolean;
};

/** Carga una pista de audio servida por URL interna o prepara un ambiente integrado / micro-SFX como `MotionAudioInput`. */
export async function fetchMotionAudioSource(source?: MotionAudioSource): Promise<MotionAudioInput | undefined> {
  if (!source) return undefined;
  if (source.preset) {
    return {
      preset: source.preset,
      sfx: source.sfx,
      volume: source.volume,
      fadeInSeconds: source.fadeInSeconds,
      fadeOutSeconds: source.fadeOutSeconds,
    };
  }
  if (source.url) {
    const response = await fetch(source.url);
    if (!response.ok) throw Error("No se pudo leer la pista de audio en el renderizador de Qroma.");
    return {
      data: await response.blob(),
      sfx: source.sfx,
      volume: source.volume,
      trimStartSeconds: source.trimStartSeconds,
      fadeInSeconds: source.fadeInSeconds,
      fadeOutSeconds: source.fadeOutSeconds,
      loop: source.loop,
    };
  }
  if (source.sfx && source.sfx !== "none") {
    return { sfx: source.sfx };
  }
  return undefined;
}

/**
 * Renderiza la animación de una o varias láminas dentro de Chromium y devuelve sus bytes en base64
 * junto con duración, cuadros y dimensiones para que CLI y MCP escriban el mismo archivo
 * que descarga la persona en el navegador.
 */
export async function renderSeriesMotionBase64(
  docs: readonly TemplateDocument[],
  options: Pick<MotionExportOptions, "format" | "title" | "fps" | "maxDimension" | "videoQuality" | "transition" | "autoAdvanceSeconds" | "speedMultiplier" | "allowStaticSingle"> & {
    audioSource?: MotionAudioSource;
  },
): Promise<{
  motionFileName: string;
  motionBase64: string;
  motionExtension: MotionExportFormat;
  motionDurationMs: number;
  motionFrameCount: number;
  motionWidth: number;
  motionHeight: number;
}> {
  const { audioSource, ...restOptions } = options;
  const audio = await fetchMotionAudioSource(audioSource);
  const result = await renderMotionExport(docs, { ...restOptions, ...(audio ? { audio } : {}) });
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
  options: Pick<MotionExportOptions, "format" | "fps" | "maxDimension" | "videoQuality"> & { audioSource?: MotionAudioSource },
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
