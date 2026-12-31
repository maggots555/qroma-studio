/**
 * Funciones matemáticas puras para preparar imágenes hacia modelos ONNX de segmentación
 * y convertir el mapa de salida (alfa/logits) en una máscara lista para los lienzos de Qroma.
 *
 * No depende del DOM ni de WebGL: corre igual en el hilo principal, en un Web Worker y en pruebas Node.
 */

export type TensorPreprocessOptions = {
  /** Factor que lleva cada canal RGB de 0..255 al rango esperado (por defecto 1 / 255). */
  rescale?: number;
  /** Media y desviación estándar por canal RGB si el modelo requiere normalización ImageNet. */
  normalize?: {
    readonly mean: readonly [number, number, number];
    readonly std: readonly [number, number, number];
  } | null;
};

export type MattePostprocessOptions = {
  /**
   * Umbral inferior de limpieza (0..1): valores por debajo se llevan a 0 exacto
   * para evitar halos casi invisibles que distorsionen las mediciones de Qroma.
   */
  alphaFloor?: number;
  /**
   * Umbral superior de limpieza (0..1): valores por encima se llevan a 255 exacto
   * para mantener sólido el interior del sujeto.
   */
  alphaCeil?: number;
  /** Fuerza aplicar función sigmoide aunque los valores ya parezcan estar en 0..1. */
  forceSigmoid?: boolean;
};

export type CutoutQualitySummary = {
  /** Fracción de píxeles considerados sujeto (alfa >= 128), de 0 a 1. */
  foregroundRatio: number;
  /** true cuando casi toda la imagen quedó transparente (< 0.5 % de sujeto). */
  isEmpty: boolean;
  /** true cuando casi toda la imagen quedó opaca (> 99.5 % de sujeto). */
  isFull: boolean;
};

/** Función sigmoide logística: convierte un logit en (-∞, +∞) a probabilidad en (0, 1). */
export function sigmoid(value: number): number {
  if (value >= 0) {
    const expNeg = Math.exp(-value);
    return 1 / (1 + expNeg);
  }
  const expPos = Math.exp(value);
  return expPos / (1 + expPos);
}

/**
 * Convierte una imagen RGBA de cualquier tamaño a un tensor planar NCHW `Float32Array`
 * de forma `[1, 3, targetSize, targetSize]` usando muestreo bilineal.
 *
 * Los píxeles transparentes de entrada se mezclan sobre gris neutro (128) para evitar que
 * zonas transparentes con RGB en negro puro introduzcan bordes artificiales en la red.
 */
