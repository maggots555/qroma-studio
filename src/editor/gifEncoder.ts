/**
 * Codificador GIF89a puro en TypeScript con paleta cuantizada por *median-cut* (256 colores),
 * tabla de búsqueda rápida RGB555, compresión LZW estándar de 8..12 bits y recorte automático
 * del rectángulo modificado por cuadro para mantener archivos ligeros y fieles al color de marca.
 */

/** Cuadro RGBA de entrada listo para empaquetarse en el GIF animado. */
export type GifFrameInput = {
  /** Píxeles en orden RGBA (`width * height * 4`), ya compuestos sobre fondo opaco. */
  rgba: Uint8ClampedArray;
  /** Duración de este cuadro en milisegundos (se redondea a centésimas de segundo, mínimo 20 ms). */
  delayMs: number;
};

/** Opciones de empaquetado GIF89a. */
export type GifEncodeOptions = {
  width: number;
  height: number;
  /** Número de repeticiones (`0` = bucle infinito, recomendado para redes y vista previa). */
  loopCount?: number;
};

type ColorBucket = {
  colors: number[];
  rMin: number;
  rMax: number;
  gMin: number;
  gMax: number;
  bMin: number;
  bMax: number;
};

/** Construye un cubo RGB555 con sus límites mínimo y máximo en cada canal. */
function makeBucket(colors: number[]): ColorBucket {
  let rMin = 31;
  let rMax = 0;
  let gMin = 31;
  let gMax = 0;
  let bMin = 31;
  let bMax = 0;
  for (const key of colors) {
    const r = (key >> 10) & 31;
    const g = (key >> 5) & 31;
    const b = key & 31;
    if (r < rMin) rMin = r;
    if (r > rMax) rMax = r;
    if (g < gMin) gMin = g;
    if (g > gMax) gMax = g;
    if (b < bMin) bMin = b;
    if (b > bMax) bMax = b;
  }
  return { colors, rMin, rMax, gMin, gMax, bMin, bMax };
}

/**
 * Genera una paleta global de 256 colores mediante *median-cut* sobre un histograma RGB555
 * muestreado a partir de cuadros clave (inicio, medio y final) para conservar colores de marca.
 */
