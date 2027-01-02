import type { EncodedAudioTrack } from "./audioEncoder";

/**
 * Constructor puro de la pista de audio (`trak` ISO BMFF) para contenedores `.mp4`.
 *
 * Soporta tanto **AAC-LC** (`mp4a` + `esds`) como **Opus-in-ISO-BMFF** (`Opus` + `dOps` de 19 bytes),
 * calculando tablas `stts`, `stsc`, `stsz` y `stco` exactas para empaquetado *fast-start* (`moov -> mdat`)
 * sin dependencias externas.
 */

const textEncoder = new TextEncoder();

/** Concatena un arreglo de bloques `Uint8Array` en un único buffer contiguo. */
function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const part of parts) total += part.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** Escribe un entero de 32 bits sin signo en big-endian. */
function u32(value: number): Uint8Array {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value >>> 0, false);
  return out;
}

/** Escribe un entero de 16 bits sin signo en big-endian. */
function u16(value: number): Uint8Array {
  const out = new Uint8Array(2);
  new DataView(out.buffer).setUint16(0, value & 0xffff, false);
  return out;
}

/** Construye una caja ISO BMFF `[size(4)][type(4)][payload...]`. */
function box(type: string, ...payload: Uint8Array[]): Uint8Array {
  const typeBytes = textEncoder.encode(type);
  let payloadSize = 0;
  for (const part of payload) payloadSize += part.length;
  return concatBytes([u32(8 + payloadSize), typeBytes, ...payload]);
}

/** Construye una FullBox ISO BMFF `[size(4)][type(4)][version(1)][flags(3)][payload...]`. */
function fullBox(type: string, version: number, flags: number, ...payload: Uint8Array[]): Uint8Array {
  const header = new Uint8Array([
    version & 0xff,
    (flags >>> 16) & 0xff,
    (flags >>> 8) & 0xff,
    flags & 0xff,
  ]);
  return box(type, header, ...payload);
}

/** Matriz de transformación identidad ISO BMFF (36 bytes). */
function identityMatrix(): Uint8Array {
  return concatBytes([
    u32(0x00010000), u32(0), u32(0),
    u32(0), u32(0x00010000), u32(0),
    u32(0), u32(0), u32(0x40000000),
  ]);
}

/**
 * Construye el `AudioSpecificConfig` de 2 bytes para AAC-LC cuando `AudioEncoder` no entrega `description`.
 * Por defecto 48000 Hz (`freqIndex = 3`) y estéreo (`channelConfig = 2`) => `[0x11, 0x90]`.
 */
export function buildAacAudioSpecificConfig(sampleRate: number, channels: number): Uint8Array {
  const freqTable = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
  const freqIndex = Math.max(0, freqTable.indexOf(sampleRate) >= 0 ? freqTable.indexOf(sampleRate) : 3);
  const audioObjectType = 2; // AAC-LC
  const channelConfig = Math.max(1, Math.min(7, channels));
  const byte0 = (audioObjectType << 3) | (freqIndex >>> 1);
  const byte1 = ((freqIndex & 1) << 7) | (channelConfig << 3);
  return new Uint8Array([byte0, byte1]);
}

/** Codifica un descriptor MPEG-4 (`tag` + tamaño en 1 byte + payload). */
function mp4Descriptor(tag: number, payload: Uint8Array): Uint8Array {
  if (payload.length > 127) {
    throw Error("Descriptor ESDS demasiado largo para codificación corta.");
  }
  return concatBytes([new Uint8Array([tag & 0xff, payload.length & 0x7f]), payload]);
}

