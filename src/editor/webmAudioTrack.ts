import type { EncodedAudioTrack } from "./audioEncoder";

/**
 * Constructor puro de la pista de audio Opus (`A_OPUS`, pista #2) para contenedores WebM (EBML/Matroska).
 *
 * Extraído de `webmMuxer.ts` para mantener ambos módulos pequeños y claros, generando una cabecera
 * `OpusHead` estándar de 19 bytes, `CodecDelay` y `SeekPreRoll` de 80 ms según la especificación WebM.
 */

const ID_TRACK_ENTRY = [0xae] as const;
const ID_TRACK_NUMBER = [0xd7] as const;
const ID_TRACK_UID = [0x73, 0xc5] as const;
const ID_TRACK_TYPE = [0x83] as const;
const ID_CODEC_ID = [0x86] as const;
const ID_CODEC_PRIVATE = [0x63, 0xa2] as const;
const ID_CODEC_DELAY = [0x56, 0xaa] as const;
const ID_SEEK_PRE_ROLL = [0x56, 0xbb] as const;
const ID_AUDIO = [0xe1] as const;
const ID_SAMPLING_FREQUENCY = [0xb5] as const;
const ID_CHANNELS = [0x9f] as const;

/** Construye una cabecera estándar `OpusHead` de 19 bytes en little-endian para WebM (`CodecPrivate`). */
export function buildOpusHead(channels: number, sampleRate: number, preSkip: number): Uint8Array {
  const out = new Uint8Array(19);
  const magic = [0x4f, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64]; // "OpusHead"
  out.set(magic, 0);
  out[8] = 1; // versión 1 en Ogg/Matroska
  out[9] = Math.max(1, Math.min(255, channels));
  const view = new DataView(out.buffer);
  view.setUint16(10, Math.max(0, preSkip), true);
  view.setUint32(12, Math.max(8000, sampleRate), true);
  view.setInt16(16, 0, true); // output gain = 0
  out[18] = 0;                // channel mapping family = 0
  return out;
}

/** Comprueba si un buffer ya es una cabecera `OpusHead` válida de al menos 19 bytes. */
function isOpusHeadBytes(bytes?: Uint8Array): bytes is Uint8Array {
  return Boolean(
    bytes &&
    bytes.length >= 19 &&
    bytes[0] === 0x4f && bytes[1] === 0x70 && bytes[2] === 0x75 && bytes[3] === 0x73 &&
    bytes[4] === 0x48 && bytes[5] === 0x65 && bytes[6] === 0x61 && bytes[7] === 0x64,
  );
}

/** Primitivas EBML inyectadas desde `webmMuxer.ts` para no duplicar codificación VINT/IEEE-754. */
export type WebmEbmlHelpers = {
  concatBytes: (parts: readonly Uint8Array[]) => Uint8Array;
  ebmlElement: (id: readonly number[], body: Uint8Array) => Uint8Array;
  ebmlUint: (id: readonly number[], value: number) => Uint8Array;
  ebmlString: (id: readonly number[], text: string) => Uint8Array;
  encodeFloat64: (value: number) => Uint8Array;
};

/**
 * Construye el elemento `TrackEntry` de la pista #2 (`A_OPUS`) para incrustar junto a la pista de video
 * dentro de `Tracks` en un contenedor WebM.
 */
export function buildWebmAudioTrackEntry(track: EncodedAudioTrack, ebml: WebmEbmlHelpers): Uint8Array {
  if (track.codec !== "opus") {
    throw Error("WebM solo admite pista de audio Opus (A_OPUS).");
  }
  const opusHead = isOpusHeadBytes(track.decoderConfig)
    ? track.decoderConfig
    : buildOpusHead(track.channels, track.sampleRate, track.preSkip);
  const codecDelayNs = Math.round((Math.max(0, track.preSkip) / 48000) * 1_000_000_000);
  // Estándar Matroska/WebM para Opus: 80 ms de pre-roll al buscar en la línea de tiempo.
  const seekPreRollNs = 80_000_000;

  const audioSection = ebml.ebmlElement(
    ID_AUDIO,
    ebml.concatBytes([
      ebml.ebmlElement(ID_SAMPLING_FREQUENCY, ebml.encodeFloat64(track.sampleRate)),
      ebml.ebmlUint(ID_CHANNELS, track.channels),
    ]),
  );

  return ebml.ebmlElement(
    ID_TRACK_ENTRY,
    ebml.concatBytes([
      ebml.ebmlUint(ID_TRACK_NUMBER, 2),
      ebml.ebmlUint(ID_TRACK_UID, 2),
      // TrackType = 2 identifica una pista de audio según Matroska/WebM.
      ebml.ebmlUint(ID_TRACK_TYPE, 2),
      ebml.ebmlString(ID_CODEC_ID, "A_OPUS"),
      ebml.ebmlElement(ID_CODEC_PRIVATE, opusHead),
      ebml.ebmlUint(ID_CODEC_DELAY, codecDelayNs),
      ebml.ebmlUint(ID_SEEK_PRE_ROLL, seekPreRollNs),
      audioSection,
    ]),
  );
}