function buildMedianCutPalette(
  frames: readonly GifFrameInput[],
  pixelCount: number,
): { palette: Uint8Array; colorCount: number } {
  const counts = new Uint32Array(32768);
  // Toma hasta 4 cuadros representativos (incluyendo siempre primero y último) para cubrir todo el clip.
  const sampleIndexes = new Set<number>([
    0,
    Math.floor((frames.length - 1) / 3),
    Math.floor(((frames.length - 1) * 2) / 3),
    frames.length - 1,
  ]);
  // Muestrea con paso adaptable para que incluso lienzos grandes se cuantizen en pocos milisegundos.
  const stride = Math.max(1, Math.floor(pixelCount / 60000));
  for (const idx of sampleIndexes) {
    const rgba = frames[idx].rgba;
    for (let p = 0; p < pixelCount; p += stride) {
      const o = p * 4;
      const key = ((rgba[o] >> 3) << 10) | ((rgba[o + 1] >> 3) << 5) | (rgba[o + 2] >> 3);
      counts[key] += 1;
    }
  }

  const uniqueColors: number[] = [];
  for (let key = 0; key < 32768; key += 1) {
    if (counts[key] > 0) uniqueColors.push(key);
  }
  if (!uniqueColors.length) uniqueColors.push(0);

  const buckets: ColorBucket[] = [makeBucket(uniqueColors)];
  while (buckets.length < 256) {
    // Divide siempre el cubo con mayor rango de color y al menos 2 colores distintos.
    let bestIdx = -1;
    let bestSpan = -1;
    for (let i = 0; i < buckets.length; i += 1) {
      const b = buckets[i];
      if (b.colors.length < 2) continue;
      const span = Math.max(b.rMax - b.rMin, b.gMax - b.gMin, b.bMax - b.bMin);
      if (span > bestSpan) {
        bestSpan = span;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;

    const bucket = buckets.splice(bestIdx, 1)[0];
    const rSpan = bucket.rMax - bucket.rMin;
    const gSpan = bucket.gMax - bucket.gMin;
    const bSpan = bucket.bMax - bucket.bMin;
    const shift = rSpan >= gSpan && rSpan >= bSpan ? 10 : gSpan >= bSpan ? 5 : 0;

    bucket.colors.sort((a, b) => ((a >> shift) & 31) - ((b >> shift) & 31));
    let totalWeight = 0;
    for (const c of bucket.colors) totalWeight += counts[c];
    let acc = 0;
    let split = 1;
    for (let i = 0; i < bucket.colors.length - 1; i += 1) {
      acc += counts[bucket.colors[i]];
      if (acc >= totalWeight / 2) {
        split = i + 1;
        break;
      }
    }
    buckets.push(makeBucket(bucket.colors.slice(0, split)), makeBucket(bucket.colors.slice(split)));
  }

  // Rellena los 256 × 3 bytes de la tabla global promediando ponderadamente cada cubo.
  const palette = new Uint8Array(256 * 3);
  for (let i = 0; i < buckets.length && i < 256; i += 1) {
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let weight = 0;
    for (const key of buckets[i].colors) {
      const w = counts[key] || 1;
      const r5 = (key >> 10) & 31;
      const g5 = (key >> 5) & 31;
      const b5 = key & 31;
      // Expande 5 bits (0..31) a 8 bits completos (0..255) para conservar blancos puros (#ffffff).
      rSum += ((r5 << 3) | (r5 >> 2)) * w;
      gSum += ((g5 << 3) | (g5 >> 2)) * w;
      bSum += ((b5 << 3) | (b5 >> 2)) * w;
      weight += w;
    }
    palette[i * 3] = Math.round(rSum / weight);
    palette[i * 3 + 1] = Math.round(gSum / weight);
    palette[i * 3 + 2] = Math.round(bSum / weight);
  }
  return { palette, colorCount: Math.min(256, buckets.length) };
}

/**
 * Busca el índice de paleta más cercano a una clave RGB555 usando caché perezosa (`0xffff` = no calculado).
 * Así solo evalúa los colores realmente presentes en el diseño en vez de las 32 768 combinaciones posibles.
 */
function resolveRgb555Color(
  key: number,
  cache: Uint16Array,
  palette: Uint8Array,
  colorCount: number,
): number {
  const cached = cache[key];
  if (cached !== 0xffff) return cached;
  const r5 = (key >> 10) & 31;
  const g5 = (key >> 5) & 31;
  const b5 = key & 31;
  const r = (r5 << 3) | (r5 >> 2);
  const g = (g5 << 3) | (g5 >> 2);
  const b = (b5 << 3) | (b5 >> 2);
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < colorCount; i += 1) {
    const dr = r - palette[i * 3];
    const dg = g - palette[i * 3 + 1];
    const db = b - palette[i * 3 + 2];
    // Ponderación perceptual ligera (verde más sensible al ojo humano).
    const dist = dr * dr * 2 + dg * dg * 4 + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
      if (dist === 0) break;
    }
  }
  cache[key] = bestIdx;
  return bestIdx;
}

/** Convierte un cuadro RGBA a índices de paleta `0..255` llenando la caché RGB555 bajo demanda. */
function indexFrame(
  rgba: Uint8ClampedArray,
  cache: Uint16Array,
  palette: Uint8Array,
  colorCount: number,
  pixelCount: number,
): Uint8Array {
  const indexed = new Uint8Array(pixelCount);
  for (let p = 0; p < pixelCount; p += 1) {
    const o = p * 4;
    const key = ((rgba[o] >> 3) << 10) | ((rgba[o + 1] >> 3) << 5) | (rgba[o + 2] >> 3);
    indexed[p] = resolveRgb555Color(key, cache, palette, colorCount);
  }
  return indexed;
}