/** Construye la caja `esds` (Elementary Stream Descriptor) requerida por `mp4a` para AAC-LC. */
export function buildAacEsdsBox(audioSpecificConfig: Uint8Array, bitrate = 128_000): Uint8Array {
  const decSpecificInfo = mp4Descriptor(0x05, audioSpecificConfig);
  const decConfigBody = concatBytes([
    new Uint8Array([
      0x40,       // objectTypeIndication = MPEG-4 Audio (ISO/IEC 14496-3)
      0x15,       // streamType = 5 (AudioStream) << 2 | upstream=0 | reserved=1
      0x00, 0x00, 0x00, // bufferSizeDB
    ]),
    u32(bitrate), // maxBitrate
    u32(bitrate), // avgBitrate
    decSpecificInfo,
  ]);
  const decConfigDesc = mp4Descriptor(0x04, decConfigBody);
  const slConfigDesc = mp4Descriptor(0x06, new Uint8Array([0x02]));
  const esDescBody = concatBytes([
    u16(2),                // ES_ID = 2 (track de audio)
    new Uint8Array([0x00]), // flags
    decConfigDesc,
    slConfigDesc,
  ]);
  const esDesc = mp4Descriptor(0x03, esDescBody);
  return fullBox("esds", 0, 0, esDesc);
}

/**
 * Construye la caja `dOps` (`OpusSpecificBox`, 19 bytes totales) según la especificación oficial
 * *Encapsulation of Opus in ISO Base Media File Format* (`version = 0`, campos big-endian).
 */
export function buildOpusDopsBox(channels: number, sampleRate: number, preSkip: number): Uint8Array {
  return box(
    "dOps",
    new Uint8Array([
      0x00,                                // Version = 0 en ISO BMFF
      Math.max(1, Math.min(255, channels)), // OutputChannelCount
    ]),
    u16(Math.max(0, preSkip)),              // PreSkip (big-endian)
    u32(Math.max(8000, sampleRate)),        // InputSampleRate (big-endian)
    u16(0),                                 // OutputGain = 0 dB
    new Uint8Array([0x00]),                 // ChannelMappingFamily = 0 (mono/estéreo)
  );
}

/** Construye la caja de entrada de muestra (`mp4a` o `Opus`) para `stsd`. */
function buildAudioSampleEntry(track: EncodedAudioTrack): Uint8Array {
  const commonHeader = concatBytes([
    new Uint8Array(6),          // reserved
    u16(1),                     // data_reference_index = 1
    new Uint8Array(8),          // reserved
    u16(track.channels),        // channelcount
    u16(16),                    // samplesize = 16 bits
    u16(0),                     // pre_defined
    u16(0),                     // reserved
    u32((track.sampleRate & 0xffff) << 16), // samplerate en punto fijo 16.16
  ]);

  if (track.codec === "aac") {
    const asc = track.decoderConfig && track.decoderConfig.length >= 2
      ? track.decoderConfig
      : buildAacAudioSpecificConfig(track.sampleRate, track.channels);
    return box("mp4a", commonHeader, buildAacEsdsBox(asc, track.bitrate));
  }

  return box("Opus", commonHeader, buildOpusDopsBox(track.channels, track.sampleRate, track.preSkip));
}

/** Construye la tabla `stts` de la pista de audio en escala `sampleRate` (ticks = muestras PCM). */
function buildAudioStts(track: EncodedAudioTrack): { boxBytes: Uint8Array; totalSamples: number } {
  const defaultFrameSamples = track.codec === "opus" ? 960 : 1024;
  const entries: Array<{ count: number; delta: number }> = [];
  let totalSamples = 0;

  for (const chunk of track.chunks) {
    const delta = chunk.durationUs > 0
      ? Math.max(1, Math.round((chunk.durationUs / 1_000_000) * track.sampleRate))
      : defaultFrameSamples;
    totalSamples += delta;
    const prev = entries[entries.length - 1];
    if (prev && prev.delta === delta) prev.count += 1;
    else entries.push({ count: 1, delta });
  }

  const parts: Uint8Array[] = [u32(entries.length)];
  for (const entry of entries) {
    parts.push(u32(entry.count), u32(entry.delta));
  }
  return { boxBytes: fullBox("stts", 0, 0, ...parts), totalSamples };
}

