/**
 * Detecta saltos automáticos incómodos que separan un número de su símbolo o unidad
 * (por ejemplo `80` al final de un renglón y `%` al inicio del siguiente), un signo de cierre
 * suelto al comienzo de un renglón (`!`, `?`, `:`, `)`), o un prefijo de moneda/apertura colgado
 * al final del renglón anterior (`$`, `€`, `¡`, `¿`).
 *
 * Es un aviso informativo (`severity: "info"`) compartido entre `qroma_medir` y el Inspector.
 * Respeta saltos de línea escritos a mano (`\n`) y no dispara cuando el texto quedó recortado.
 */

/** Aviso informativo cuando un salto automático parte un número de su símbolo/unidad o deja puntuación suelta. */
export type DetachedUnitWarning = {
  layer: string;
  index: number;
  code: "DETACHED_UNIT";
  severity: "info";
  /** Índice de la palabra/símbolo separado desde cero (igual que en `style-word`). */
  word: number;
  /** Par original separado por espacio que quedó dividido entre renglones (ej. `"80 %"` o `"$ 199"`). */
  pair: string;
  /** Número de renglón dibujado (desde 1) donde cayó la segunda parte del par. */
  line: number;
  /** Texto sugerido con espacio inseparable (`\u00a0`) para mantener ambos juntos. */
  suggestion: string;
};

type MeasuredLine = {
  text: string;
};

// Símbolos y unidades breves dependientes de un número precedente.
// Se distinguen mayúsculas/minúsculas para no confundir letras comunes en español ("a", "o", "y") con unidades ("A", "L", "m").
const postNumericUnits = new Set([
  "%", "‰", "°", "°C", "°F", "€", "£", "¥", "¢", "$", "×",
  "s", "ms", "µs", "min", "h", "hr", "hrs", "d", "Ma", "Ga", "ka",
  "Hz", "kHz", "MHz", "GHz",
  "mm", "cm", "m", "km", "mg", "g", "kg", "t", "ml", "mL", "L",
  "px", "pt", "em", "rem",
  "W", "kW", "MW", "V", "mV", "A", "mA", "J", "kJ", "cal", "kcal", "dB",
  "B", "KB", "MB", "GB", "TB", "bps", "Kbps", "Mbps", "Gbps", "fps", "rpm",
  "MXN", "USD", "EUR", "COP", "ARS", "CLP", "PEN", "BRL", "GBP", "JPY",
]);

// Símbolos de moneda o prefijos que acompañan a un número escrito justo después (ej. "$ 199", "Nº 5").
const preNumericPrefixes = new Set(["$", "€", "£", "¥", "¢", "US$", "MX$", "Nº", "N.º", "No.", "#"]);

// Signos de cierre o porcentaje que no deben aparecer sueltos al inicio de un renglón envuelto.
const detachedClosingPattern = /^[%‰°!?:;)\]}»”]+$/u;