/**
 * Comprime una matriz de índices de paleta (`0..255`) con el algoritmo LZW estándar de GIF
 * (`minCodeSize = 8`, códigos de 9 a 12 bits) y los empaqueta en sub-bloques de hasta 255 bytes.
 */
function encodeLzwSubBlocks(indices: Uint8Array): Uint8Array {
  const minCodeSize = 8;
  const clearCode = 1 << minCodeSize; // 256
  const eoiCode = clearCode + 1; // 257
  const maxTableSize = 4096;

  // Tabla hash abierta rápida de `(prefijo << 8) | símbolo -> código` para evitar crear objetos por píxel.
  const hashSize = 8192;
  const hashMask = hashSize - 1;
  const hashKeys = new Int32Array(hashSize).fill(-1);
  const hashCodes = new Uint16Array(hashSize);

  const out: number[] = [minCodeSize];
  const blockBuf = new Uint8Array(255);
  let blockLen = 0;
  let bitBuf = 0;
  let bitCount = 0;

  const flushSubBlock = () => {
    if (blockLen === 0) return;
    out.push(blockLen);
    for (let i = 0; i < blockLen; i += 1) out.push(blockBuf[i]);
    blockLen = 0;
  };

  const emitCode = (code: number, size: number) => {
    bitBuf |= code << bitCount;
    bitCount += size;
    while (bitCount >= 8) {
      blockBuf[blockLen] = bitBuf & 0xff;
      blockLen += 1;
      if (blockLen === 255) flushSubBlock();
      bitBuf >>>= 8;
      bitCount -= 8;
    }
  };

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  emitCode(clearCode, codeSize);

  if (indices.length > 0) {
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i += 1) {
      const k = indices[i];
      const key = (prefix << 8) | k;
      let slot = ((key * 2654435761) >>> 19) & hashMask;
      let found = -1;
      while (hashKeys[slot] !== -1) {
        if (hashKeys[slot] === key) {
          found = hashCodes[slot];
          break;
        }
        slot = (slot + 1) & hashMask;
      }
      if (found !== -1) {
        prefix = found;
        continue;
      }
      emitCode(prefix, codeSize);
      if (nextCode < maxTableSize) {
        hashKeys[slot] = key;
        hashCodes[slot] = nextCode;
        nextCode += 1;
        if (nextCode > (1 << codeSize) && codeSize < 12) {
          codeSize += 1;
        }
      } else {
        // Reinicia el diccionario LZW al llenar los 4096 códigos de 12 bits.
        emitCode(clearCode, codeSize);
        hashKeys.fill(-1);
        codeSize = minCodeSize + 1;
        nextCode = eoiCode + 1;
      }
      prefix = k;
    }
    emitCode(prefix, codeSize);
  }

  emitCode(eoiCode, codeSize);
  if (bitCount > 0) {
    blockBuf[blockLen] = bitBuf & 0xff;
    blockLen += 1;
  }
  flushSubBlock();
  // Terminador de sub-bloques LZW (`0x00`).
  out.push(0);
  return new Uint8Array(out);
}

/** Escribe un entero sin signo de 16 bits en formato little-endian (estándar GIF). */
function le16(value: number): [number, number] {
  const safe = Math.max(0, Math.min(65535, Math.round(value)));
  return [safe & 0xff, (safe >> 8) & 0xff];
}

/**
 * Empaqueta una secuencia de cuadros RGBA en un archivo binario GIF89a válido y optimizado.
 * Fusiona cuadros consecutivos idénticos (p. ej. durante la pausa de lectura final) sumando
 * su duración y recorta cada cuadro al rectángulo mínimo que cambió respecto al anterior.
 */
