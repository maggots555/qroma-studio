/**
 * Empaquetador EBML/Matroska puro en TypeScript para contenedores WebM (VP8 y VP9).
 *
 * Recibe cuadros ya codificados por `VideoEncoder` (WebCodecs) con sus marcas de tiempo exactas
 * en microsegundos y devuelve los bytes de un archivo `.webm` válido sin depender de librerías
 * externas ni de un servidor intermedio.
 */

/** Códec de video WebM soportado por este muxer. */
export type WebmVideoCodec = "V_VP8" | "V_VP9";

/** Cuadro comprimido entregado por `VideoEncoder` listo para escribirse en un `SimpleBlock`. */
export type WebmEncodedChunk = {
  /** Bytes crudos del cuadro codificado (VP8 o VP9). */
  data: Uint8Array;
  /** Marca de tiempo exacta del cuadro en microsegundos desde el inicio del video. */
  timestampUs: number;
  /** `true` si es un cuadro clave (*keyframe*) desde el que puede abrirse un nuevo `Cluster`. */
  isKeyFrame: boolean;
};

/** Metadatos de video requeridos para las cabeceras EBML del contenedor WebM. */
export type WebmMuxOptions = {
  width: number;
  height: number;
  codec: WebmVideoCodec;
  /** Duración total del clip en milisegundos. */
  durationMs: number;
};

// Constantes de identificadores EBML/Matroska oficiales para WebM.
const ID_EBML = [0x1a, 0x45, 0xdf, 0xa3] as const;
const ID_EBML_VERSION = [0x42, 0x86] as const;
const ID_EBML_READ_VERSION = [0x42, 0xf7] as const;
const ID_EBML_MAX_ID_LENGTH = [0x42, 0xf2] as const;
const ID_EBML_MAX_SIZE_LENGTH = [0x42, 0xf3] as const;
const ID_DOC_TYPE = [0x42, 0x82] as const;
const ID_DOC_TYPE_VERSION = [0x42, 0x87] as const;
const ID_DOC_TYPE_READ_VERSION = [0x42, 0x85] as const;

const ID_SEGMENT = [0x18, 0x53, 0x80, 0x67] as const;
const ID_INFO = [0x15, 0x49, 0xa9, 0x66] as const;
const ID_TIMECODE_SCALE = [0x2a, 0xd7, 0xb1] as const;
const ID_DURATION = [0x44, 0x89] as const;
const ID_MUXING_APP = [0x4d, 0x80] as const;
const ID_WRITING_APP = [0x57, 0x41] as const;

const ID_TRACKS = [0x16, 0x54, 0xae, 0x6b] as const;
const ID_TRACK_ENTRY = [0xae] as const;
const ID_TRACK_NUMBER = [0xd7] as const;
const ID_TRACK_UID = [0x73, 0xc5] as const;
const ID_TRACK_TYPE = [0x83] as const;
const ID_CODEC_ID = [0x86] as const;
const ID_VIDEO = [0xe0] as const;
const ID_PIXEL_WIDTH = [0xb0] as const;
const ID_PIXEL_HEIGHT = [0xba] as const;

const ID_CLUSTER = [0x1f, 0x43, 0xb6, 0x75] as const;
const ID_TIMECODE = [0xe7] as const;
const ID_SIMPLE_BLOCK = [0xa3] as const;

// Un bloque SimpleBlock guarda el desplazamiento relativo al Cluster en un entero de 16 bits con signo (-32768..32767 ms).
const MAX_CLUSTER_SPAN_MS = 30000;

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

/**
 * Codifica un tamaño EBML en formato VINT de longitud variable (1 a 8 bytes).
 * Evita los valores reservados con todos los bits en 1 (`2^(7*len) - 1`).
 */
export function encodeEbmlVintSize(size: number): Uint8Array {
  if (!Number.isFinite(size) || size < 0) {
    throw Error("El tamaño de elemento EBML debe ser un entero no negativo.");
  }
  const value = Math.floor(size);
  for (let len = 1; len <= 7; len += 1) {
    const maxVal = 2 ** (7 * len) - 2;
    if (value <= maxVal) {
      const out = new Uint8Array(len);
      let remaining = value;
      for (let i = len - 1; i >= 0; i -= 1) {
        out[i] = remaining & 0xff;
        remaining = Math.floor(remaining / 256);
      }
      out[0] |= 1 << (8 - len);
      return out;
    }
  }
  throw Error("El bloque WebM supera el tamaño máximo soportado por EBML.");
}

/** Codifica un entero sin signo en big-endian usando el mínimo número de bytes (1 a 6). */
function encodeUint(value: number): Uint8Array {
  const safe = Math.max(0, Math.floor(value));
  const bytes: number[] = [];
  let remaining = safe;
  do {
    bytes.unshift(remaining & 0xff);
    remaining = Math.floor(remaining / 256);
  } while (remaining > 0);
  return new Uint8Array(bytes);
}

/** Codifica un número de punto flotante IEEE-754 de 64 bits en big-endian. */
function encodeFloat64(value: number): Uint8Array {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setFloat64(0, value, false);
  return new Uint8Array(buf);
}

