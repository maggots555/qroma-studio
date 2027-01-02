import { encodePcmToAacWasm, hasWasmAudioSupport } from "./aacWasmEncoder";
import {
  motionAudioChannels,
  motionAudioSampleRate,
  type PreparedAudioPcm,
} from "./audioTrack";

/**
 * Adaptador unificado para codificar pistas de audio en MP4 y WebM en el navegador.
 *
 * Estrategia multi-plataforma (compatible con WhatsApp, Instagram, iOS, Android y escritorio):
 * - En **MP4**: prioriza `mp4a.40.2` (AAC-LC) nativo vía WebCodecs `AudioEncoder` (Chrome/Edge
 *   en Windows y macOS, Safari) y, cuando el navegador no trae AAC-LC nativo (Chromium en Linux,
 *   Firefox), usa automáticamente el codificador libre AAC-LC en WebAssembly (`aacWasmEncoder.ts`,
 *   FFmpeg MIT/LGPL cargado bajo demanda) para entregar siempre MP4 con audio AAC-LC universal.
 * - En **WebM**: utiliza siempre `opus` (`A_OPUS`) vía WebCodecs, el códec estándar nativo de WebM.
 */

/** Códec de audio seleccionado para empaquetar dentro del contenedor de video. */
export type MotionAudioCodec = "aac" | "opus";

/** Motor empleado para codificar la pista de audio (`webcodecs` nativo o `wasm` bajo demanda). */
export type MotionAudioEngine = "webcodecs" | "wasm";

/** Capacidad de codificación de audio detectada en el navegador actual para un contenedor dado. */
export type MotionAudioSupport = {
  codec: MotionAudioCodec;
  engine: MotionAudioEngine;
};

/** Paquete de audio comprimido entregado por `AudioEncoder`. */
export type EncodedAudioChunkItem = {
  data: Uint8Array;
  timestampUs: number;
  durationUs: number;
};

/** Pista de audio codificada lista para escribirse en `mp4Muxer` o `webmMuxer`. */
export type EncodedAudioTrack = {
  codec: MotionAudioCodec;
  sampleRate: number;
  channels: number;
  /** Retraso inicial en muestras a 48 kHz usado por Opus (`preSkip` en `dOps`/`OpusHead`). */
  preSkip: number;
  /** Tasa de bits objetivo en bps (ej. 96_000, 128_000 o 160_000) para metadatos `esds` en MP4. */
  bitrate?: number;
  /** Configuración cruda del decodificador (`AudioSpecificConfig` en AAC u `OpusHead` en Opus). */
  decoderConfig?: Uint8Array;
  chunks: EncodedAudioChunkItem[];
};

const AUDIO_BITRATE = 128_000;
const DEFAULT_OPUS_PRE_SKIP = 312;

/** Cede el hilo principal brevemente para mantener viva la interfaz y el botón de cancelación. */
function yieldAudioLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Comprueba si el navegador actual expone la API WebCodecs de audio (`AudioEncoder` y `AudioData`). */
export function hasWebCodecsAudioSupport(): boolean {
  return typeof AudioEncoder === "function" && typeof AudioData === "function";
}

/** Extrae el `preSkip` (muestras a 48 kHz) de una cabecera estándar `OpusHead` de 19 bytes si existe. */
function parseOpusPreSkip(description?: Uint8Array): number {
  if (!description || description.length < 12) return DEFAULT_OPUS_PRE_SKIP;
  const isOpusHead =
    description[0] === 0x4f && description[1] === 0x70 && description[2] === 0x75 && description[3] === 0x73 &&
    description[4] === 0x48 && description[5] === 0x65 && description[6] === 0x61 && description[7] === 0x64;
  if (!isOpusHead) return DEFAULT_OPUS_PRE_SKIP;
  return description[10]! | (description[11]! << 8);
}

/** Comprueba si WebCodecs `AudioEncoder` soporta un códec específico a 48 kHz estéreo. */
async function probeWebCodecsCandidate(
  codec: MotionAudioCodec,
  webCodec: string,
  frameSize: number,
  bitrate = AUDIO_BITRATE,
): Promise<{ codec: MotionAudioCodec; frameSize: number; config: AudioEncoderConfig } | null> {
  if (!hasWebCodecsAudioSupport()) return null;
  const config: AudioEncoderConfig = {
    codec: webCodec,
    sampleRate: motionAudioSampleRate,
    numberOfChannels: motionAudioChannels,
    bitrate,
  };
  try {
    const support = await AudioEncoder.isConfigSupported(config);
    if (support.supported) {
      return { codec, frameSize, config: support.config ?? config };
    }
  } catch {
    // Códec no soportado por el navegador actual.
  }
  return null;
}

/**
 * Comprueba de forma asíncrona el códec y motor que usará el navegador actual para `format`.
 * En MP4 garantiza AAC-LC universal (nativo WebCodecs primero, WASM libre como respaldo).
 */
export async function probeAudioEncodingInfo(format: "mp4" | "webm"): Promise<MotionAudioSupport | null> {
  if (format === "mp4") {
    if (await probeWebCodecsCandidate("aac", "mp4a.40.2", 1024)) {
      return { codec: "aac", engine: "webcodecs" };
    }
    if (hasWasmAudioSupport()) {
      return { codec: "aac", engine: "wasm" };
    }
    if (await probeWebCodecsCandidate("opus", "opus", 960)) {
      return { codec: "opus", engine: "webcodecs" };
    }
    return null;
  }
  if (await probeWebCodecsCandidate("opus", "opus", 960)) {
    return { codec: "opus", engine: "webcodecs" };
  }
  return null;
}