/**
 * Construye la tabla `stsc` (Sample-to-Chunk) comprimida con run-length encoding estándar
 * de ISO/IEC 14496-12 a partir del número de muestras que contiene cada chunk.
 */
export function buildMp4StscBox(chunkSampleCounts: readonly number[]): Uint8Array {
  const entries: Array<{ firstChunk: number; samplesPerChunk: number }> = [];
  let prevCount = -1;
  for (let i = 0; i < chunkSampleCounts.length; i += 1) {
    const count = chunkSampleCounts[i]!;
    if (count !== prevCount) {
      entries.push({ firstChunk: i + 1, samplesPerChunk: count });
      prevCount = count;
    }
  }
  const parts: Uint8Array[] = [u32(entries.length)];
  for (const entry of entries) {
    parts.push(u32(entry.firstChunk), u32(entry.samplesPerChunk), u32(1));
  }
  return fullBox("stsc", 0, 0, ...parts);
}

/**
 * Construye la caja `trak` completa de audio (`track_ID = 2`) con los offsets absolutos por chunk
 * (`chunkOffsets`) y la tabla `stsc` derivada de `chunkSampleCounts` dentro de `mdat`.
 */
export function buildMp4AudioTrak(params: {
  track: EncodedAudioTrack;
  movieTimescale: number;
  movieDurationTicks: number;
  chunkOffsets: readonly number[];
  chunkSampleCounts: readonly number[];
}): Uint8Array {
  const { track, movieTimescale, movieDurationTicks, chunkOffsets, chunkSampleCounts } = params;
  const { boxBytes: stts, totalSamples } = buildAudioStts(track);
  const audioDurationInMovie = Math.min(
    movieDurationTicks,
    Math.max(1, Math.round((totalSamples / track.sampleRate) * movieTimescale)),
  );
  const sampleSizes = track.chunks.map((chunk) => chunk.data.length);

  // flags = 0x000003 (track_enabled | track_in_movie); volumen 0x0100 = 1.0 en punto fijo 8.8.
  const tkhd = fullBox(
    "tkhd", 0, 3,
    u32(0), u32(0),
    u32(2),                  // track_ID = 2
    u32(0),
    u32(audioDurationInMovie),
    new Uint8Array(8),
    u16(0), u16(1),          // layer, alternate_group
    u16(0x0100), u16(0),     // volume = 1.0, reserved
    identityMatrix(),
    u32(0), u32(0),          // width = 0, height = 0 (pista de sonido)
  );

  const mdhd = fullBox(
    "mdhd", 0, 0,
    u32(0), u32(0),
    u32(track.sampleRate),
    u32(totalSamples),
    u16(0x55c4),             // language = "und"
    u16(0),
  );

  const hdlr = fullBox(
    "hdlr", 0, 0,
    u32(0),
    textEncoder.encode("soun"),
    new Uint8Array(12),
    textEncoder.encode("Qroma Audio\0"),
  );

  const smhd = fullBox("smhd", 0, 0, u16(0), u16(0));
  const dref = fullBox("dref", 0, 0, u32(1), fullBox("url ", 0, 1));
  const dinf = box("dinf", dref);

  const stsd = fullBox("stsd", 0, 0, u32(1), buildAudioSampleEntry(track));
  const stsc = buildMp4StscBox(chunkSampleCounts);
  const stsz = fullBox("stsz", 0, 0, u32(0), u32(sampleSizes.length), ...sampleSizes.map(u32));
  const stco = fullBox("stco", 0, 0, u32(chunkOffsets.length), ...chunkOffsets.map(u32));

  const stbl = box("stbl", stsd, stts, stsc, stsz, stco);
  const minf = box("minf", smhd, dinf, stbl);
  const mdia = box("mdia", mdhd, hdlr, minf);
  return box("trak", tkhd, mdia);
}