/** Envuelve un elemento EBML (`ID + VINT(tamaño) + contenido`). */
function ebmlElement(id: readonly number[], body: Uint8Array): Uint8Array {
  return concatBytes([new Uint8Array(id), encodeEbmlVintSize(body.length), body]);
}

/** Envuelve un elemento EBML con valor entero sin signo. */
function ebmlUint(id: readonly number[], value: number): Uint8Array {
  return ebmlElement(id, encodeUint(value));
}

/** Envuelve un elemento EBML con cadena ASCII/UTF-8. */
function ebmlString(id: readonly number[], text: string): Uint8Array {
  return ebmlElement(id, textEncoder.encode(text));
}

/** Construye un `SimpleBlock` de la pista de video 1 con marca relativa al `Cluster`. */
function buildSimpleBlock(chunk: WebmEncodedChunk, relativeTimeMs: number): Uint8Array {
  const clampedRel = Math.max(-32768, Math.min(32767, Math.round(relativeTimeMs)));
  const header = new Uint8Array(4);
  // 0x81 = VINT de 1 byte para la pista número 1.
  header[0] = 0x81;
  header[1] = (clampedRel >> 8) & 0xff;
  header[2] = clampedRel & 0xff;
  // Bit 7 (0x80) señala cuadro clave (`keyframe`).
  header[3] = chunk.isKeyFrame ? 0x80 : 0x00;
  return ebmlElement(ID_SIMPLE_BLOCK, concatBytes([header, chunk.data]));
}

/**
 * Construye los bytes completos de un archivo WebM válido a partir de los cuadros codificados
 * y las dimensiones del video.
 */
export function buildWebm(chunks: readonly WebmEncodedChunk[], options: WebmMuxOptions): Uint8Array {
  if (!chunks.length) {
    throw Error("Se requiere al menos un cuadro codificado para empaquetar el video WebM.");
  }
  const width = Math.max(2, Math.round(options.width));
  const height = Math.max(2, Math.round(options.height));
  const durationMs = Math.max(1, options.durationMs);

  const ebmlHeader = ebmlElement(
    ID_EBML,
    concatBytes([
      ebmlUint(ID_EBML_VERSION, 1),
      ebmlUint(ID_EBML_READ_VERSION, 1),
      ebmlUint(ID_EBML_MAX_ID_LENGTH, 4),
      ebmlUint(ID_EBML_MAX_SIZE_LENGTH, 8),
      ebmlString(ID_DOC_TYPE, "webm"),
      ebmlUint(ID_DOC_TYPE_VERSION, 2),
      ebmlUint(ID_DOC_TYPE_READ_VERSION, 2),
    ]),
  );

  const info = ebmlElement(
    ID_INFO,
    concatBytes([
      // 1 000 000 ns = 1 ms por unidad de tiempo en todos los Clusters y SimpleBlocks.
      ebmlUint(ID_TIMECODE_SCALE, 1_000_000),
      ebmlElement(ID_DURATION, encodeFloat64(durationMs)),
      ebmlString(ID_MUXING_APP, "Qroma Studio"),
      ebmlString(ID_WRITING_APP, "Qroma Studio"),
    ]),
  );

  const videoTrack = ebmlElement(
    ID_VIDEO,
    concatBytes([
      ebmlUint(ID_PIXEL_WIDTH, width),
      ebmlUint(ID_PIXEL_HEIGHT, height),
    ]),
  );

  const tracks = ebmlElement(
    ID_TRACKS,
    ebmlElement(
      ID_TRACK_ENTRY,
      concatBytes([
        ebmlUint(ID_TRACK_NUMBER, 1),
        ebmlUint(ID_TRACK_UID, 1),
        // TrackType = 1 identifica una pista de video según Matroska/WebM.
        ebmlUint(ID_TRACK_TYPE, 1),
        ebmlString(ID_CODEC_ID, options.codec),
        videoTrack,
      ]),
    ),
  );

  // Agrupa cuadros en Clusters abriendo uno nuevo en cada keyframe (después del primero) o al pasar 30 s.
  const clusters: Uint8Array[] = [];
  let clusterStartMs = Math.max(0, Math.round(chunks[0].timestampUs / 1000));
  let clusterBlocks: Uint8Array[] = [];

  const flushCluster = () => {
    if (!clusterBlocks.length) return;
    clusters.push(
      ebmlElement(
        ID_CLUSTER,
        concatBytes([ebmlUint(ID_TIMECODE, clusterStartMs), ...clusterBlocks]),
      ),
    );
    clusterBlocks = [];
  };

  for (let i = 0; i < chunks.length; i += 1) {
    const chunk = chunks[i];
    const frameMs = Math.max(0, Math.round(chunk.timestampUs / 1000));
    const span = frameMs - clusterStartMs;
    if (i > 0 && ((chunk.isKeyFrame && span >= 1000) || span > MAX_CLUSTER_SPAN_MS || span < 0)) {
      flushCluster();
      clusterStartMs = frameMs;
    }
    clusterBlocks.push(buildSimpleBlock(chunk, frameMs - clusterStartMs));
  }
  flushCluster();

  const segment = ebmlElement(ID_SEGMENT, concatBytes([info, tracks, ...clusters]));
  return concatBytes([ebmlHeader, segment]);
}
