import {
  motionAudioChannels,
  motionAudioSampleRate,
  type PreparedAudioPcm,
} from "./audioTrack";

/**
 * Adaptador WebCodecs (`AudioEncoder` / `AudioData`) para codificar pistas de audio en MP4 y WebM.
 *
 * Estrategia multi-plataforma:
 * - En **MP4**: prioriza `mp4a.40.2` (AAC-LC) cuando el navegador lo ofrece (Chrome/Edge en macOS y Windows)
 *   y cae automáticamente a `opus` (estándar ISO BMFF `Opus` + `dOps`) en navegadores sin AAC propietario
 *   (como Chromium Linux / Playwright).
 * - En **WebM**: utiliza siempre `opus` (`A_OPUS`), el códec estándar nativo de WebM.
 */

/** Códec de audio seleccionado para empaquetar dentro del contenedor de video. */
export type MotionAudioCodec = "aac" | "opus";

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
  /** Configuración cruda del decodificador (`AudioSpecificConfig` en AAC u `OpusHead` en Opus). */
  decoderConfig?: Uint8Array;
  chunks: EncodedAudioChunkItem[];
};

const AUDIO_BITRATE = 128_000;
const DEFAULT_OPUS_PRE_SKIP = 312;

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

/** Resuelve la mejor configuración de `AudioEncoder` soportada para el contenedor indicado. */
async function resolveAudioCodecConfig(
  format: "mp4" | "webm",
): Promise<{ codec: MotionAudioCodec; frameSize: number; config: AudioEncoderConfig } | null> {
  if (!hasWebCodecsAudioSupport()) return null;
  const candidates: Array<{ codec: MotionAudioCodec; webCodec: string; frameSize: number }> = format === "mp4"
    ? [
        { codec: "aac", webCodec: "mp4a.40.2", frameSize: 1024 },
        { codec: "opus", webCodec: "opus", frameSize: 960 },
      ]
    : [{ codec: "opus", webCodec: "opus", frameSize: 960 }];

  for (const candidate of candidates) {
    const config: AudioEncoderConfig = {
      codec: candidate.webCodec,
      sampleRate: motionAudioSampleRate,
      numberOfChannels: motionAudioChannels,
      bitrate: AUDIO_BITRATE,
    };
    try {
      const support = await AudioEncoder.isConfigSupported(config);
      if (support.supported) {
        return { codec: candidate.codec, frameSize: candidate.frameSize, config: support.config ?? config };
      }
    } catch {
      // Intenta el siguiente códec disponible.
    }
  }
  return null;
}

/** Comprueba de forma asíncrona qué códec de audio (`"aac"`, `"opus"` o `null`) soporta este navegador. */
export async function probeAudioEncodingSupport(format: "mp4" | "webm"): Promise<MotionAudioCodec | null> {
  const resolved = await resolveAudioCodecConfig(format);
  return resolved ? resolved.codec : null;
}

/**
 * Codifica un PCM estéreo a 48 kHz en paquetes comprimidos AAC-LC u Opus mediante WebCodecs `AudioEncoder`.
 */
export async function encodeAudioTrack(
  pcm: PreparedAudioPcm,
  format: "mp4" | "webm",
  signal?: AbortSignal,
): Promise<EncodedAudioTrack> {
  const resolved = await resolveAudioCodecConfig(format);
  if (!resolved) {
    throw Error("Este navegador no soporta codificación de audio por WebCodecs (AudioEncoder).");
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

    for (let offset = 0; offset < pcm.totalFrames; offset += frameSize) {
      if (signal?.aborted) throw Error("Exportación cancelada.");
      if (encoderError) throw encoderError;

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
    }

    if (signal?.aborted) throw Error("Exportación cancelada.");
    await encoder.flush();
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
    decoderConfig,
    chunks,
  };
}
