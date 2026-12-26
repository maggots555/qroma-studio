/**
 * Utilidades puras de ajuste automático de renglón (`wrap`) y reparto proporcional de alturas
 * para la forma paramétrica `table`.
 *
 * Respeta saltos de línea explícitos (`\n`), permite usar tanto la medición real de Konva (en
 * `qroma_medir`) como una heurística determinista sin DOM (en `tableGeometry`), y mantiene
 * `tableGeometry.ts` limpio y por debajo del tope de líneas del repositorio.
 */

/** Aproxima el ancho de un segmento en píxeles cuando no hay canvas disponible (p. ej. pruebas puras). */
export function approxTableTextWidth(text: string, fontSize: number, bold: boolean): number {
  let width = 0;
  const factor = bold ? 1.07 : 1;
  for (const ch of text) {
    if (ch === " ") width += fontSize * 0.28;
    else if (/[ilI.,:;!'|]/u.test(ch)) width += fontSize * 0.28;
    else if (/[mMwW@%]/u.test(ch)) width += fontSize * 0.84;
    else if (/[A-ZÁÉÍÓÚÑÜ]/u.test(ch)) width += fontSize * 0.66;
    else width += fontSize * 0.54;
  }
  return width * factor;
}

/**
 * Calcula cuántos renglones ocuparía `text` dentro de `maxWidth` respetando saltos explícitos `\n`
 * y envoltura por palabras. También informa si alguna palabra suelta excede el ancho disponible.
 */
export function estimateWrappedLines(
  text: string,
  maxWidth: number,
  measure: (segment: string) => number,
): { lines: number; singleWordOverflow: boolean } {
  const safeMax = Math.max(1, maxWidth);
  const paragraphs = text.split(/\r\n|[\r\n\u2028\u2029]/u);
  let totalLines = 0;
  let singleWordOverflow = false;

  for (const paragraph of paragraphs) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (!words.length) {
      totalLines += 1;
      continue;
    }
    let lines = 1;
    let currentLine = "";
    for (const word of words) {
      if (measure(word) > safeMax + 0.5) singleWordOverflow = true;
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (currentLine && measure(candidate) > safeMax + 0.5) {
        lines += 1;
        currentLine = word;
      } else {
        currentLine = candidate;
      }
    }
    totalLines += lines;
  }

  return { lines: Math.max(1, totalLines), singleWordOverflow };
}

/**
 * Reparte `totalHeight` entre el encabezado y cada fila de datos proporcionalmente a la cantidad
 * máxima de renglones necesarios en cada fila (`autoRowHeight: true`).
 */
export function computeAutoTableRowHeights(
  totalHeight: number,
  headerLines: number,
  bodyLines: readonly number[],
): { headerHeight: number; rowHeights: number[] } {
  const headerWeight = Math.max(1.15, headerLines + 0.55);
  const bodyWeights = bodyLines.map((count) => Math.max(1, count + 0.35));
  const totalWeight = headerWeight + bodyWeights.reduce((sum, w) => sum + w, 0);
  const safeTotal = totalWeight > 0 ? totalWeight : 1;
  return {
    headerHeight: (headerWeight / safeTotal) * totalHeight,
    rowHeights: bodyWeights.map((w) => (w / safeTotal) * totalHeight),
  };
}
