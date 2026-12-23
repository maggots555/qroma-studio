/**
 * Decodificador puro ISO/IEC 18004 (versiones 1 a 10, niveles M y H, modo bytes UTF-8)
 * usado únicamente en pruebas para verificar sin binarios externos que las matrices QR
 * de Qroma (incluyendo módulos ocultos por una ventana de logo) se recuperan de verdad
 * mediante corrección de errores Reed-Solomon.
 */

import {
  VERSION_SPECS_H,
  VERSION_SPECS_M,
  type QrErrorCorrectionLevel,
  type VersionSpec,
} from "../../src/editor/qrVersionSpecs";

/** Resultado devuelto al decodificar una matriz QR con el decodificador de pruebas. */
export type DecodedQrResult = {
  /** Texto UTF-8 recuperado tras aplicar corrección de errores y desempaquetar el modo byte. */
  text: string;
  /** Versión ISO inferida por el tamaño de la matriz (`(size - 17) / 4`). */
  version: number;
  /** Nivel de corrección leído del encabezado BCH de formato (`"M"` o `"H"`). */
  ecLevel: QrErrorCorrectionLevel;
  /** Índice de máscara leído del encabezado BCH de formato (0..7). */
  mask: number;
  /** Total de bytes dañados reconstruidos exitosamente por Reed-Solomon. */
  correctedCodewords: number;
};

// Tablas exponencial y logarítmica en GF(256) con el polinomio primitivo 0x11d de QR.
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let value = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = value;
    GF_LOG[value] = i;
    value <<= 1;
    if (value & 0x100) value ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255];
})();

/** Multiplica dos elementos en GF(256). */
function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

/** Divide dos elementos en GF(256) (`b !== 0`). */
function gfDiv(a: number, b: number): number {
  if (a === 0) return 0;
  return GF_EXP[GF_LOG[a] + 255 - GF_LOG[b]];
}

/** Evalúa un polinomio con coeficientes ascendentes (`p[0]` es término constante) en `x`. */
function polyEvalAsc(poly: readonly number[], x: number): number {
  let acc = 0;
  for (let i = poly.length - 1; i >= 0; i -= 1) {
    acc = gfMul(acc, x) ^ poly[i];
  }
  return acc;
}

/** Calcula los 15 bits oficiales BCH(15, 5) enmascarados con `0x5412` para `(ecLevel, mask)`. */
function expectedFormatBits(ecLevel: QrErrorCorrectionLevel, mask: number): number {
  const ecBits = ecLevel === "H" ? 0b10 : 0b00;
  const data = (ecBits << 3) | (mask & 0b111);
  let rem = data << 10;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

/** Cuenta bits distintos entre dos enteros de 15 bits. */
function hammingDistance(a: number, b: number): number {
  let x = a ^ b;
  let dist = 0;
  while (x) {
    dist += x & 1;
    x >>>= 1;
  }
  return dist;
}

/** Lee ambas copias de información de formato y resuelve `(ecLevel, mask)` por mínima distancia Hamming. */
function readFormatInfo(modules: readonly (readonly boolean[])[]): { ecLevel: QrErrorCorrectionLevel; mask: number } {
  const size = modules.length;
  const bit = (r: number, c: number) => (modules[r][c] ? 1 : 0);

  let copy1 = 0;
  for (let i = 0; i <= 5; i += 1) copy1 = (copy1 << 1) | bit(8, i);
  copy1 = (copy1 << 1) | bit(8, 7);
  copy1 = (copy1 << 1) | bit(8, 8);
  copy1 = (copy1 << 1) | bit(7, 8);
  for (let i = 5; i >= 0; i -= 1) copy1 = (copy1 << 1) | bit(i, 8);

  let copy2 = 0;
  for (let i = 0; i < 7; i += 1) copy2 = (copy2 << 1) | bit(size - 1 - i, 8);
  for (let i = 0; i < 8; i += 1) copy2 = (copy2 << 1) | bit(8, size - 8 + i);

  let best: { ecLevel: QrErrorCorrectionLevel; mask: number; dist: number } | null = null;
  for (const ecLevel of ["M", "H"] as const) {
    for (let mask = 0; mask < 8; mask += 1) {
      const target = expectedFormatBits(ecLevel, mask);
      const dist = Math.min(hammingDistance(copy1, target), hammingDistance(copy2, target));
      if (!best || dist < best.dist) best = { ecLevel, mask, dist };
    }
  }
  if (!best || best.dist > 3) {
    throw new Error("No se pudo leer la información de formato ISO/IEC 18004 del código QR.");
  }
  return { ecLevel: best.ecLevel, mask: best.mask };
}

/** Evalúa si `(row, col)` se invierte bajo la máscara ISO `mask` (0..7). */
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

/** Construye la máscara booleana de celdas funcionales/reservadas para la versión indicada. */
function buildReservedMap(spec: VersionSpec): boolean[][] {
  const size = 17 + spec.version * 4;
  const reserved = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const mark = (r: number, c: number) => {
    if (r >= 0 && c >= 0 && r < size && c < size) reserved[r][c] = true;
  };

  // Tres patrones de búsqueda 7×7 más separador de 1 módulo.
  for (const [top, left] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
    for (let dy = -1; dy <= 7; dy += 1) {
      for (let dx = -1; dx <= 7; dx += 1) mark(top + dy, left + dx);
    }
  }
  // Patrones de alineación 5×5 (versiones 2..10).
  for (const rCenter of spec.align) {
    for (const cCenter of spec.align) {
      if (reserved[rCenter][cCenter]) continue;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) mark(rCenter + dy, cCenter + dx);
      }
    }
  }
  // Patrones de sincronización (fila y columna 6) e información de formato.
  for (let i = 0; i < size; i += 1) {
    mark(6, i);
    mark(i, 6);
  }
  for (let i = 0; i <= 8; i += 1) {
    mark(8, i);
    mark(i, 8);
  }
  for (let i = 0; i < 8; i += 1) {
    mark(8, size - 1 - i);
    mark(size - 1 - i, 8);
  }
  // Bloques de información de versión 6×3 (versiones 7..10).
  if (spec.version >= 7) {
    for (let i = 0; i < 18; i += 1) {
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      mark(a, b);
      mark(b, a);
    }
  }
  return reserved;
}

