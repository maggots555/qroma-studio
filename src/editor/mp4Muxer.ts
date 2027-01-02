import type { EncodedAudioTrack } from "./audioEncoder";
import { buildMp4AudioTrak, buildMp4StscBox } from "./mp4AudioTrack";

/**
 * Empaquetador ISO BMFF (`.mp4`) puro en TypeScript para video H.264 (AVC) con pista de audio opcional (AAC-LC u Opus).
 *
 * Coloca la caja `moov` antes de `mdat` (*fast-start*), intercala chunks de video y audio de ~1 segundo
 * cronológicamente dentro de `mdat` para reproducción progresiva instantánea, e incluye relación de píxeles
 * cuadrada (`pasp`) y tabla de cuadros clave (`stss`) para máxima compatibilidad con WhatsApp, Instagram Reels,
 * LinkedIn, QuickTime, iOS, Android y navegadores modernos sin librerías externas.
 */

/** Cuadro H.264 comprimido entregado por `VideoEncoder` listo para empaquetarse en `mdat`. */
export type Mp4EncodedChunk = {
  /** Bytes del cuadro codificado (AVCC con prefijo de 4 bytes o Annex-B con códigos de inicio). */
  data: Uint8Array;
  /** Marca de tiempo acumulada en microsegundos desde el inicio del clip. */
  timestampUs: number;
  /** Duración del cuadro en microsegundos. */
  durationUs: number;
  /** `true` si es un cuadro clave (*IDR keyframe*) registrable en `stss`. */
  isKeyFrame: boolean;
};

/** Metadatos de video requeridos para escribir las cabeceras ISO BMFF del archivo `.mp4`. */
export type Mp4MuxOptions = {
  width: number;
  height: number;
  /** Bloque `avcC` (`AVCDecoderConfigurationRecord`) entregado por `meta.decoderConfig.description`. */
  avcDecoderConfig?: Uint8Array;
  /** Escala de tiempo interna (defecto `90000` ticks/s, entero exacto para 12, 15, 24, 25, 30 y 60 fps). */
  timescale?: number;
  /** Pista de audio codificada opcional (AAC-LC u Opus) para empaquetar junto al video. */
  audioTrack?: EncodedAudioTrack;
};

const DEFAULT_TIMESCALE = 90000;
/** Ventana de intercalado de 1 segundo entre chunks de video y audio dentro de `mdat` (estándar streaming HTTP). */
const INTERLEAVE_CHUNK_US = 1_000_000;
const textEncoder = new TextEncoder();

/** Grupo contiguo de muestras de una misma pista que se escribe como un chunk ISO BMFF en `mdat`. */
type TrackChunkGroup = {
  startUs: number;
  samples: Uint8Array[];
};

/**
 * Agrupa las muestras ordenadas de una pista en chunks de hasta `chunkSpanUs` microsegundos.
 * Reduce drásticamente el tamaño de `stco` en videos largos y permite intercalar video y audio cada ~1 s.
 */
function groupTrackSamples(
  timestampsUs: readonly number[],
  samples: readonly Uint8Array[],
  chunkSpanUs = INTERLEAVE_CHUNK_US,
): TrackChunkGroup[] {
  const groups: TrackChunkGroup[] = [];
  for (let i = 0; i < samples.length; i += 1) {
    const ts = Math.max(0, timestampsUs[i] ?? 0);
    const sample = samples[i]!;
    const current = groups[groups.length - 1];
    if (!current || ts - current.startUs >= chunkSpanUs) {
      groups.push({ startUs: ts, samples: [sample] });
    } else {
      current.samples.push(sample);
    }
  }
  return groups;
}

/**
 * Intercala los chunks de video y audio en orden cronológico ascendente por `startUs`
 * (video primero en empates), igual que `ffmpeg -movflags +faststart`.
 */