/** Comprueba de forma asíncrona qué códec de audio (`"aac"`, `"opus"` o `null`) soporta este navegador. */
export async function probeAudioEncodingSupport(format: "mp4" | "webm"): Promise<MotionAudioCodec | null> {
  const info = await probeAudioEncodingInfo(format);
  return info ? info.codec : null;
}

/**
 * Codifica un PCM estéreo a 48 kHz en paquetes comprimidos AAC-LC (para MP4) u Opus (para WebM).
 * En MP4 prioriza WebCodecs `mp4a.40.2` nativo y cae automáticamente a `aacWasmEncoder.ts` para
 * garantizar compatibilidad universal con WhatsApp, iOS, Android y redes sociales.
 */
export async function encodeAudioTrack(
  pcm: PreparedAudioPcm,
  format: "mp4" | "webm",
  signal?: AbortSignal,
  bitrate = AUDIO_BITRATE,
): Promise<EncodedAudioTrack> {
  let resolved: { codec: MotionAudioCodec; frameSize: number; config: AudioEncoderConfig } | null = null;
  const safeBitrate = Number.isFinite(bitrate) && bitrate > 0 ? Math.round(bitrate) : AUDIO_BITRATE;

  if (format === "mp4") {
    resolved = await probeWebCodecsCandidate("aac", "mp4a.40.2", 1024, safeBitrate);
    if (!resolved && hasWasmAudioSupport()) {
      return encodePcmToAacWasm(pcm, Math.round(safeBitrate / 1000), signal);
    }
    if (!resolved) {
      resolved = await probeWebCodecsCandidate("opus", "opus", 960, safeBitrate);
    }
  } else {
    resolved = await probeWebCodecsCandidate("opus", "opus", 960, safeBitrate);
  }

  if (!resolved) {
    throw Error("Este navegador no soporta codificación de audio compatible para este formato.");
  }

  const chunks: EncodedAudioChunkItem[] = [];
  let decoderConfig: Uint8Array | undefined;
  let encoderError: unknown = null;

  const encoder = new AudioEncoder({
    output: (chunk, metadata) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      if (!decoderConfig && metadata?.decoderConfig?.description) {
        const desc = metadata.decoderConfig.description;
        decoderConfig = ArrayBuffer.isView(desc)
          ? new Uint8Array(desc.buffer.slice(desc.byteOffset, desc.byteOffset + desc.byteLength))
          : new Uint8Array(desc.slice(0));
      }
      chunks.push({
        data,
        timestampUs: chunk.timestamp,
        durationUs: chunk.duration ?? Math.round((resolved.frameSize / pcm.sampleRate) * 1_000_000),
      });
    },
    error: (err) => {
      encoderError = err;
    },
  });

  try {
    encoder.configure(resolved.config);
    const frameSize = resolved.frameSize;
    const channels = pcm.numberOfChannels;
    const planarBlock = new Float32Array(frameSize * channels);
    let blockIndex = 0;

    for (let offset = 0; offset < pcm.totalFrames; offset += frameSize) {
      if (signal?.aborted) throw Error("Exportación cancelada.");
      if (encoderError) throw encoderError;

      // Control de backpressure: evita saturar la cola interna de WebCodecs en videos de 3–5 min.
      while (encoder.encodeQueueSize > 8) {
        await yieldAudioLoop();
        if (signal?.aborted) throw Error("Exportación cancelada.");
        if (encoderError) throw encoderError;
      }

      const count = Math.min(frameSize, pcm.totalFrames - offset);
      // Evita emitir un bloque extra casi vacío al final que alargue la pista de audio más allá del último cuadro de video.
      if (offset > 0 && count < Math.floor(frameSize / 2)) break;
      planarBlock.fill(0);
      for (let ch = 0; ch < channels; ch += 1) {
        const src = pcm.channels[ch] ?? pcm.channels[0]!;
        planarBlock.set(src.subarray(offset, offset + count), ch * frameSize);
      }

      const timestampUs = Math.round((offset / pcm.sampleRate) * 1_000_000);
      const audioData = new AudioData({
        format: "f32-planar",
        sampleRate: pcm.sampleRate,
        numberOfFrames: frameSize,
        numberOfChannels: channels,
        timestamp: timestampUs,
        data: planarBlock,
      });
      try {
        encoder.encode(audioData);
      } finally {
        audioData.close();
      }
      blockIndex += 1;
      // Cede periódicamente al event loop para que el botón «Cancelar exportación» responda sin demora.
      if (blockIndex % 64 === 0) {
        await yieldAudioLoop();
      }
    }

    if (signal?.aborted) throw Error("Exportación cancelada.");
    await encoder.flush();
    if (signal?.aborted) throw Error("Exportación cancelada.");
    if (encoderError) throw encoderError;
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }

  if (!chunks.length) {
    throw Error("El codificador de audio no produjo paquetes válidos.");
  }

  return {
    codec: resolved.codec,
    sampleRate: pcm.sampleRate,
    channels: pcm.numberOfChannels,
    preSkip: resolved.codec === "opus" ? parseOpusPreSkip(decoderConfig) : 0,
    bitrate,
    decoderConfig,
    chunks,
  };
}
