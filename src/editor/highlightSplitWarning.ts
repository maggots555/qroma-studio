/** Palabra medida con su índice original, su renglón dibujado y su color de pastilla opcional. */
export type MeasuredHighlightWord = {
  index: number;
  text: string;
  line: number;
  highlight?: string;
};

/**
 * Aviso emitido cuando una frase resaltada con pastilla continua (`style-word` + `highlight`)
 * queda dividida en dos o más renglones distintos al dibujarse.
 */
export type HighlightSplitWarning = {
  layer: string;
  index: number;
  code: "HIGHLIGHT_SPLIT";
  /** Color hexadecimal de la pastilla que se partió entre renglones. */
  highlight: string;
  /** Índices (desde cero) de las palabras consecutivas que forman la pastilla. */
  words: number[];
  /** Frase completa que intentó dibujarse como una sola pastilla continua. */
  text: string;
  /** Segmentos de la pastilla repartidos por renglón, en orden de lectura. */
  parts: string[];
  /** Índices de renglón (desde cero) ocupados por la pastilla. */
  lines: number[];
};

/**
 * Calcula qué pares consecutivos de palabras `(index - 1, index)` están separados por un salto de línea explícito
 * en el texto original (`\n`, `\r`, `\u2028` o `\u2029`). Así distinguimos un salto intencional del ajuste por ancho.
 */
function explicitBreakBeforeWordIndices(originalText: string): Set<number> {
  const breaks = new Set<number>();
  const tokens = originalText.match(/\r\n|[\r\n\u2028\u2029]|[^\S\r\n\u2028\u2029]+|\S+/gu) ?? [];
  let wordIndex = 0;
  let sawBreakSincePreviousWord = false;
  for (const token of tokens) {
    if (/^[\r\n\u2028\u2029]/u.test(token)) {
      if (wordIndex > 0) sawBreakSincePreviousWord = true;
      continue;
    }
    if (/\S/u.test(token)) {
      if (sawBreakSincePreviousWord) breaks.add(wordIndex);
      wordIndex += 1;
      sawBreakSincePreviousWord = false;
    }
  }
  return breaks;
}

/**
 * Detecta pastillas continuas de marcador (`highlight`) que quedaron partidas entre dos o más renglones
 * por ajuste automático de ancho. Agrupa palabras consecutivas con el mismo color de `highlight` dentro del
 * mismo párrafo (respetando saltos explícitos `\n`); si todas caen en un solo renglón no avisa, y si el
 * ajuste de línea las reparte en varios renglones informa el color, las palabras, los fragmentos y los renglones.
 */
export function highlightSplitWarnings(
  layer: string,
  index: number,
  originalText: string,
  words: readonly MeasuredHighlightWord[],
): HighlightSplitWarning[] {
  if (words.length < 2) return [];

  const explicitBreaks = explicitBreakBeforeWordIndices(originalText);
  const warnings: HighlightSplitWarning[] = [];
  let runColor: string | null = null;
  let runWords: MeasuredHighlightWord[] = [];

  /** Cierra la corrida actual y agrega un aviso solo si la pastilla cruzó más de un renglón. */
  const flushRun = () => {
    if (!runColor || runWords.length < 2) {
      runColor = null;
      runWords = [];
      return;
    }
    const byLine = new Map<number, string[]>();
    for (const word of runWords) {
      const segment = byLine.get(word.line);
      if (segment) segment.push(word.text);
      else byLine.set(word.line, [word.text]);
    }
    if (byLine.size > 1) {
      warnings.push({
        layer,
        index,
        code: "HIGHLIGHT_SPLIT",
        highlight: runColor,
        words: runWords.map((word) => word.index),
        text: runWords.map((word) => word.text).join(" "),
        parts: [...byLine.values()].map((segment) => segment.join(" ")),
        lines: [...byLine.keys()],
      });
    }
    runColor = null;
    runWords = [];
  };

  for (const word of words) {
    const color = word.highlight?.toLowerCase() ?? null;
    if (!color) {
      flushRun();
      continue;
    }
    const previous = runWords[runWords.length - 1];
    // Dos palabras pertenecen a la misma pastilla continua únicamente si son consecutivas,
    // comparten color y no hay un salto de línea explícito (\n) entre ellas.
    if (
      runColor === color
      && previous
      && word.index === previous.index + 1
      && !explicitBreaks.has(word.index)
    ) {
      runWords.push(word);
    } else {
      flushRun();
      runColor = color;
      runWords = [word];
    }
  }
  flushRun();

  return warnings;
}
