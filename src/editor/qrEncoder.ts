/**
 * Codificador nativo de códigos QR conforme a ISO/IEC 18004 (Modo Byte UTF-8, corrección de errores nivel M).
 *
 * Soporta versiones 1 a 10 (de 21×21 a 57×57 módulos, hasta 213 bytes UTF-8) sin dependencias externas,
 * con aritmética GF(256), corrección Reed-Solomon intercalada, patrones de búsqueda/alineación/sincronización,
 * bits de formato/versión y evaluación completa de las 8 máscaras oficiales con reglas de penalización ISO.
 *
 * Es determinista y puro para garantizar exactamente la misma matriz en el lienzo, medición y exportación PNG.
 */

/** Matriz QR lista para dibujar en Canvas 2D o Konva, junto con metadatos de capacidad. */
export type QrMatrix = {
  /** Versión ISO del símbolo (1 a 10). */
  version: number;
  /** Cantidad de módulos por lado (`17 + version * 4`, de 21 a 57). */
  size: number;
  /** Grilla cuadrada de módulos (`true` = módulo oscuro, `false` = módulo claro). */
  modules: boolean[][];
  /** Cantidad de bytes UTF-8 efectivamente codificados. */
  byteLength: number;
  /** `true` si el texto original superó la capacidad máxima (213 bytes) y fue acortado en frontera UTF-8. */
  truncated: boolean;
};

/**
 * Tabla oficial ISO/IEC 18004 de capacidad y bloques Reed-Solomon para nivel de corrección M (15 %),
 * versiones 1 a 10:
 * - `ecPerBlock`: codewords de corrección por bloque.
 * - `g1Blocks` / `g1Data`: cantidad de bloques del grupo 1 y sus codewords de datos.
 * - `g2Blocks` / `g2Data`: cantidad de bloques del grupo 2 y sus codewords de datos.
 * - `align`: centros de patrones de alineación 5×5 (vacío en versión 1).
 * - `remBits`: bits de resto al final de la secuencia intercalada.
 */
type VersionSpec = {
  version: number;
  ecPerBlock: number;
  g1Blocks: number;
  g1Data: number;
  g2Blocks: number;
  g2Data: number;
  align: readonly number[];
  remBits: number;
};

const VERSION_SPECS_M: readonly VersionSpec[] = [
  { version: 1, ecPerBlock: 10, g1Blocks: 1, g1Data: 16, g2Blocks: 0, g2Data: 0, align: [], remBits: 0 },
  { version: 2, ecPerBlock: 16, g1Blocks: 1, g1Data: 28, g2Blocks: 0, g2Data: 0, align: [6, 18], remBits: 7 },
  { version: 3, ecPerBlock: 26, g1Blocks: 1, g1Data: 44, g2Blocks: 0, g2Data: 0, align: [6, 22], remBits: 7 },
  { version: 4, ecPerBlock: 18, g1Blocks: 2, g1Data: 32, g2Blocks: 0, g2Data: 0, align: [6, 26], remBits: 7 },
  { version: 5, ecPerBlock: 24, g1Blocks: 2, g1Data: 43, g2Blocks: 0, g2Data: 0, align: [6, 30], remBits: 7 },
  { version: 6, ecPerBlock: 16, g1Blocks: 4, g1Data: 27, g2Blocks: 0, g2Data: 0, align: [6, 34], remBits: 7 },
  { version: 7, ecPerBlock: 18, g1Blocks: 4, g1Data: 31, g2Blocks: 0, g2Data: 0, align: [6, 22, 38], remBits: 0 },
  { version: 8, ecPerBlock: 22, g1Blocks: 2, g1Data: 38, g2Blocks: 2, g2Data: 39, align: [6, 24, 42], remBits: 0 },
  { version: 9, ecPerBlock: 22, g1Blocks: 3, g1Data: 36, g2Blocks: 2, g2Data: 37, align: [6, 26, 46], remBits: 0 },
  { version: 10, ecPerBlock: 26, g1Blocks: 4, g1Data: 43, g2Blocks: 1, g2Data: 44, align: [6, 28, 50], remBits: 0 },
];

/** Máximo de bytes UTF-8 admitidos en versión 10, nivel de corrección M (216 codewords - 3 de cabecera/fin). */
export const QR_MAX_BYTES = 213;

// Tablas exponencial y logarítmica precalculadas en el campo de Galois GF(256) con polinomio primitivo 0x11d.
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let value = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = value;
    GF_LOG[value] = i;
    value <<= 1;
    if (value & 0x100) value ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
}

/** Multiplica dos elementos en el campo finito GF(256). */
function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

