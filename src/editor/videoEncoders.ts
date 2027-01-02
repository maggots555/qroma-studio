import type { EncodedAudioTrack } from "./audioEncoder";
import type { MotionTimelineFrame } from "./exportMotion";
import { recommendedVideoBitrate, type MotionVideoQuality } from "./motionVideoQuality";
import { buildMp4, type Mp4EncodedChunk } from "./mp4Muxer";
import { buildWebm, type WebmEncodedChunk, type WebmVideoCodec } from "./webmMuxer";

/**
 * Adaptadores WebCodecs (`VideoEncoder` / `VideoFrame`) compartidos para MP4 (H.264) y WebM (VP8/VP9).
 *
 * Extraídos de `exportMotionBrowser.ts` para evitar duplicar el bucle de codificación y control
 * de cola entre contenedores y mantener ambos módulos holgados bajo el tope de 500 líneas.
 */

/** Cede brevemente el hilo principal para mantener la barra de progreso y la cancelación responsivas. */
export function yieldFrame(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Comprueba si el navegador actual dispone de la API WebCodecs (`VideoEncoder` y `VideoFrame`). */
export function hasWebCodecsSupport(): boolean {
  return typeof VideoEncoder === "function" && typeof VideoFrame === "function";
}

/**
 * Selecciona una configuración H.264 (AVC) soportada por `VideoEncoder` para empaquetar MP4.
 * Prioriza perfiles Main/Baseline compatibles con WhatsApp, Instagram, iOS, Android y Chromium Linux.
 */
async function resolveMp4CodecConfig(
  width: number,
  height: number,
  fps: number,
  videoQuality: MotionVideoQuality = "estandar",
): Promise<{ codec: string; config: VideoEncoderConfig } | null> {
  if (!hasWebCodecsSupport()) return null;
  // Tasa de bits calibrada según área, FPS y perfil de calidad (`ligera`, `estandar`, `alta`).
  const bitrate = recommendedVideoBitrate(width, height, fps, "mp4", videoQuality);
  const codecCandidates = ["avc1.4D4028", "avc1.42E028", "avc1.640028", "avc1.42001f", "avc1.42E01F"];
  const accelModes: HardwareAcceleration[] = ["prefer-software", "no-preference"];

  for (const hardwareAcceleration of accelModes) {
    for (const codec of codecCandidates) {
      const config: VideoEncoderConfig = {
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
        hardwareAcceleration,
        // `realtime` evita B-frames desordenados en encoders hardware cuando el muxer no emite tabla `ctts`.
        latencyMode: "realtime",
        avc: { format: "avc" },
      };
      try {
        const support = await VideoEncoder.isConfigSupported(config);
        if (support.supported) {
          return { codec, config: support.config ?? config };
        }
      } catch {
        // Prueba el siguiente perfil o modo de aceleración.
      }
    }
  }
  return null;
}

/** Comprueba de forma asíncrona si el navegador soporta codificación H.264 vía WebCodecs para MP4. */
export async function probeMp4Support(): Promise<boolean> {
  return (await resolveMp4CodecConfig(640, 640, 30)) !== null;
}

/**
 * Selecciona el códec WebM soportado por el navegador (`VP8`/`VP9`, priorizando software para
 * evitar fallos de VA-API en Linux y asegurar salida determinista en Playwright).
 */
async function resolveWebmCodecConfig(
  width: number,
  height: number,
  fps: number,
  videoQuality: MotionVideoQuality = "estandar",
): Promise<{ webCodec: string; muxCodec: WebmVideoCodec; config: VideoEncoderConfig } | null> {
  if (!hasWebCodecsSupport()) return null;
  const bitrate = recommendedVideoBitrate(width, height, fps, "webm", videoQuality);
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

/** Callback que recorre cada cuadro rasterizado y lo entrega al codificador activo. */
export type FramePump = (
  onFrame: (frame: MotionTimelineFrame, canvas: HTMLCanvasElement) => Promise<void>,
) => Promise<void>;

/** Ejecuta el ciclo de vida común de `VideoEncoder` (configurar, alimentar con backpressure, vaciar y cerrar). */
async function runVideoEncoder(params: {
  config: VideoEncoderConfig;
  fps: number;
  totalFrames: number;
  stageLabel: string;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number, stage: string) => void;
  pumpFrames: FramePump;
  onChunk: (chunk: EncodedVideoChunk, metadata?: EncodedVideoChunkMetadata) => void;
}): Promise<void> {
  const { config, fps, totalFrames, stageLabel, signal, onProgress, pumpFrames, onChunk } = params;
  let encoderError: unknown = null;
  const encoder = new VideoEncoder({
    output: onChunk,
    error: (err) => {
      encoderError = err;
    },
  });
  try {
    encoder.configure(config);
    // Un cuadro clave cada ~2 segundos facilita la búsqueda y mantiene el tamaño compacto.
    const keyFrameInterval = Math.max(1, fps * 2);
    await pumpFrames(async (frame, canvas) => {
      if (encoderError) throw encoderError;
      // Evita acumular demasiados cuadros sin comprimir en memoria en equipos lentos.
      while (encoder.encodeQueueSize > 8) {
        await yieldFrame();
        if (encoderError) throw encoderError;
        if (signal?.aborted) throw Error("Exportación cancelada.");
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
    });
    if (signal?.aborted) throw Error("Exportación cancelada.");
    onProgress?.(totalFrames, totalFrames, stageLabel);
    await encoder.flush();
    if (signal?.aborted) throw Error("Exportación cancelada.");
    if (encoderError) throw encoderError;
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
}

/** Codifica todos los cuadros a H.264 vía WebCodecs y devuelve los bytes de un `.mp4` fast-start. */
export async function encodeVideoToMp4(params: {
  width: number;
  height: number;
  fps: number;
  totalFrames: number;
  videoQuality?: MotionVideoQuality;
  audioTrack?: EncodedAudioTrack;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number, stage: string) => void;
  pumpFrames: FramePump;
}): Promise<Uint8Array> {
  const resolved = await resolveMp4CodecConfig(params.width, params.height, params.fps, params.videoQuality);
  if (!resolved) {
    throw Error("Este navegador no soporta la codificación MP4 (H.264) por WebCodecs. Usa WebM o GIF como alternativa.");
  }
  const chunks: Mp4EncodedChunk[] = [];
  let avcDecoderConfig: Uint8Array | undefined;
  await runVideoEncoder({
    config: resolved.config,
    fps: params.fps,
    totalFrames: params.totalFrames,
    stageLabel: "Empaquetando MP4",
    signal: params.signal,
    onProgress: params.onProgress,
    pumpFrames: params.pumpFrames,
    onChunk: (chunk, metadata) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      if (!avcDecoderConfig && metadata?.decoderConfig?.description) {
        const desc = metadata.decoderConfig.description;
        avcDecoderConfig = ArrayBuffer.isView(desc)
          ? new Uint8Array(desc.buffer.slice(desc.byteOffset, desc.byteOffset + desc.byteLength))
          : new Uint8Array(desc.slice(0));
      }
      chunks.push({
        data,
        timestampUs: chunk.timestamp,
        durationUs: chunk.duration ?? Math.round(1_000_000 / params.fps),
        isKeyFrame: chunk.type === "key",
      });
    },
  });
  return buildMp4(chunks, { width: params.width, height: params.height, avcDecoderConfig, audioTrack: params.audioTrack });
}

/** Codifica todos los cuadros a VP8/VP9 vía WebCodecs y devuelve los bytes de un `.webm` EBML. */
export async function encodeVideoToWebm(params: {
  width: number;
  height: number;
  fps: number;
  durationMs: number;
  totalFrames: number;
  videoQuality?: MotionVideoQuality;
  audioTrack?: EncodedAudioTrack;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number, stage: string) => void;
  pumpFrames: FramePump;
}): Promise<{ bytes: Uint8Array; codec: WebmVideoCodec }> {
  const resolved = await resolveWebmCodecConfig(params.width, params.height, params.fps, params.videoQuality);
  if (!resolved) {
    throw Error("Este navegador no soporta la exportación de video WebM (WebCodecs). Usa el formato GIF como alternativa.");
  }
  const chunks: WebmEncodedChunk[] = [];
  await runVideoEncoder({
    config: resolved.config,
    fps: params.fps,
    totalFrames: params.totalFrames,
    stageLabel: "Empaquetando WebM",
    signal: params.signal,
    onProgress: params.onProgress,
    pumpFrames: params.pumpFrames,
    onChunk: (chunk) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      chunks.push({
        data,
        timestampUs: chunk.timestamp,
        isKeyFrame: chunk.type === "key",
      });
    },
  });
  const bytes = buildWebm(chunks, {
    width: params.width,
    height: params.height,
    codec: resolved.muxCodec,
    durationMs: params.durationMs,
    audioTrack: params.audioTrack,
  });
  return { bytes, codec: resolved.muxCodec };
}