export function rgbaToModelTensor(
  rgba: Uint8ClampedArray,
  srcWidth: number,
  srcHeight: number,
  targetSize: number,
  options: TensorPreprocessOptions = {},
): Float32Array {
  if (srcWidth < 1 || srcHeight < 1 || targetSize < 1) {
    throw RangeError("Las dimensiones de entrada y salida del tensor deben ser mayores a cero.");
  }
  if (rgba.length < srcWidth * srcHeight * 4) {
    throw RangeError("El arreglo RGBA no contiene suficientes píxeles para las dimensiones indicadas.");
  }

  const rescale = options.rescale ?? 1 / 255;
  const mean = options.normalize?.mean;
  const std = options.normalize?.std;
  const planeSize = targetSize * targetSize;
  const tensor = new Float32Array(3 * planeSize);

  const scaleX = srcWidth / targetSize;
  const scaleY = srcHeight / targetSize;

  for (let dstY = 0; dstY < targetSize; dstY += 1) {
    // Centro de píxel en coordenadas de origen para un reescalado bilineal simétrico.
    const srcYf = (dstY + 0.5) * scaleY - 0.5;
    const y0 = Math.max(0, Math.min(srcHeight - 1, Math.floor(srcYf)));
    const y1 = Math.min(srcHeight - 1, y0 + 1);
    const wy = Math.max(0, Math.min(1, srcYf - y0));
    const invWy = 1 - wy;
    const row0 = y0 * srcWidth;
    const row1 = y1 * srcWidth;
    const dstRow = dstY * targetSize;

    for (let dstX = 0; dstX < targetSize; dstX += 1) {
      const srcXf = (dstX + 0.5) * scaleX - 0.5;
      const x0 = Math.max(0, Math.min(srcWidth - 1, Math.floor(srcXf)));
      const x1 = Math.min(srcWidth - 1, x0 + 1);
      const wx = Math.max(0, Math.min(1, srcXf - x0));
      const invWx = 1 - wx;

      const w00 = invWx * invWy;
      const w10 = wx * invWy;
      const w01 = invWx * wy;
      const w11 = wx * wy;

      const i00 = (row0 + x0) * 4;
      const i10 = (row0 + x1) * 4;
      const i01 = (row1 + x0) * 4;
      const i11 = (row1 + x1) * 4;

      // Interpolación bilineal por canal y mezcla sobre gris neutro si el origen ya tenía transparencia.
      const a = (rgba[i00 + 3]! * w00 + rgba[i10 + 3]! * w10 + rgba[i01 + 3]! * w01 + rgba[i11 + 3]! * w11) / 255;
      const bgFill = 128 * (1 - a);
      const r = (rgba[i00]! * w00 + rgba[i10]! * w10 + rgba[i01]! * w01 + rgba[i11]! * w11) * a + bgFill;
      const g = (rgba[i00 + 1]! * w00 + rgba[i10 + 1]! * w10 + rgba[i01 + 1]! * w01 + rgba[i11 + 1]! * w11) * a + bgFill;
      const b = (rgba[i00 + 2]! * w00 + rgba[i10 + 2]! * w10 + rgba[i01 + 2]! * w01 + rgba[i11 + 2]! * w11) * a + bgFill;

      let rv = r * rescale;
      let gv = g * rescale;
      let bv = b * rescale;
      if (mean && std) {
        rv = (rv - mean[0]) / std[0];
        gv = (gv - mean[1]) / std[1];
        bv = (bv - mean[2]) / std[2];
      }

      const idx = dstRow + dstX;
      tensor[idx] = rv;
      tensor[planeSize + idx] = gv;
      tensor[planeSize * 2 + idx] = bv;
    }
  }

  return tensor;
}

/**
 * Determina si el tensor de salida contiene logits sin activar (valores claramente fuera de [0, 1])
 * o si ya son probabilidades listas para usar como opacidad.
 */