/** Construye el polinomio generador de Reed-Solomon de grado `degree` en GF(256). */
function reedSolomonGenerator(degree: number): Uint8Array {
  let poly: Uint8Array = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

/** Calcula los `ecCount` codewords de corrección de errores Reed-Solomon para un bloque de datos. */
function reedSolomonRemainder(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = reedSolomonGenerator(ecCount);
  const remainder = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ remainder[0];
    // Desplaza el registro hacia la izquierda y suma el múltiplo del polinomio generador.
    for (let j = 0; j < ecCount - 1; j += 1) {
      remainder[j] = remainder[j + 1] ^ gfMul(gen[j + 1], factor);
    }
    remainder[ecCount - 1] = gfMul(gen[ecCount], factor);
  }
  return remainder;
}

/** Codifica texto en UTF-8 acotándolo a `QR_MAX_BYTES` sin partir secuencias multibyte por la mitad. */
function utf8BytesBounded(text: string): { bytes: Uint8Array; truncated: boolean } {
  const encoder = new TextEncoder();
  const full = encoder.encode(text);
  if (full.length <= QR_MAX_BYTES) return { bytes: full, truncated: false };
  // Retrocede si el corte cae dentro de bytes de continuación UTF-8 (10xxxxxx).
  let end = QR_MAX_BYTES;
  while (end > 0 && (full[end] & 0xc0) === 0x80) end -= 1;
  return { bytes: full.slice(0, end), truncated: true };
}

/** Elige la versión QR más pequeña (1 a 10) capaz de alojar `byteCount` bytes en modo Byte nivel M. */
function selectVersionSpec(byteCount: number): VersionSpec {
  for (const spec of VERSION_SPECS_M) {
    const totalDataCodewords = spec.g1Blocks * spec.g1Data + spec.g2Blocks * spec.g2Data;
    // Versiones 1–9 usan 8 bits para el contador de longitud en modo Byte; versión 10 usa 16 bits.
    const countBits = spec.version <= 9 ? 8 : 16;
    const overheadBits = 4 + countBits; // 4 bits de indicador de modo Byte (0100) + longitud.
    const capacityBytes = Math.floor((totalDataCodewords * 8 - overheadBits) / 8);
    if (byteCount <= capacityBytes) return spec;
  }
  return VERSION_SPECS_M[VERSION_SPECS_M.length - 1];
}

/** Empaqueta los bytes de entrada en los codewords de datos y añade los bytes de relleno ISO (`0xEC`, `0x11`). */
function buildDataCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const totalData = spec.g1Blocks * spec.g1Data + spec.g2Blocks * spec.g2Data;
  const bits: number[] = [];
  const pushBits = (value: number, length: number) => {
    for (let bit = length - 1; bit >= 0; bit -= 1) {
      bits.push((value >>> bit) & 1);
    }
  };
  // Indicador de modo Byte = 0100.
  pushBits(0b0100, 4);
  pushBits(bytes.length, spec.version <= 9 ? 8 : 16);
  for (const byte of bytes) pushBits(byte, 8);
  // Terminador de hasta 4 ceros sin rebasar la capacidad de bits.
  const maxBits = totalData * 8;
  const term = Math.min(4, maxBits - bits.length);
  pushBits(0, term);
  // Alinea a frontera de byte con ceros.
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = new Uint8Array(totalData);
  const usedBytes = bits.length / 8;
  for (let i = 0; i < usedBytes; i += 1) {
    let byte = 0;
    for (let b = 0; b < 8; b += 1) byte = (byte << 1) | bits[i * 8 + b];
    codewords[i] = byte;
  }
  // Rellena el resto alternando los patrones oficiales 0xEC y 0x11.
  const padBytes = [0xec, 0x11];
  for (let i = usedBytes; i < totalData; i += 1) {
    codewords[i] = padBytes[(i - usedBytes) % 2];
  }
  return codewords;
}