/**
 * Codificador en streaming (MP4 H.264 o WebM VP8/VP9) alimentado cuadro por cuadro.
 * Permite alimentar dos salidas a la vez (video completo + clip individual de la lámina activa)
 * durante una única pasada de Konva sin re-renderizar los cuadros ni retener frames crudos en RAM.
 */
export type StreamingVideoEncoder = {
  /** Envía un cuadro ya dibujado en un canvas escalado al codificador respetando backpressure. */
  push: (canvas: HTMLCanvasElement, timestampUs: number, durationUs: number, frameIndex: number) => Promise<void>;
  /** Vacía la cola pendiente, cierra el `VideoEncoder` y empaqueta el contenedor MP4 o WebM final. */
  finish: () => Promise<{ bytes: Uint8Array; codec?: WebmVideoCodec }>;
  /** Cierra el codificador de inmediato en caso de cancelación o error para no fugar recursos. */
  abort: () => void;
};

/**
 * Abre un `VideoEncoder` configurado con exactamente los mismos perfiles de calidad y códec que
 * `encodeVideoToMp4` / `encodeVideoToWebm`, listo para recibir cuadros uno por uno con `push()`.
 */
export async function openStreamingVideoEncoder(params: {
  format: "mp4" | "webm";
  width: number;
  height: number;
  fps: number;
  durationMs: number;
  videoQuality?: MotionVideoQuality;
  audioTrack?: EncodedAudioTrack;
  signal?: AbortSignal;
}): Promise<StreamingVideoEncoder> {
  const { format, width, height, fps, durationMs, videoQuality, audioTrack, signal } = params;
  const resolvedMp4 = format === "mp4" ? await resolveMp4CodecConfig(width, height, fps, videoQuality) : null;
  const resolvedWebm = format === "webm" ? await resolveWebmCodecConfig(width, height, fps, videoQuality) : null;
  if (format === "mp4" && !resolvedMp4) {
    throw Error("Este navegador no soporta la codificación MP4 (H.264) por WebCodecs. Usa WebM o GIF como alternativa.");
  }
  if (format === "webm" && !resolvedWebm) {
    throw Error("Este navegador no soporta la exportación de video WebM (WebCodecs). Usa el formato GIF como alternativa.");
  }

  const mp4Chunks: Mp4EncodedChunk[] = [];
  const webmChunks: WebmEncodedChunk[] = [];
  let avcDecoderConfig: Uint8Array | undefined;
  let encoderError: unknown = null;
  const keyFrameInterval = Math.max(1, fps * 2);

  const encoder = new VideoEncoder({
    output: (chunk, metadata) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      const dur = chunk.duration ?? Math.round(1_000_000 / fps);
      if (format === "mp4") {
        if (!avcDecoderConfig && metadata?.decoderConfig?.description) {
          const desc = metadata.decoderConfig.description;
          avcDecoderConfig = ArrayBuffer.isView(desc)
            ? new Uint8Array(desc.buffer.slice(desc.byteOffset, desc.byteOffset + desc.byteLength))
            : new Uint8Array(desc.slice(0));
        }
        mp4Chunks.push({ data, timestampUs: chunk.timestamp, durationUs: dur, isKeyFrame: chunk.type === "key" });
      } else {
        webmChunks.push({ data, timestampUs: chunk.timestamp, isKeyFrame: chunk.type === "key" });
      }
    },
    error: (err) => {
      encoderError = err;
    },
  });
  encoder.configure(format === "mp4" ? resolvedMp4!.config : resolvedWebm!.config);

  const closeSafely = () => {
    if (encoder.state !== "closed") {
      try {
        encoder.close();
      } catch {
        // Ignora cierre duplicado si el encoder ya falló.
      }
    }
  };

  return {
    async push(canvas, timestampUs, durationUs, frameIndex) {
      if (encoderError) throw encoderError;
      if (signal?.aborted) throw Error("Exportación cancelada.");
      while (encoder.encodeQueueSize > 8) {
        await yieldFrame();
        if (encoderError) throw encoderError;
        if (signal?.aborted) throw Error("Exportación cancelada.");
      }
      const videoFrame = new VideoFrame(canvas, { timestamp: timestampUs, duration: durationUs });
      try {
        encoder.encode(videoFrame, { keyFrame: frameIndex % keyFrameInterval === 0 });
      } finally {
        videoFrame.close();
      }
    },
    async finish() {
      try {
        if (signal?.aborted) throw Error("Exportación cancelada.");
        await encoder.flush();
        if (signal?.aborted) throw Error("Exportación cancelada.");
        if (encoderError) throw encoderError;
      } finally {
        closeSafely();
      }
      if (format === "mp4") {
        return {
          bytes: buildMp4(mp4Chunks, { width, height, avcDecoderConfig, audioTrack }),
        };
      }
      return {
        bytes: buildWebm(webmChunks, {
          width,
          height,
          codec: resolvedWebm!.muxCodec,
          durationMs,
          audioTrack,
        }),
        codec: resolvedWebm!.muxCodec,
      };
    },
    abort: closeSafely,
  };
}