export function buildGif(frames: readonly GifFrameInput[], options: GifEncodeOptions): Uint8Array {
  if (!frames.length) {
    throw Error("Se requiere al menos un cuadro para empaquetar el GIF animado.");
  }
  const width = Math.max(1, Math.min(65535, Math.round(options.width)));
  const height = Math.max(1, Math.min(65535, Math.round(options.height)));
  const pixelCount = width * height;
  const expectedLen = pixelCount * 4;
  for (let i = 0; i < frames.length; i += 1) {
    if (frames[i].rgba.length !== expectedLen) {
      throw Error(`El cuadro ${i + 1} no coincide con las dimensiones ${width}×${height} del GIF.`);
    }
  }

  const { palette, colorCount } = buildMedianCutPalette(frames, pixelCount);
  const safeColorCount = Math.max(1, Math.min(256, colorCount));
  const rgbCache = new Uint16Array(32768).fill(0xffff);

  // Convierte los cuadros a índices y fusiona cuadros consecutivos idénticos para reducir peso.
  type PendingFrame = {
    left: number;
    top: number;
    width: number;
    height: number;
    pixels: Uint8Array;
    delayCs: number;
  };
  const pending: PendingFrame[] = [];
  let prevIndexed: Uint8Array | null = null;

  for (let i = 0; i < frames.length; i += 1) {
    const indexed = indexFrame(frames[i].rgba, rgbCache, palette, safeColorCount, pixelCount);
    const delayCs = Math.max(2, Math.round(frames[i].delayMs / 10));

    if (!prevIndexed) {
      pending.push({ left: 0, top: 0, width, height, pixels: indexed, delayCs });
      prevIndexed = indexed;
      continue;
    }

    // Encuentra la caja mínima modificada respecto al cuadro anterior.
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < height; y += 1) {
      const row = y * width;
      for (let x = 0; x < width; x += 1) {
        if (indexed[row + x] !== prevIndexed[row + x]) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX < minX) {
      // Sin cambios visuales: prolonga la duración del cuadro anterior sin duplicar datos.
      pending[pending.length - 1].delayCs = Math.min(65535, pending[pending.length - 1].delayCs + delayCs);
      continue;
    }

    const cropW = maxX - minX + 1;
    const cropH = maxY - minY + 1;
    const cropped = new Uint8Array(cropW * cropH);
    for (let row = 0; row < cropH; row += 1) {
      const srcOffset = (minY + row) * width + minX;
      cropped.set(indexed.subarray(srcOffset, srcOffset + cropW), row * cropW);
    }
    pending.push({ left: minX, top: minY, width: cropW, height: cropH, pixels: cropped, delayCs });
    prevIndexed = indexed;
  }

  const chunks: Uint8Array[] = [];
  // Cabecera GIF89a + Descriptor lógico de pantalla con tabla global de 256 colores (`0xF7`).
  chunks.push(
    new Uint8Array([
      0x47, 0x49, 0x46, 0x38, 0x39, 0x61, // "GIF89a"
      ...le16(width),
      ...le16(height),
      0xf7, // Global Color Table (1), Color Res 8 bits (111), Sort (0), Size 2^(7+1)=256 (111)
      0x00,
      0x00,
    ]),
  );
  chunks.push(palette);

  // Extensión NETSCAPE2.0 para bucle infinito (`loopCount = 0`).
  const loopCount = options.loopCount ?? 0;
  chunks.push(
    new Uint8Array([
      0x21, 0xff, 0x0b,
      0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30, // "NETSCAPE2.0"
      0x03, 0x01,
      ...le16(loopCount),
      0x00,
    ]),
  );

  for (const frame of pending) {
    // Graphic Control Extension: disposal method 1 (dejar cuadro en pantalla para deltas incrementales).
    chunks.push(
      new Uint8Array([
        0x21, 0xf9, 0x04,
        0x04, // disposal = 1 (Do Not Dispose), sin transparencia
        ...le16(frame.delayCs),
        0x00,
        0x00,
      ]),
    );
    // Image Descriptor del rectángulo completo o recortado.
    chunks.push(
      new Uint8Array([
        0x2c,
        ...le16(frame.left),
        ...le16(frame.top),
        ...le16(frame.width),
        ...le16(frame.height),
        0x00,
      ]),
    );
    chunks.push(encodeLzwSubBlocks(frame.pixels));
  }

  // Trailer GIF (`;`).
  chunks.push(new Uint8Array([0x3b]));

  let totalLength = 0;
  for (const chunk of chunks) totalLength += chunk.length;
  const output = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}
