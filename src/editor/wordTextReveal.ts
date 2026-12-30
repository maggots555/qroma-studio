/**
 * Matemática pura para tipografía cinética (`layer.motion.textReveal`).
 *
 * Calcula la opacidad, el micro-desplazamiento vertical y el barrido de resaltados/subrayados
 * de cada palabra o renglón en cualquier progreso `0..1`, sin depender del DOM ni de Konva.
 */

/** Desplazamientos editoriales máximos en píxeles durante el revelado por palabra o renglón. */
export const textRevealAmplitudes = {
  wordOffsetPx: 10,
  lineOffsetPx: 12,
} as const;

/** Estado visual calculado para una palabra o un renglón durante `textReveal`. */
export type TextRevealUnitState = {
  /** Opacidad `0..1` aplicada a la unidad en este instante. */
  alpha: number;
  /** Desplazamiento vertical temporal en píxeles hacia abajo (0 al asentarse). */
  offsetY: number;
};

/** Acota un número al rango cerrado `[0, 1]`. */
function clamp01(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/** Curva suave de desaceleración cúbica (`easeOutCubic`). */
function easeOutCubic(value: number): number {
  const t = clamp01(value);
  return 1 - (1 - t) ** 3;
}

/**
 * Calcula el progreso local `0..1` de la unidad `index` dentro de un grupo de `total` elementos
 * usando sub-ventanas solapadas: la primera arranca en `0` y la última termina exactamente en `1`.
 */
function staggeredUnitProgress(index: number, total: number, progress: number, overlapShare = 0.42): number {
  const p = clamp01(progress);
  if (p >= 1) return 1;
  if (p <= 0) return 0;
  const count = Math.max(1, total);
  if (count === 1) return p;
  const safeIndex = Math.max(0, Math.min(count - 1, index));
  // La ventana individual crece o se ajusta para que haya solapamiento fluido sin cortes bruscos.
  const windowSize = Math.max(0.18, Math.min(0.65, overlapShare + (1 - overlapShare) / count));
  const stepSpan = (1 - windowSize) / (count - 1);
  const start = safeIndex * stepSpan;
  return clamp01((p - start) / windowSize);
}

/**
 * Calcula la opacidad y micro-desplazamiento de la palabra `wordIndex` (de `totalWords`)
 * en el modo `textReveal: "words"`.
 */
export function wordRevealState(
  wordIndex: number,
  totalWords: number,
  progress: number,
): TextRevealUnitState {
  const eased = easeOutCubic(staggeredUnitProgress(wordIndex, totalWords, progress, 0.38));
  return {
    alpha: eased,
    offsetY: (1 - eased) * textRevealAmplitudes.wordOffsetPx,
  };
}

/**
 * Calcula la opacidad y micro-desplazamiento del renglón `lineIndex` (de `totalLines`)
 * en el modo `textReveal: "lines"`.
 */
export function lineRevealState(
  lineIndex: number,
  totalLines: number,
  progress: number,
): TextRevealUnitState {
  const eased = easeOutCubic(staggeredUnitProgress(lineIndex, totalLines, progress, 0.48));
  return {
    alpha: eased,
    offsetY: (1 - eased) * textRevealAmplitudes.lineOffsetPx,
  };
}

/**
 * Calcula la fracción `0..1` de ancho revelado (izquierda → derecha) para la decoración `index`
 * (pastilla de resaltado, marcador o subrayado) en el modo `textReveal: "highlight"`.
 */
export function decorationRevealFraction(
  index: number,
  totalItems: number,
  progress: number,
): number {
  return easeOutCubic(staggeredUnitProgress(index, totalItems, progress, 0.34));
}

/** Estado de cortina editorial (`textReveal: "maskUp"`) para un renglón. */
export type MaskUpLineState = {
  /** Desplazamiento vertical en píxeles hacia abajo (empieza en `lineHeightPx` y asienta en `0`). */
  offsetY: number;
  /** true cuando el renglón ya inició su aparición y conviene pintarlo dentro de su caja de recorte. */
  visible: boolean;
};

/**
 * Calcula el desplazamiento vertical del renglón `lineIndex` (de `totalLines`) en modo `textReveal: "maskUp"`:
 * el renglón emerge de abajo hacia arriba dentro de la máscara de su propia altura `lineHeightPx`,
 * sin desvanecimiento borroso.
 */
export function maskUpLineState(
  lineIndex: number,
  totalLines: number,
  progress: number,
  lineHeightPx: number,
): MaskUpLineState {
  const eased = easeOutCubic(staggeredUnitProgress(lineIndex, totalLines, progress, 0.44));
  const safeHeight = Math.max(1, lineHeightPx);
  return {
    offsetY: (1 - eased) * safeHeight,
    visible: eased > 0.005,
  };
}

/**
 * Calcula el número de caracteres visibles (`0..totalChars`) en el modo `textReveal: "typewriter"`
 * (máquina de escribir) para cualquier progreso `0..1`, sin alterar el acomodo de palabras.
 */
export function typewriterCharCount(totalChars: number, progress: number): number {
  const safeTotal = Math.max(0, Math.floor(totalChars));
  if (safeTotal === 0) return 0;
  const p = clamp01(progress);
  if (p <= 0) return 0;
  if (p >= 1) return safeTotal;
  return Math.max(1, Math.min(safeTotal, Math.round(p * safeTotal)));
}