function interleaveTrackChunks(
  videoChunks: readonly TrackChunkGroup[],
  audioChunks: readonly TrackChunkGroup[],
): Array<{ track: "video" | "audio"; samples: readonly Uint8Array[] }> {
  const plan: Array<{ track: "video" | "audio"; samples: readonly Uint8Array[] }> = [];
  let vIdx = 0;
  let aIdx = 0;
  while (vIdx < videoChunks.length || aIdx < audioChunks.length) {
    const v = videoChunks[vIdx];
    const a = audioChunks[aIdx];
    if (v && (!a || v.startUs <= a.startUs)) {
      plan.push({ track: "video", samples: v.samples });
      vIdx += 1;
    } else if (a) {
      plan.push({ track: "audio", samples: a.samples });
      aIdx += 1;
    }
  }
  return plan;
}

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

/** Construye una caja ISO BMFF estándar `[size(4)][type(4)][payload...]`. */
function box(type: string, ...payload: Uint8Array[]): Uint8Array {
  const typeBytes = textEncoder.encode(type);
  if (typeBytes.length !== 4) throw Error(`Tipo de caja MP4 inválido: «${type}».`);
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

/** Matriz de transformación identidad en formato ISO BMFF (36 bytes). */
function identityMatrix(): Uint8Array {
  return concatBytes([
    u32(0x00010000), u32(0), u32(0),
    u32(0), u32(0x00010000), u32(0),
    u32(0), u32(0), u32(0x40000000),
  ]);
}

/** Detecta si un buffer comienza con un código de inicio Annex-B (`00 00 01` o `00 00 00 01`). */
function isAnnexB(data: Uint8Array): boolean {
  return (
    (data.length >= 4 && data[0] === 0 && data[1] === 0 && data[2] === 0 && data[3] === 1) ||
    (data.length >= 3 && data[0] === 0 && data[1] === 0 && data[2] === 1)
  );
}

/** Divide un flujo H.264 Annex-B en sus NALUs individuales sin los bytes de código de inicio. */
export function splitAnnexBNalus(data: Uint8Array): Uint8Array[] {
  const nalus: Uint8Array[] = [];
  let start = -1;
  let i = 0;
  while (i < data.length) {
    const isFour = i + 3 < data.length && data[i] === 0 && data[i + 1] === 0 && data[i + 2] === 0 && data[i + 3] === 1;
    const isThree = !isFour && i + 2 < data.length && data[i] === 0 && data[i + 1] === 0 && data[i + 2] === 1;
    if (isFour || isThree) {
      if (start >= 0 && i > start) nalus.push(data.subarray(start, i));
      i += isFour ? 4 : 3;
      start = i;
    } else {
      i += 1;
    }
  }
  if (start >= 0 && start < data.length) nalus.push(data.subarray(start));
  return nalus;
}

/** Construye un `AVCDecoderConfigurationRecord` (`avcC`) válido a partir de un SPS y un PPS crudos. */
export function buildAvcDecoderConfig(sps: Uint8Array, pps: Uint8Array): Uint8Array {
  if (sps.length < 4 || pps.length < 1) {
    throw Error("SPS o PPS incompletos para construir la cabecera H.264 (avcC).");
  }
  return concatBytes([
    new Uint8Array([
      0x01,       // configurationVersion
      sps[1],     // AVCProfileIndication
      sps[2],     // profile_compatibility
      sps[3],     // AVCLevelIndication
      0xff,       // lengthSizeMinusOne = 3 (4 bytes de longitud por NALU)
      0xe1,       // numOfSequenceParameterSets = 1
    ]),
    u16(sps.length),
    sps,
    new Uint8Array([0x01]), // numOfPictureParameterSets = 1
    u16(pps.length),
    pps,
  ]);
}

/** Comprueba si un buffer cumple exactamente el formato AVCC (una o más NALUs prefijadas con longitud de 4 bytes). */
function isValidAvccSample(data: Uint8Array): boolean {
  if (data.length < 5) return false;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let offset = 0;
  let count = 0;
  while (offset + 4 <= data.length) {
    const naluLen = view.getUint32(offset, false);
    if (naluLen === 0 || offset + 4 + naluLen > data.length) return false;
    offset += 4 + naluLen;
    count += 1;
  }
  return count > 0 && offset === data.length;
}

/**
 * Convierte cuadros Annex-B a formato AVCC (longitud de 4 bytes por NALU) y recupera `avcC`
 * si el codificador no entregó `decoderConfig.description`.
 * Cuando el codificador ya entregó `avcC` o el cuadro cumple AVCC exacto, nunca lo interpreta
 * como Annex-B (evita confundir longitudes de 256..511 bytes `00 00 01 xx` con códigos de inicio).
 */
function normalizeSamplesAndConfig(
  chunks: readonly Mp4EncodedChunk[],
  providedConfig?: Uint8Array,
): { samples: Uint8Array[]; avcConfig: Uint8Array } {
  const hasProvidedAvcC = Boolean(providedConfig && providedConfig.length >= 7);
  let sps: Uint8Array | undefined;
  let pps: Uint8Array | undefined;
  const samples: Uint8Array[] = [];

  for (const chunk of chunks) {
    if (hasProvidedAvcC || isValidAvccSample(chunk.data) || !isAnnexB(chunk.data)) {
      samples.push(chunk.data);
      continue;
    }
    const nalus = splitAnnexBNalus(chunk.data);
    const avccParts: Uint8Array[] = [];
    for (const nalu of nalus) {
      const nalType = nalu[0] & 0x1f;
      if (nalType === 7 && !sps) sps = nalu;
      else if (nalType === 8 && !pps) pps = nalu;
      // En muestras AVCC dentro de mdat solo se escriben NALUs codificadas (SPS/PPS ya viven en avcC).
      if (nalType !== 7 && nalType !== 8) {
        avccParts.push(u32(nalu.length), nalu);
      }
    }
    samples.push(avccParts.length ? concatBytes(avccParts) : chunk.data);
  }

  const avcConfig = hasProvidedAvcC
    ? providedConfig
    : sps && pps
      ? buildAvcDecoderConfig(sps, pps)
      : undefined;

  if (!avcConfig) {
    throw Error("Falta la configuración del códec H.264 (avcC) para empaquetar el archivo MP4.");
  }
  return { samples, avcConfig };
}

/** Construye la caja `stts` (Time-to-Sample) con deltas enteras en `timescale` y suma exacta. */
function buildStts(chunks: readonly Mp4EncodedChunk[], timescale: number): { boxBytes: Uint8Array; totalTicks: number } {
  const deltas: number[] = [];
  let totalTicks = 0;
  for (let i = 0; i < chunks.length; i += 1) {
    const current = chunks[i];
    const next = chunks[i + 1];
    const durUs = next && next.timestampUs > current.timestampUs
      ? next.timestampUs - current.timestampUs
      : Math.max(1, current.durationUs);
    const ticks = Math.max(1, Math.round((durUs * timescale) / 1_000_000));
    deltas.push(ticks);
    totalTicks += ticks;
  }

  // Comprime deltas consecutivas iguales (run-length encoding estándar de `stts`).
  const runs: Array<{ count: number; delta: number }> = [];
  for (const delta of deltas) {
    const last = runs[runs.length - 1];
    if (last && last.delta === delta) last.count += 1;
    else runs.push({ count: 1, delta });
  }
  const entries = runs.flatMap(({ count, delta }) => [u32(count), u32(delta)]);
  return {
    boxBytes: fullBox("stts", 0, 0, u32(runs.length), ...entries),
    totalTicks,
  };
}

/** Construye la caja `avc1` (VisualSampleEntry) con `avcC` y relación de aspecto cuadrada `pasp`. */
function buildAvc1Box(width: number, height: number, avcConfig: Uint8Array): Uint8Array {
  const compressorName = new Uint8Array(32); // Cadena Pascal vacía (32 bytes en cero).
  const pasp = box("pasp", u32(1), u32(1));
  return box(
    "avc1",
    new Uint8Array(6), // reserved
    u16(1),            // data_reference_index
    new Uint8Array(16), // pre_defined + reserved
    u16(width),
    u16(height),
    u32(0x00480000),   // horizresolution = 72 dpi
    u32(0x00480000),   // vertresolution = 72 dpi
    u32(0),            // reserved
    u16(1),            // frame_count
    compressorName,
    u16(0x0018),       // depth = 24-bit color
    u16(0xffff),       // pre_defined = -1
    box("avcC", avcConfig),
    pasp,
  );
}

/** Construye la caja completa `moov` dados los offsets absolutos de cada chunk dentro de `mdat`. */
function buildMoov(params: {
  width: number;
  height: number;
  timescale: number;
  totalTicks: number;
  avcConfig: Uint8Array;
  stts: Uint8Array;
  syncSampleNumbers: readonly number[];
  sampleSizes: readonly number[];
  chunkOffsets: readonly number[];
  chunkSampleCounts: readonly number[];
  audioTrack?: EncodedAudioTrack;
  audioChunkOffsets?: readonly number[];
  audioChunkSampleCounts?: readonly number[];
}): Uint8Array {
  const {
    width, height, timescale, totalTicks, avcConfig, stts, syncSampleNumbers, sampleSizes,
    chunkOffsets, chunkSampleCounts, audioTrack, audioChunkOffsets, audioChunkSampleCounts,
  } = params;
  const hasAudio = Boolean(audioTrack && audioTrack.chunks.length > 0 && audioChunkOffsets && audioChunkSampleCounts);

  const mvhd = fullBox(
    "mvhd", 0, 0,
    u32(0), u32(0),          // creation_time, modification_time
    u32(timescale),
    u32(totalTicks),
    u32(0x00010000),         // rate = 1.0
    u16(0x0100),             // volume = 1.0
    new Uint8Array(10),      // reserved
    identityMatrix(),
    new Uint8Array(24),      // pre_defined
    u32(hasAudio ? 3 : 2),   // next_track_ID
  );

  // flags = 0x000003 (track_enabled | track_in_movie).
  const tkhd = fullBox(
    "tkhd", 0, 3,
    u32(0), u32(0),          // creation_time, modification_time
    u32(1),                  // track_ID
    u32(0),                  // reserved
    u32(totalTicks),
    new Uint8Array(8),       // reserved
    u16(0), u16(0),          // layer, alternate_group
    u16(0), u16(0),          // volume (video = 0), reserved
    identityMatrix(),
    u32(width << 16),        // width en punto fijo 16.16
    u32(height << 16),       // height en punto fijo 16.16
  );

  const mdhd = fullBox(
    "mdhd", 0, 0,
    u32(0), u32(0),
    u32(timescale),
    u32(totalTicks),
    u16(0x55c4),             // language = "und"
    u16(0),
  );

  const hdlr = fullBox(
    "hdlr", 0, 0,
    u32(0),
    textEncoder.encode("vide"),
    new Uint8Array(12),
    textEncoder.encode("Qroma Video\0"),
  );

  const vmhd = fullBox("vmhd", 0, 1, new Uint8Array(8));
  const dref = fullBox("dref", 0, 0, u32(1), fullBox("url ", 0, 1));
  const dinf = box("dinf", dref);

  const stsd = fullBox("stsd", 0, 0, u32(1), buildAvc1Box(width, height, avcConfig));
  const stss = fullBox("stss", 0, 0, u32(syncSampleNumbers.length), ...syncSampleNumbers.map(u32));
  const stsc = buildMp4StscBox(chunkSampleCounts);
  const stsz = fullBox("stsz", 0, 0, u32(0), u32(sampleSizes.length), ...sampleSizes.map(u32));
  const stco = fullBox("stco", 0, 0, u32(chunkOffsets.length), ...chunkOffsets.map(u32));

  const stbl = box("stbl", stsd, stts, stss, stsc, stsz, stco);
  const minf = box("minf", vmhd, dinf, stbl);
  const mdia = box("mdia", mdhd, hdlr, minf);
  const trak = box("trak", tkhd, mdia);

  if (hasAudio && audioTrack && audioChunkOffsets && audioChunkSampleCounts) {
    const audioTrak = buildMp4AudioTrak({
      track: audioTrack,
      movieTimescale: timescale,
      movieDurationTicks: totalTicks,
      chunkOffsets: audioChunkOffsets,
      chunkSampleCounts: audioChunkSampleCounts,
    });
    return box("moov", mvhd, trak, audioTrak);
  }
  return box("moov", mvhd, trak);
}

/**
 * Empaqueta cuadros H.264 codificados en un archivo `.mp4` válido con `moov` al inicio (*fast-start*).
 * Calcula el tamaño exacto de `moov` en dos pasadas para que cada offset de `stco` apunte al byte real en `mdat`.
 */
export function buildMp4(chunks: readonly Mp4EncodedChunk[], options: Mp4MuxOptions): Uint8Array {
  if (!chunks.length) {
    throw Error("Se requiere al menos un cuadro codificado para generar el video MP4.");
  }
  const width = Math.max(2, Math.round(options.width));
  const height = Math.max(2, Math.round(options.height));
  const timescale = options.timescale && options.timescale > 0 ? Math.round(options.timescale) : DEFAULT_TIMESCALE;

  const { samples, avcConfig } = normalizeSamplesAndConfig(chunks, options.avcDecoderConfig);
  const ftyp = box(
    "ftyp",
    textEncoder.encode("isom"),
    u32(0x00000200),
    textEncoder.encode("isom"),
    textEncoder.encode("iso2"),
    textEncoder.encode("avc1"),
    textEncoder.encode("mp41"),
  );

  const { boxBytes: stts, totalTicks } = buildStts(chunks, timescale);
  const syncSampleNumbers: number[] = [];
  for (let i = 0; i < chunks.length; i += 1) {
    if (i === 0 || chunks[i].isKeyFrame) syncSampleNumbers.push(i + 1);
  }
  const sampleSizes = samples.map((sample) => sample.length);
  const audioTrack = options.audioTrack && options.audioTrack.chunks.length > 0 ? options.audioTrack : undefined;
  const audioSamples = audioTrack ? audioTrack.chunks.map((chunk) => chunk.data) : [];

  // Sin audio basta un único chunk contiguo de video; con audio agrupa ambas pistas en tramos de ~1 s intercalados.
  const videoChunks: TrackChunkGroup[] = audioTrack
    ? groupTrackSamples(chunks.map((chunk) => chunk.timestampUs), samples)
    : [{ startUs: Math.max(0, chunks[0]!.timestampUs), samples }];
  const audioChunks: TrackChunkGroup[] = audioTrack
    ? groupTrackSamples(audioTrack.chunks.map((chunk) => chunk.timestampUs), audioSamples)
    : [];
  const videoChunkSampleCounts = videoChunks.map((group) => group.samples.length);
  const audioChunkSampleCounts = audioChunks.map((group) => group.samples.length);
  const interleaved = interleaveTrackChunks(videoChunks, audioChunks);

  // Pasada 1: construye `moov` con offsets provisionales por chunk para medir su tamaño exacto en bytes.
  const zeroVideoOffsets = videoChunks.map(() => 0);
  const zeroAudioOffsets = audioChunks.map(() => 0);
  const draftMoov = buildMoov({
    width, height, timescale, totalTicks, avcConfig, stts, syncSampleNumbers, sampleSizes,
    chunkOffsets: zeroVideoOffsets, chunkSampleCounts: videoChunkSampleCounts,
    audioTrack, audioChunkOffsets: zeroAudioOffsets, audioChunkSampleCounts,
  });

  // Pasada 2: intercala video y audio en `mdat` y registra el offset absoluto real de cada chunk.
  const mdatPayloadStart = ftyp.length + draftMoov.length + 8;
  const realVideoOffsets: number[] = [];
  const realAudioOffsets: number[] = [];
  const mdatParts: Uint8Array[] = [];
  let cursor = mdatPayloadStart;
  for (const entry of interleaved) {
    if (entry.track === "video") realVideoOffsets.push(cursor);
    else realAudioOffsets.push(cursor);
    for (const sample of entry.samples) {
      mdatParts.push(sample);
      cursor += sample.length;
    }
  }
  const moov = buildMoov({
    width, height, timescale, totalTicks, avcConfig, stts, syncSampleNumbers, sampleSizes,
    chunkOffsets: realVideoOffsets, chunkSampleCounts: videoChunkSampleCounts,
    audioTrack, audioChunkOffsets: realAudioOffsets, audioChunkSampleCounts,
  });
  const mdat = box("mdat", ...mdatParts);

  return concatBytes([ftyp, moov, mdat]);
}