/** Extrae los codewords en orden zigzag estándar quitando la máscara aplicada. */
function readRawCodewords(modules: readonly (readonly boolean[])[], spec: VersionSpec, mask: number): number[] {
  const size = modules.length;
  const reserved = buildReservedMap(spec);
  const bits: number[] = [];
  let upward = true;

  for (let rightCol = size - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) rightCol = 5;
    for (let step = 0; step < size; step += 1) {
      const row = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const col = rightCol - dx;
        if (reserved[row][col]) continue;
        const raw = modules[row][col];
        bits.push((maskBit(mask, row, col) ? !raw : raw) ? 1 : 0);
      }
    }
    upward = !upward;
  }

  const codewords: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    let byte = 0;
    for (let b = 0; b < 8; b += 1) byte = (byte << 1) | bits[i + b];
    codewords.push(byte);
  }
  return codewords;
}

/** Corrige errores de un bloque Reed-Solomon usando Berlekamp-Massey, búsqueda Chien y Magnitudes Forney. */
function rsCorrectBlock(block: number[], ecCount: number): { data: number[]; errors: number } {
  const n = block.length;
  // Evalúa síndromes S_i = R(α^i); si todos son cero el bloque no tiene errores.
  const syndromes = new Array<number>(ecCount).fill(0);
  let hasError = false;
  for (let i = 0; i < ecCount; i += 1) {
    let acc = 0;
    const root = GF_EXP[i];
    for (let j = 0; j < n; j += 1) acc = gfMul(acc, root) ^ block[j];
    syndromes[i] = acc;
    if (acc !== 0) hasError = true;
  }
  if (!hasError) return { data: block.slice(0, n - ecCount), errors: 0 };

  // Algoritmo de Berlekamp-Massey para encontrar el polinomio localizador de errores Λ(x).
  let lambda = [1];
  let prev = [1];
  let L = 0;
  let m = 1;
  let b = 1;
  for (let i = 0; i < ecCount; i += 1) {
    let discrepancy = syndromes[i];
    for (let j = 1; j <= L; j += 1) {
      discrepancy ^= gfMul(lambda[j] ?? 0, syndromes[i - j]);
    }
    if (discrepancy === 0) {
      m += 1;
    } else {
      const factor = gfDiv(discrepancy, b);
      const nextLen = Math.max(lambda.length, prev.length + m);
      const temp = [...lambda];
      const next = new Array<number>(nextLen).fill(0);
      for (let j = 0; j < lambda.length; j += 1) next[j] = lambda[j];
      for (let j = 0; j < prev.length; j += 1) next[j + m] ^= gfMul(factor, prev[j]);
      lambda = next;
      if (2 * L <= i) {
        L = i + 1 - L;
        prev = temp;
        b = discrepancy;
        m = 1;
      } else {
        m += 1;
      }
    }
  }
  while (lambda.length > 1 && lambda[lambda.length - 1] === 0) lambda.pop();
  const errorCount = lambda.length - 1;
  if (errorCount > Math.floor(ecCount / 2)) {
    throw new Error(`El bloque Reed-Solomon excede la capacidad de corrección (${errorCount} > ${Math.floor(ecCount / 2)}).`);
  }

  // Búsqueda Chien de las posiciones dañadas (pos = 0 es el último byte del bloque).
  const errorPositions: number[] = [];
  for (let pos = 0; pos < n; pos += 1) {
    const xInv = GF_EXP[(255 - pos) % 255];
    if (polyEvalAsc(lambda, xInv) === 0) errorPositions.push(pos);
  }
  if (errorPositions.length !== errorCount) {
    throw new Error("Falló la localización de errores Reed-Solomon.");
  }

  // Polinomio evaluador Ω(x) = S(x)·Λ(x) mod x^ecCount.
  const omega = new Array<number>(ecCount).fill(0);
  for (let i = 0; i < ecCount; i += 1) {
    for (let j = 0; j < lambda.length && i + j < ecCount; j += 1) {
      omega[i + j] ^= gfMul(syndromes[i], lambda[j]);
    }
  }
  // Derivada formal Λ'(x) en GF(256) (solo sobreviven los términos de grado impar).
  const lambdaDeriv = new Array<number>(Math.max(1, lambda.length - 1)).fill(0);
  for (let j = 1; j < lambda.length; j += 2) lambdaDeriv[j - 1] = lambda[j];

  // Aplica magnitudes de Forney y verifica que todos los síndromes vuelvan a cero.
  const corrected = [...block];
  for (const pos of errorPositions) {
    const x = GF_EXP[pos % 255];
    const xInv = GF_EXP[(255 - pos) % 255];
    const num = gfMul(x, polyEvalAsc(omega, xInv));
    const den = polyEvalAsc(lambdaDeriv, xInv);
    if (den === 0) throw new Error("Derivada nula al calcular magnitud de error Forney.");
    corrected[n - 1 - pos] ^= gfDiv(num, den);
  }
  for (let i = 0; i < ecCount; i += 1) {
    let check = 0;
    const root = GF_EXP[i];
    for (let j = 0; j < n; j += 1) check = gfMul(check, root) ^ corrected[j];
    if (check !== 0) throw new Error("La corrección Reed-Solomon no anuló todos los síndromes.");
  }
  return { data: corrected.slice(0, n - ecCount), errors: errorCount };
}