// Signos de apertura que no deben quedar colgados solos al final de un renglón envuelto.
const detachedOpeningPattern = /^[¡¿([«“]+$/u;

/** Indica si un token representa un valor numérico (admite signos iniciales, separadores y rangos como `10–20`). */
function isNumericToken(token: string): boolean {
  const cleaned = token.replace(/^[~±+\-(¡¿«“"'\[\]≈≤≥<>]+|[.,;:)\]}"'»”]+$/gu, "");
  return /^\d+(?:[.,]\d+)*(?:[–-]\d+(?:[.,]\d+)*)?$/u.test(cleaned);
}

/** Quita puntuación de cierre habitual al final de una unidad (ej. `"%,"` o `"Ma."`) para compararla contra el catálogo. */
function stripTrailingUnitPunctuation(token: string): string {
  return token.replace(/[.,;:)\]}"'»”!?]+$/gu, "");
}

/** Comprueba si el salto automático entre `previous` (fin de renglón) y `next` (inicio del siguiente) rompe un par inseparable. */
function isDetachedPair(previous: string, next: string): boolean {
  // 1. Puntuación o símbolo de cierre suelto al inicio del nuevo renglón (ej. "80" / "%" o "hola" / "!").
  if (detachedClosingPattern.test(next)) return true;
  // 2. Número al final del renglón seguido de unidad o símbolo dependiente (ej. "3,800" / "Ma", "25" / "°C").
  if (isNumericToken(previous)) {
    const unit = stripTrailingUnitPunctuation(next);
    if (unit && postNumericUnits.has(unit)) return true;
  }
  // 3. Moneda o prefijo colgado al final del renglón antes de su número (ej. "$" / "199").
  if (preNumericPrefixes.has(previous) && isNumericToken(next)) return true;
  // 4. Signo de apertura colgado solo al final del renglón (ej. "¡" / "Oferta!").
  if (detachedOpeningPattern.test(previous)) return true;
  return false;
}

/**
 * Analiza los renglones realmente dibujados frente a los párrafos explícitos de `originalText`
 * y devuelve un aviso informativo `DETACHED_UNIT` por cada salto automático que dejó un símbolo
 * o unidad separado de su número/palabra acompañante.
 */
export function detachedUnitWarnings(
  layer: string,
  index: number,
  originalText: string,
  lines: readonly MeasuredLine[],
): DetachedUnitWarning[] {
  if (!originalText.trim() || lines.length < 2) return [];

  const paragraphs = originalText.split(/\r\n|[\r\n\u2028\u2029]/u);
  const warnings: DetachedUnitWarning[] = [];
  let lineCursor = 0;
  let globalWordIndex = 0;

  for (const paragraph of paragraphs) {
    const paraWords = paragraph.match(/\S+/gu) ?? [];
    if (paraWords.length === 0) {
      // Un renglón vacío por doble salto (\n\n) consume su línea vacía si Konva o el trazador la emitió.
      if (lineCursor < lines.length && !lines[lineCursor].text.trim()) {
        lineCursor += 1;
      }
      continue;
    }

    const paraStartWord = globalWordIndex;
    const paraLines: Array<{ lineNumber: number; firstWordIndex: number; words: string[] }> = [];
    let wordCursor = 0;

    while (wordCursor < paraWords.length && lineCursor < lines.length) {
      const current = lines[lineCursor];
      const tokens = current.text.match(/\S+/gu) ?? [];
      if (!tokens.length) return warnings;
      const firstWordIndex = paraStartWord + wordCursor;
      // Si alguna palabra se partió (WORD_BROKEN) o no coincide, detenemos para evitar falsos positivos.
      for (const token of tokens) {
        if (wordCursor >= paraWords.length || token !== paraWords[wordCursor]) {
          return warnings;
        }
        wordCursor += 1;
      }
      paraLines.push({ lineNumber: lineCursor + 1, firstWordIndex, words: tokens });
      lineCursor += 1;
    }

    // Si faltaron palabras por recorte (TEXT_CLIPPED), no revisamos fronteras incompletas.
    if (wordCursor !== paraWords.length) return warnings;
    globalWordIndex += paraWords.length;

    // Revisa solo fronteras entre renglones envueltos automáticamente dentro del mismo párrafo.
    for (let i = 1; i < paraLines.length; i += 1) {
      const prevLine = paraLines[i - 1];
      const nextLine = paraLines[i];
      const previous = prevLine.words[prevLine.words.length - 1];
      const next = nextLine.words[0];
      if (!isDetachedPair(previous, next)) continue;
      warnings.push({
        layer,
        index,
        code: "DETACHED_UNIT",
        severity: "info",
        word: nextLine.firstWordIndex,
        pair: `${previous} ${next}`,
        line: nextLine.lineNumber,
        suggestion: `${previous}\u00a0${next}`,
      });
    }
  }

  return warnings;
}

/**
 * Reemplaza los espacios normales entre la palabra `word - 1` y `word` en `text` por un espacio
 * inseparable (`\u00a0`) para unir el par reportado por `DETACHED_UNIT` sin alterar el resto del texto.
 */
export function joinDetachedUnitInText(text: string, wordIndex: number): string {
  if (!Number.isInteger(wordIndex) || wordIndex < 1) return text;
  const matches = [...text.matchAll(/\S+/gu)];
  if (wordIndex >= matches.length) return text;
  const previous = matches[wordIndex - 1];
  const current = matches[wordIndex];
  const prevEnd = previous.index! + previous[0].length;
  const currentStart = current.index!;
  const between = text.slice(prevEnd, currentStart);
  // Solo sustituye espacios horizontales dentro del mismo renglón; nunca borra saltos explícitos.
  if (!between || /[\r\n\u2028\u2029]/u.test(between)) return text;
  return `${text.slice(0, prevEnd)}\u00a0${text.slice(currentStart)}`;
}