export function needsSigmoidActivation(values: ArrayLike<number>): boolean {
  let min = Infinity;
  let max = -Infinity;
  // Muestrea el arreglo completo (1M floats tarda < 2 ms) para evitar falsas detecciones en bordes.
  for (let i = 0; i < values.length; i += 1) {
    const v = values[i]!;
    if (!Number.isFinite(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
    if (min < -0.05 || max > 1.05) return true;
  }
  return false;
}

/**
 * Convierte la salida monocanal `[1, 1, matteHeight, matteWidth]` del modelo ONNX en un mapa alfa
 * `Uint8ClampedArray` de `(dstWidth × dstHeight)` con valores de 0 (fondo) a 255 (sujeto).
 *
 * Reescalando bilinealmente se recupera la proporción exacta de la foto original y se limpian
 * residuos menores al 2 % de opacidad para que el recorte quede limpio en las mediciones de Qroma.
 */
export function matteTensorToAlpha(
  matte: ArrayLike<number>,
  matteWidth: number,
  matteHeight: number,
  dstWidth: number,
  dstHeight: number,
  options: MattePostprocessOptions = {},
): Uint8ClampedArray {
  if (matteWidth < 1 || matteHeight < 1 || dstWidth < 1 || dstHeight < 1) {
    throw RangeError("Las dimensiones del mapa alfa y de destino deben ser mayores a cero.");
  }
  if (matte.length < matteWidth * matteHeight) {
    throw RangeError("La salida del modelo no contiene suficientes valores para sus dimensiones.");
  }

  const alphaFloor = options.alphaFloor ?? 0.02;
  const alphaCeil = options.alphaCeil ?? 0.98;
  const span = Math.max(1e-6, alphaCeil - alphaFloor);
  const useSigmoid = options.forceSigmoid || needsSigmoidActivation(matte);

  // Primero convertimos a probabilidades [0..1] en espacio del modelo para interpolar sin distorsiones.
  const probs = new Float32Array(matteWidth * matteHeight);
  for (let i = 0; i < probs.length; i += 1) {
    const raw = matte[i]!;
    const p = Number.isFinite(raw) ? (useSigmoid ? sigmoid(raw) : raw) : 0;
    probs[i] = p < 0 ? 0 : p > 1 ? 1 : p;
  }

  const alpha = new Uint8ClampedArray(dstWidth * dstHeight);
  const scaleX = matteWidth / dstWidth;
  const scaleY = matteHeight / dstHeight;

  for (let dstY = 0; dstY < dstHeight; dstY += 1) {
    const srcYf = (dstY + 0.5) * scaleY - 0.5;
    const y0 = Math.max(0, Math.min(matteHeight - 1, Math.floor(srcYf)));
    const y1 = Math.min(matteHeight - 1, y0 + 1);
    const wy = Math.max(0, Math.min(1, srcYf - y0));
    const invWy = 1 - wy;
    const row0 = y0 * matteWidth;
    const row1 = y1 * matteWidth;
    const dstRow = dstY * dstWidth;

    for (let dstX = 0; dstX < dstWidth; dstX += 1) {
      const srcXf = (dstX + 0.5) * scaleX - 0.5;
      const x0 = Math.max(0, Math.min(matteWidth - 1, Math.floor(srcXf)));
      const x1 = Math.min(matteWidth - 1, x0 + 1);
      const wx = Math.max(0, Math.min(1, srcXf - x0));
      const invWx = 1 - wx;

      const value =
        probs[row0 + x0]! * invWx * invWy +
        probs[row0 + x1]! * wx * invWy +
        probs[row1 + x0]! * invWx * wy +
        probs[row1 + x1]! * wx * wy;

      // Suaviza los extremos: elimina neblina casi transparente en el fondo y sella el centro del sujeto.
      let clean: number;
      if (value <= alphaFloor) clean = 0;
      else if (value >= alphaCeil) clean = 1;
      else clean = (value - alphaFloor) / span;

      alpha[dstRow + dstX] = Math.round(clean * 255);
    }
  }

  return alpha;
}

/**
 * Escribe el canal alfa calculado por la IA en el búfer RGBA de la máscara de Qroma.
 * Deja los canales RGB en blanco (255) y conserva las zonas que ya eran transparentes
 * en la foto original si se entrega `sourceRgba`.
 */
export function applyAlphaToMaskPixels(
  maskRgba: Uint8ClampedArray,
  alpha: Uint8ClampedArray,
  sourceRgba?: Uint8ClampedArray,
): void {
  if (maskRgba.length !== alpha.length * 4) {
    throw RangeError("La máscara RGBA y el mapa alfa no tienen la misma cantidad de píxeles.");
  }
  for (let i = 0; i < alpha.length; i += 1) {
    const offset = i * 4;
    let a = alpha[i]!;
    if (sourceRgba && sourceRgba.length === maskRgba.length) {
      // Si la imagen original ya traía fondo transparente en ese píxel, se respeta su alfa original.
      const srcAlpha = sourceRgba[offset + 3]!;
      if (srcAlpha < 255) a = Math.round((a * srcAlpha) / 255);
    }
    maskRgba[offset] = 255;
    maskRgba[offset + 1] = 255;
    maskRgba[offset + 2] = 255;
    maskRgba[offset + 3] = a;
  }
}

/**
 * Evalúa si el recorte produjo una silueta razonable o si quedó completamente vacío o sólido,
 * para informar a la persona sin perder el control manual en el diálogo de retoque.
 */
export function evaluateCutoutQuality(alpha: Uint8ClampedArray): CutoutQualitySummary {
  if (!alpha.length) return { foregroundRatio: 0, isEmpty: true, isFull: false };
  let foreground = 0;
  for (let i = 0; i < alpha.length; i += 1) {
    if (alpha[i]! >= 128) foreground += 1;
  }
  const foregroundRatio = foreground / alpha.length;
  return {
    foregroundRatio,
    isEmpty: foregroundRatio < 0.005,
    isFull: foregroundRatio > 0.995,
  };
}
