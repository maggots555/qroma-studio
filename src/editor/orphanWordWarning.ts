/**
 * Detecta palabras huérfanas: una sola palabra corta que queda sola en el último renglón
 * tras un salto automático dentro de un párrafo.
 *
 * Es un aviso informativo (`severity: "info"`) para pulir la lectura en tarjetas, párrafos y textos centrados.
 * Respeta saltos de línea escritos a mano (`\n`), columnas angostas de una palabra por renglón y palabras finales anchas.
 */

/** Aviso informativo cuando una palabra queda sola y corta en el último renglón de un párrafo envuelto. */
export type OrphanWordWarning = {
  layer: string;
  index: number;
  code: "ORPHAN_WORD";
  severity: "info";
  /** Índice de la palabra original desde cero, igual que en style-word y TEXT_COVERED. */
  word: number;
  /** Palabra que quedó sola en el último renglón del párrafo. */
  text: string;
  /** Número de renglón dibujado (desde 1) donde aparece la palabra huérfana. */
  line: number;
  /** Porcentaje del ancho del renglón más largo del párrafo ocupado por la palabra huérfana. */
  widthPercent: number;
  /** Par final sugerido con espacio inseparable (`\u00a0`) para evitar que la última palabra quede sola. */
  suggestion: string;
  /** Pista corta para resolver el cabo suelto con `\u00a0` o activando `design.textBalance: true`. */
  hint: string;
};

// Si la palabra final cubre más de la mitad del renglón más largo del párrafo, no se percibe como un cabo suelto.
const maxOrphanWidthRatio = 0.5;

type MeasuredLine = {
  text: string;
  width: number;
};

/**
 * Analiza los renglones realmente dibujados frente a los párrafos explícitos de `originalText`
 * y devuelve un aviso informativo `ORPHAN_WORD` por cada párrafo envuelto cuyo último renglón
 * deja una sola palabra que ocupa como máximo 50 % del ancho del párrafo.
 */
export function orphanWordWarnings(
  layer: string,
  index: number,
  originalText: string,
  lines: readonly MeasuredLine[],
): OrphanWordWarning[] {
  if (!originalText.trim() || lines.length < 2) return [];

  const paragraphs = originalText.split(/\r\n|[\r\n\u2028\u2029]/u);
  const warnings: OrphanWordWarning[] = [];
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
    const paraLines: Array<{ lineNumber: number; width: number; words: string[] }> = [];
    let wordCursor = 0;

    while (wordCursor < paraWords.length && lineCursor < lines.length) {
      const current = lines[lineCursor];
      const tokens = current.text.match(/\S+/gu) ?? [];
      if (!tokens.length) {
        // Un salto vacío inesperado rompe el emparejamiento; detenemos para no producir falsos positivos.
        return warnings;
      }
      // Comprueba que cada palabra dibujada coincide con la original (si una se partió con WORD_BROKEN, aborta).
      for (const token of tokens) {
        if (wordCursor >= paraWords.length || token !== paraWords[wordCursor]) {
          return warnings;
        }
        wordCursor += 1;
      }
      paraLines.push({ lineNumber: lineCursor + 1, width: current.width, words: tokens });
      lineCursor += 1;
    }

    // Si faltaron palabras por recorte (TEXT_CLIPPED), no revisa una cola incompleta.
    if (wordCursor !== paraWords.length) return warnings;

    globalWordIndex += paraWords.length;

    // Solo aplica cuando el párrafo sí envolvió automáticamente en 2 o más renglones.
    if (paraLines.length < 2) continue;

    const lastLine = paraLines[paraLines.length - 1];
    const previousLine = paraLines[paraLines.length - 2];
    // Exige una sola palabra en el último renglón y al menos dos en el anterior (descarta columnas de 1 palabra).
    if (lastLine.words.length !== 1 || previousLine.words.length < 2) continue;

    const maxParagraphWidth = paraLines.reduce((wide, entry) => Math.max(wide, entry.width), 0);
    if (!(maxParagraphWidth > 0)) continue;

    const ratio = lastLine.width / maxParagraphWidth;
    if (ratio > maxOrphanWidthRatio) continue;

    const prevWord = previousLine.words[previousLine.words.length - 1];
    const orphanText = lastLine.words[0];
    warnings.push({
      layer,
      index,
      code: "ORPHAN_WORD",
      severity: "info",
      word: paraStartWord + paraWords.length - 1,
      text: orphanText,
      line: lastLine.lineNumber,
      widthPercent: Math.round(ratio * 100),
      suggestion: `${prevWord}\u00a0${orphanText}`,
      hint: "Une las dos últimas palabras con \\u00a0 o activa design.textBalance: true para equilibrar los renglones.",
    });
  }

  return warnings;
}