/** Divide los datos en bloques según `spec`, calcula Reed-Solomon por bloque e intercala el flujo final de bits. */
function buildInterleavedBits(data: Uint8Array, spec: VersionSpec): number[] {
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let i = 0; i < spec.g1Blocks; i += 1) {
    const block = data.slice(offset, offset + spec.g1Data);
    offset += spec.g1Data;
    dataBlocks.push(block);
    ecBlocks.push(reedSolomonRemainder(block, spec.ecPerBlock));
  }
  for (let i = 0; i < spec.g2Blocks; i += 1) {
    const block = data.slice(offset, offset + spec.g2Data);
    offset += spec.g2Data;
    dataBlocks.push(block);
    ecBlocks.push(reedSolomonRemainder(block, spec.ecPerBlock));
  }

  const bits: number[] = [];
  const pushByte = (byte: number) => {
    for (let b = 7; b >= 0; b -= 1) bits.push((byte >>> b) & 1);
  };
  const maxDataLen = Math.max(spec.g1Data, spec.g2Data);
  for (let i = 0; i < maxDataLen; i += 1) {
    for (const block of dataBlocks) {
      if (i < block.length) pushByte(block[i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (const block of ecBlocks) pushByte(block[i]);
  }
  for (let i = 0; i < spec.remBits; i += 1) bits.push(0);
  return bits;
}

/** Calcula los 15 bits BCH(15,5) con máscara `0x5412` para el nivel de corrección M (indicador `00`) y `mask` (0..7). */
function formatInfoBits(mask: number): number {
  const data = (0b00 << 3) | (mask & 0x7);
  let rem = data << 10;
  for (let bit = 14; bit >= 10; bit -= 1) {
    if ((rem >>> bit) & 1) rem ^= 0x537 << (bit - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

/** Calcula los 18 bits Golay(18,6) de información de versión para símbolos de versión 7 a 10. */
function versionInfoBits(version: number): number {
  let rem = version << 12;
  for (let bit = 17; bit >= 12; bit -= 1) {
    if ((rem >>> bit) & 1) rem ^= 0x1f25 << (bit - 12);
  }
  return (version << 12) | rem;
}

/** Evalúa si la posición `(row, col)` invierte su bit bajo la máscara oficial `mask` (0..7). */
function maskBit(mask: number, row: number, col: number): boolean {
  switch (mask) {
    case 0: return (row + col) % 2 === 0;
    case 1: return row % 2 === 0;
    case 2: return col % 3 === 0;
    case 3: return (row + col) % 3 === 0;
    case 4: return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5: return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6: return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    default: return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
  }
}

/** Construye la plantilla base de módulos funcionales y el mapa de celdas reservadas para `spec`. */
function createFunctionGrid(spec: VersionSpec) {
  const size = 17 + spec.version * 4;
  const modules = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const reserved = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const setFunction = (r: number, c: number, dark: boolean) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    modules[r][c] = dark;
    reserved[r][c] = true;
  };

  // Dibuja un patrón de búsqueda 7×7 junto con su separador claro de 1 módulo alrededor.
  const placeFinder = (top: number, left: number) => {
    for (let dy = -1; dy <= 7; dy += 1) {
      for (let dx = -1; dx <= 7; dx += 1) {
        const r = top + dy;
        const c = left + dx;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const inOuter = dy >= 0 && dy <= 6 && dx >= 0 && dx <= 6;
        const onBorder = dy === 0 || dy === 6 || dx === 0 || dx === 6;
        const inCore = dy >= 2 && dy <= 4 && dx >= 2 && dx <= 4;
        setFunction(r, c, inOuter && (onBorder || inCore));
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Patrones de alineación 5×5 (versiones 2 a 10), omitiendo los que coinciden con las 3 esquinas de búsqueda.
  for (const rCenter of spec.align) {
    for (const cCenter of spec.align) {
      if (reserved[rCenter][cCenter]) continue;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          const dist = Math.max(Math.abs(dx), Math.abs(dy));
          setFunction(rCenter + dy, cCenter + dx, dist !== 1);
        }
      }
    }
  }

  // Líneas alternantes de sincronización (timing patterns) en fila 6 y columna 6.
  for (let i = 8; i < size - 8; i += 1) {
    if (!reserved[6][i]) setFunction(6, i, i % 2 === 0);
    if (!reserved[i][6]) setFunction(i, 6, i % 2 === 0);
  }

  // Reserva las dos copias de información de formato (se escriben al evaluar cada máscara) y el módulo oscuro fijo.
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i += 1) {
    reserved[8][size - 1 - i] = true;
    reserved[size - 1 - i][8] = true;
  }
  setFunction(size - 8, 8, true);

  // En versiones 7 a 10 escribe los dos bloques de 6×3 bits de información de versión.
  if (spec.version >= 7) {
    const vBits = versionInfoBits(spec.version);
    for (let i = 0; i < 18; i += 1) {
      const dark = ((vBits >>> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setFunction(a, b, dark);
      setFunction(b, a, dark);
    }
  }

  return { size, modules, reserved };
}

/** Escribe los 15 bits de formato en ambas copias alrededor de los patrones de búsqueda. */
function writeFormatBits(modules: boolean[][], mask: number) {
  const size = modules.length;
  const bits = formatInfoBits(mask);
  const bitAt = (index: number) => ((bits >>> index) & 1) === 1;

  // Copia 1: alrededor de la esquina superior izquierda.
  for (let i = 0; i <= 5; i += 1) modules[8][i] = bitAt(14 - i);
  modules[8][7] = bitAt(8);
  modules[8][8] = bitAt(7);
  modules[7][8] = bitAt(6);
  for (let i = 0; i <= 5; i += 1) modules[5 - i][8] = bitAt(5 - i);

  // Copia 2: franja inferior izquierda y franja superior derecha.
  for (let i = 0; i < 7; i += 1) modules[size - 1 - i][8] = bitAt(14 - i);
  for (let i = 0; i < 8; i += 1) modules[8][size - 8 + i] = bitAt(7 - i);
}

/** Coloca los bits intercalados en zigzag de derecha a izquierda aplicando la máscara `mask`. */
function placeDataWithMask(
  baseModules: boolean[][],
  reserved: boolean[][],
  dataBits: readonly number[],
  mask: number,
): boolean[][] {
  const size = baseModules.length;
  const modules = baseModules.map((row) => [...row]);
  let bitIndex = 0;
  let upward = true;

  for (let rightCol = size - 1; rightCol >= 1; rightCol -= 2) {
    // La columna 6 está reservada por el patrón de sincronización vertical y se salta.
    if (rightCol === 6) rightCol = 5;
    for (let step = 0; step < size; step += 1) {
      const row = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const col = rightCol - dx;
        if (reserved[row][col]) continue;
        const bit = bitIndex < dataBits.length ? dataBits[bitIndex] === 1 : false;
        bitIndex += 1;
        modules[row][col] = maskBit(mask, row, col) ? !bit : bit;
      }
    }
    upward = !upward;
  }

  writeFormatBits(modules, mask);
  return modules;
}

/** Calcula la penalización ISO/IEC 18004 (reglas N1–N4) para elegir la máscara con mejor lectura óptica. */
function maskPenaltyScore(modules: boolean[][]): number {
  const size = modules.length;
  let score = 0;

  // Regla N1: rachas de 5 o más módulos iguales seguidos en filas y columnas.
  const scoreLine = (getter: (i: number) => boolean) => {
    let runColor = getter(0);
    let runLen = 1;
    for (let i = 1; i < size; i += 1) {
      const current = getter(i);
      if (current === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runColor = current;
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  };
  for (let r = 0; r < size; r += 1) scoreLine((c) => modules[r][c]);
  for (let c = 0; c < size; c += 1) scoreLine((r) => modules[r][c]);

  // Regla N2: bloques 2×2 del mismo color (+3 puntos cada uno).
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const v = modules[r][c];
      if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
        score += 3;
      }
    }
  }

  // Regla N3: patrones falsos tipo búsqueda `1011101` precedidos o seguidos por 4 claros (+40 puntos).
  const checkFinderLike = (getter: (i: number) => boolean) => {
    for (let i = 0; i <= size - 11; i += 1) {
      const p1 = getter(i) && !getter(i + 1) && getter(i + 2) && getter(i + 3) && getter(i + 4)
        && !getter(i + 5) && getter(i + 6)
        && !getter(i + 7) && !getter(i + 8) && !getter(i + 9) && !getter(i + 10);
      const p2 = !getter(i) && !getter(i + 1) && !getter(i + 2) && !getter(i + 3)
        && getter(i + 4) && !getter(i + 5) && getter(i + 6) && getter(i + 7) && getter(i + 8)
        && !getter(i + 9) && getter(i + 10);
      if (p1 || p2) score += 40;
    }
  };
  for (let r = 0; r < size; r += 1) checkFinderLike((c) => modules[r][c]);
  for (let c = 0; c < size; c += 1) checkFinderLike((r) => modules[r][c]);

  // Regla N4: desviación del balance 50 % oscuros / 50 % claros (+10 puntos por cada paso de 5 %).
  let darkCount = 0;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (modules[r][c]) darkCount += 1;
    }
  }
  const percent = (darkCount * 100) / (size * size);
  const k = Math.floor(Math.abs(percent - 50) / 5);
  score += k * 10;

  return score;
}

/**
 * Codifica cualquier texto o URL en una matriz QR válida ISO/IEC 18004 (nivel M, versiones 1 a 10).
 * Si `text` llega vacío, codifica la URL por defecto de Qroma para que la capa siempre dibuje un símbolo escaneable.
 */
export function encodeQrMatrix(text: string): QrMatrix {
  const payload = text.trim() || "https://qroma.studio";
  const { bytes, truncated } = utf8BytesBounded(payload);
  const spec = selectVersionSpec(bytes.length);
  const dataCodewords = buildDataCodewords(bytes, spec);
  const interleavedBits = buildInterleavedBits(dataCodewords, spec);
  const { size, modules: baseModules, reserved } = createFunctionGrid(spec);

  let bestModules: boolean[][] | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = placeDataWithMask(baseModules, reserved, interleavedBits, mask);
    const score = maskPenaltyScore(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestModules = candidate;
    }
  }

  return {
    version: spec.version,
    size,
    modules: bestModules!,
    byteLength: bytes.length,
    truncated,
  };
}
