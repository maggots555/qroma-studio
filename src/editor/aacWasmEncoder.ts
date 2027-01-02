import type { EncodedAudioChunkItem, EncodedAudioTrack } from "./audioEncoder";
import type { PreparedAudioPcm } from "./audioTrack";
import { buildAacAudioSpecificConfig } from "./mp4AudioTrack";

/**
 * Codificador AAC-LC open source en WebAssembly (FFmpeg `libavcodec` vía `@audio/encode-aac`,
 * licencia MIT + LGPL-2.1-or-later) usado automáticamente al exportar MP4 en navegadores donde
 * WebCodecs `AudioEncoder` no ofrece `mp4a.40.2` (como Chromium en Linux o Firefox).
 *
 * Se carga bajo demanda con `import()` dinámico para no sumar peso al arranque del editor ni a
 * plataformas que ya cuentan con AAC-LC nativo en WebCodecs (Chrome/Edge en Windows y macOS).
 */

const DEFAULT_AAC_BITRATE_KBPS = 128;
const DEFAULT_AAC_FRAME_SAMPLES = 1024;
/** Tamaño de lote de muestras PCM por iteración (~0.34 s a 48 kHz) para mantener fluida la UI y la cancelación. */
const PCM_BATCH_FRAMES = 16_384;

/** Comprueba si el entorno actual soporta WebAssembly para ejecutar el codificador AAC-LC libre. */
export function hasWasmAudioSupport(): boolean {
  return typeof WebAssembly === "object" && typeof WebAssembly.instantiate === "function";
}

/**
 * Extrae las tramas crudas AAC-LC (Access Units sin cabecera ADTS) desde un flujo ADTS ISO/IEC 13818-7.
 * El contenedor MP4 (`mp4a` + `esds`) exige tramas crudas dentro de `mdat` sin las cabeceras de 7/9 bytes de ADTS.
 */
export function parseAdtsFrames(adtsBytes: Uint8Array): Uint8Array[] {
  const frames: Uint8Array[] = [];
  let offset = 0;

  while (offset < adtsBytes.length) {
    if (offset + 7 > adtsBytes.length) {
      throw Error("Flujo ADTS truncado: faltan bytes de cabecera.");
    }
    // Palabra de sincronización obligatoria de 12 bits: 0xFFF.
    const b0 = adtsBytes[offset]!;
    const b1 = adtsBytes[offset + 1]!;
    if (b0 !== 0xff || (b1 & 0xf0) !== 0xf0) {
      throw Error("Cabecera ADTS inválida: no se encontró la marca de sincronización 0xFFF.");
    }
    // protection_absent = 1 => cabecera de 7 bytes; protection_absent = 0 => 9 bytes (incluye CRC de 16 bits).
    const protectionAbsent = (b1 & 0x01) === 1;
    const headerLength = protectionAbsent ? 7 : 9;
    const b3 = adtsBytes[offset + 3]!;
    const b4 = adtsBytes[offset + 4]!;
    const b5 = adtsBytes[offset + 5]!;
    const frameLength = ((b3 & 0x03) << 11) | (b4 << 3) | ((b5 & 0xe0) >>> 5);

    if (frameLength <= headerLength || offset + frameLength > adtsBytes.length) {
      throw Error("Longitud de trama ADTS inválida o fuera de rango.");
    }

    frames.push(adtsBytes.slice(offset + headerLength, offset + frameLength));
    offset += frameLength;
  }

  return frames;
}

/** Cede brevemente al bucle de eventos del navegador para que la interfaz y el botón Cancelar respondan. */
function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Codifica PCM estéreo a 48 kHz en tramas crudas AAC-LC listas para `mp4Muxer` usando WebAssembly.
 * Siempre produce `mp4a.40.2` estándar compatible con WhatsApp, Instagram, iOS, Android y escritorio.
 */
export async function encodePcmToAacWasm(
  pcm: PreparedAudioPcm,
  bitrateKbps = DEFAULT_AAC_BITRATE_KBPS,
  signal?: AbortSignal,
): Promise<EncodedAudioTrack> {
  if (!hasWasmAudioSupport()) {
    throw Error("Este navegador no soporta WebAssembly para codificar audio AAC-LC.");
  }
  if (signal?.aborted) throw Error("Exportación cancelada.");

  const { default: createAacEncoder } = await import("@audio/encode-aac");
  if (signal?.aborted) throw Error("Exportación cancelada.");

  const encoder = await createAacEncoder({
    sampleRate: pcm.sampleRate,
    channels: pcm.numberOfChannels,
    bitrate: bitrateKbps,
    profile: "lc",
  });

  const rawFrames: Uint8Array[] = [];
  const samplesPerFrame = typeof encoder.frameLength === "number" && encoder.frameLength > 0
    ? encoder.frameLength
    : DEFAULT_AAC_FRAME_SAMPLES;

  try {
    for (let offset = 0; offset < pcm.totalFrames; offset += PCM_BATCH_FRAMES) {
      if (signal?.aborted) throw Error("Exportación cancelada.");
      const end = Math.min(pcm.totalFrames, offset + PCM_BATCH_FRAMES);
      const sliceChannels = pcm.channels.map((channel) => channel.subarray(offset, end));
      const adtsChunk = await encoder.encode(sliceChannels);
      if (adtsChunk.length > 0) {
        const parsed = parseAdtsFrames(adtsChunk);
        for (const frame of parsed) rawFrames.push(frame);
      }
      if (end < pcm.totalFrames) await yieldToEventLoop();
    }

    if (signal?.aborted) throw Error("Exportación cancelada.");
    const tailAdts = await encoder.flush();
    if (tailAdts.length > 0) {
      const parsed = parseAdtsFrames(tailAdts);
      for (const frame of parsed) rawFrames.push(frame);
    }
  } finally {
    encoder.free();
  }

  if (!rawFrames.length) {
    throw Error("El codificador AAC-LC (WASM) no produjo tramas de audio válidas.");
  }

  // Acota tramas extra de relleno al cierre de flush() para mantener la pista sincronizada con el video.
  const expectedFrames = Math.max(1, Math.ceil(pcm.totalFrames / samplesPerFrame));
  const alignedFrames = rawFrames.length > expectedFrames + 1
    ? rawFrames.slice(0, expectedFrames + 1)
    : rawFrames;

  const frameDurationUs = Math.round((samplesPerFrame / pcm.sampleRate) * 1_000_000);
  const chunks: EncodedAudioChunkItem[] = alignedFrames.map((data, index) => ({
    data,
    timestampUs: Math.round(((index * samplesPerFrame) / pcm.sampleRate) * 1_000_000),
    durationUs: frameDurationUs,
  }));

  return {
    codec: "aac",
    sampleRate: pcm.sampleRate,
    channels: pcm.numberOfChannels,
    preSkip: 0,
    bitrate: Math.round(bitrateKbps * 1000),
    decoderConfig: buildAacAudioSpecificConfig(pcm.sampleRate, pcm.numberOfChannels),
    chunks,
  };
}