/**
 * Decodifica una matriz booleana QR (true = oscuro, false = claro) usando corrección real
 * Reed-Solomon y devuelve el texto UTF-8 original junto con la telemetría de recuperación.
 */
export function decodeQrMatrix(modules: readonly (readonly boolean[])[]): DecodedQrResult {
  const size = modules.length;
  const version = (size - 17) / 4;
  if (!Number.isInteger(version) || version < 1 || version > 10) {
    throw new Error(`Tamaño de matriz QR no soportado: ${size}×${size}.`);
  }
  const { ecLevel, mask } = readFormatInfo(modules);
  const spec = (ecLevel === "H" ? VERSION_SPECS_H : VERSION_SPECS_M)[version - 1];
  const raw = readRawCodewords(modules, spec, mask);

  const totalBlocks = spec.g1Blocks + spec.g2Blocks;
  const dataBlocks: number[][] = [];
  const ecBlocks: number[][] = [];
  for (let b = 0; b < totalBlocks; b += 1) {
    dataBlocks.push([]);
    ecBlocks.push([]);
  }

  let cursor = 0;
  const maxData = spec.g2Blocks > 0 ? spec.g2Data : spec.g1Data;
  for (let i = 0; i < maxData; i += 1) {
    for (let b = 0; b < totalBlocks; b += 1) {
      const cap = b < spec.g1Blocks ? spec.g1Data : spec.g2Data;
      if (i < cap) dataBlocks[b].push(raw[cursor++]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (let b = 0; b < totalBlocks; b += 1) {
      ecBlocks[b].push(raw[cursor++]);
    }
  }

  const streamBytes: number[] = [];
  let correctedCodewords = 0;
  for (let b = 0; b < totalBlocks; b += 1) {
    const { data, errors } = rsCorrectBlock([...dataBlocks[b], ...ecBlocks[b]], spec.ecPerBlock);
    streamBytes.push(...data);
    correctedCodewords += errors;
  }

  // Extrae el modo byte (0100) y la longitud (8 bits en versiones 1..9, 16 bits en versión 10).
  const readBits = (offset: number, count: number) => {
    let val = 0;
    for (let i = 0; i < count; i += 1) {
      const pos = offset + i;
      const byte = streamBytes[Math.floor(pos / 8)] ?? 0;
      const bit = (byte >>> (7 - (pos % 8))) & 1;
      val = (val << 1) | bit;
    }
    return val;
  };
  const mode = readBits(0, 4);
  if (mode !== 0b0100) throw new Error(`Modo QR inesperado: ${mode.toString(2)} (se esperaba byte 0100).`);
  const lenBits = version >= 10 ? 16 : 8;
  const length = readBits(4, lenBits);
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i += 1) bytes[i] = readBits(4 + lenBits + i * 8, 8);

  return {
    text: new TextDecoder().decode(bytes),
    version,
    ecLevel,
    mask,
    correctedCodewords,
  };
}
