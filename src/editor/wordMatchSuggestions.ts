/**
 * Sugerencias de texto cercano cuando `style-word` o `anchor` con `match` no encuentran
 * una palabra o frase exacta dentro de una capa.
 *
 * Evalúa ventanas contiguas de palabras del texto real tolerando mayúsculas, puntuación en bordes,
 * acentos y pequeñas diferencias de edición (p. ej. `"el reto"` → `"del reto"` o `"petroleo"` → `"petróleo"`),
 * para devolver errores accionables que permitan corregir la receta en un solo intento.
 */

/** Quita acentos, mayúsculas y signos en bordes de cada palabra para comparar similitud textual. */
function foldForSimilarity(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es")
    .replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
}

/** Calcula la distancia de edición Levenshtein entre dos cadenas cortas ya normalizadas. */
function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
  }
  return prev[b.length];
}

/** Quita solo signos de cierre/apertura sobrantes al sugerir un tramo de palabras real del texto. */
function cleanSuggestedSpan(span: string): string {
  return span.replace(/^[«»"“”'‘’()[\],;:]+|[«»"“”'‘’()[\],;:]+$/gu, "").trim() || span.trim();
}

/**
 * Busca hasta `maxSuggestions` tramos contiguos del texto real de la capa que más se parezcan a `query`.
 * Devuelve las cadenas tal como aparecen en la capa para copiarlas directo en `match`.
 */
export function suggestClosestTextSpans(
  text: string,
  query: string,
  maxSuggestions = 2,
): string[] {
  const words = text.match(/\S+/gu) ?? [];
  const queryWords = query.match(/\S+/gu) ?? [];
  const foldedQuery = foldForSimilarity(query);
  if (!words.length || !queryWords.length || !foldedQuery) return [];

  // Explora ventanas del mismo tamaño que la búsqueda y ±1 palabra para detectar prefijos o artículos faltantes.
  const minSpan = Math.max(1, queryWords.length - 1);
  const maxSpan = Math.min(words.length, queryWords.length + 1);
  const candidates: Array<{ span: string; folded: string; start: number; end: number; score: number }> = [];

  for (let spanLen = minSpan; spanLen <= maxSpan; spanLen += 1) {
    for (let start = 0; start <= words.length - spanLen; start += 1) {
      const rawSpan = words.slice(start, start + spanLen).join(" ");
      const displaySpan = cleanSuggestedSpan(rawSpan);
      const foldedSpan = foldForSimilarity(displaySpan);
      if (!foldedSpan) continue;

      const maxLen = Math.max(foldedQuery.length, foldedSpan.length);
      const minLen = Math.min(foldedQuery.length, foldedSpan.length);
      let score: number;
      if (foldedSpan === foldedQuery) {
        // Coincidencia exacta ignorando acentos/puntuación (p. ej. "petroleo" → "petróleo").
        score = 0;
      } else if (
        (foldedSpan.includes(foldedQuery) || foldedQuery.includes(foldedSpan)) &&
        minLen / maxLen >= 0.6
      ) {
        // Subcadena directa de tamaño comparable (p. ej. "el reto" dentro de "del reto", sin artículos sueltos como "el").
        const lengthDiff = Math.abs(foldedSpan.length - foldedQuery.length);
        score = 0.05 + (lengthDiff / maxLen) * 0.35;
      } else {
        const dist = levenshtein(foldedQuery, foldedSpan);
        score = dist / maxLen;
      }

      // Descarta coincidencias demasiado lejanas para no sugerir palabras sin relación.
      const maxAllowedScore = foldedQuery.length <= 4 ? 0.35 : 0.46;
      if (score <= maxAllowedScore) {
        // Leve preferencia por mantener el mismo número de palabras que la consulta original.
        const lengthPenalty = Math.abs(spanLen - queryWords.length) * 0.03;
        candidates.push({
          span: displaySpan,
          folded: foldedSpan,
          start,
          end: start + spanLen - 1,
          score: score + lengthPenalty,
        });
      }
    }
  }

  candidates.sort((a, b) => a.score - b.score || a.span.length - b.span.length);
  const picked: Array<(typeof candidates)[number]> = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (seen.has(candidate.folded)) continue;
    // Evita sugerir un subtramo del mismo fragmento ya elegido (ej. "reto" junto a "del reto").
    const overlapsPicked = picked.some((chosen) => candidate.start <= chosen.end && candidate.end >= chosen.start);
    if (overlapsPicked) continue;
    // Si ya hay una coincidencia casi exacta, omite alternativas notablemente peores.
    if (picked.length > 0 && picked[0]!.score <= 0.16 && candidate.score > picked[0]!.score + 0.12) continue;
    seen.add(candidate.folded);
    picked.push(candidate);
    if (picked.length >= maxSuggestions) break;
  }
  return picked.map((entry) => entry.span);
}

/**
 * Construye el mensaje de error cuando `match` no aparece en la capa, agregando sugerencias
 * de tramos cercanos (o un extracto corto del texto disponible si no hubo ningún parecido).
 */
export function formatMissingStyleWordError(text: string, query: string): string {
  const base = `No se encontró «${query}» en el texto de la capa.`;
  const suggestions = suggestClosestTextSpans(text, query, 2);
  if (suggestions.length === 1) {
    return `${base} ¿Quisiste decir «${suggestions[0]}»?`;
  }
  if (suggestions.length >= 2) {
    return `${base} ¿Quisiste decir «${suggestions[0]}» o «${suggestions[1]}»?`;
  }
  const compact = text.replace(/\s+/gu, " ").trim();
  if (compact && compact.length <= 100) {
    return `${base} Texto disponible: «${compact}».`;
  }
  return base;
}
