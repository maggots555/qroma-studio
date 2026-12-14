/** Aviso emitido cuando una sola palabra se parte a mitad de carácter entre dos o más renglones por falta de ancho. */
export type WordBreakWarning = {
  layer: string;
  index: number;
  code: "WORD_BROKEN";
  /** Índice de la palabra original desde cero, igual que en style-word y TEXT_COVERED. */
  word: number;
  /** Palabra completa antes de partirse. */
  text: string;
  /** Fragmentos consecutivos en los que quedó dividida la palabra al dibujarse. */
  parts: string[];
};

/**
 * Detecta palabras que se partieron a mitad de carácter en varios renglones por falta de ancho.
 * Compara las palabras originales separadas por espacios contra los fragmentos realmente dibujados
 * por Konva, wordTextLayout o curvedTextLayout; si una palabra aparece completa, no avisa.
 */
export function wordBreakWarnings(
  layer: string,
  index: number,
  originalText: string,
  lines: readonly { text: string }[],
): WordBreakWarning[] {
  const originalWords = originalText.trim().split(/\s+/u).filter(Boolean);
  if (!originalWords.length || !lines.length) return [];

  // Reúne en orden cada bloque sin espacios tal como quedó repartido en los renglones dibujados.
  const drawnTokens: string[] = [];
  for (const line of lines) {
    const tokens = line.text.match(/\S+/gu);
    if (tokens) drawnTokens.push(...tokens);
  }
  if (!drawnTokens.length) return [];

  const warnings: WordBreakWarning[] = [];
  let drawnIndex = 0;

  for (let wordIndex = 0; wordIndex < originalWords.length; wordIndex += 1) {
    // Si el texto quedó recortado al final, ya no hay más tokens dibujados que revisar.
    if (drawnIndex >= drawnTokens.length) break;

    const expected = originalWords[wordIndex];
    const first = drawnTokens[drawnIndex];

    // Caso normal: la palabra entró completa en un solo renglón.
    if (first === expected) {
      drawnIndex += 1;
      continue;
    }

    // Si el token dibujado es solo el inicio de la palabra original, reúne los fragmentos siguientes.
    if (expected.startsWith(first) && first.length < expected.length) {
      const parts = [first];
      let combined = first;
      let next = drawnIndex + 1;
      while (combined.length < expected.length && next < drawnTokens.length) {
        const candidate = drawnTokens[next];
        if (!expected.startsWith(combined + candidate)) break;
        parts.push(candidate);
        combined += candidate;
        next += 1;
      }
      if (parts.length > 1) {
        warnings.push({ layer, index, code: "WORD_BROKEN", word: wordIndex, text: expected, parts });
        drawnIndex = next;
        continue;
      }
      // Un solo fragmento incompleto suele corresponder a texto recortado (TEXT_CLIPPED), no a un salto partido.
      drawnIndex += 1;
      continue;
    }

    // Si los tokens dejaron de alinearse con el texto original, detiene el recorrido para evitar falsos positivos.
    break;
  }

  return warnings;
}
