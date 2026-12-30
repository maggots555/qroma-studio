import { diffArrays } from "diff";
import type { LayerData } from "./model";
import { formatMissingStyleWordError } from "./wordMatchSuggestions";

/** Estilos de subrayado por palabra admitidos en `wordStyles` y en la operación `style-word`. */
export const wordUnderlineStyles = ["solid", "wavy", "marker"] as const;
export type WordUnderlineStyle = (typeof wordUnderlineStyles)[number];

/** Etiquetas en español para el selector de subrayado por palabra en el inspector. */
export const wordUnderlineStyleLabels: Record<WordUnderlineStyle, string> = {
  solid: "Línea sólida",
  wavy: "Ondulado",
  marker: "Marcador",
};

type StoredStyles = NonNullable<LayerData["wordStyles"]>;
type WordStyle = StoredStyles["words"][number];
export type WordFormat = Omit<WordStyle, "index">;
export type WordFormatPatch = { [Key in keyof WordFormat]?: WordFormat[Key] | null };

/** Indica si una capa admite estilos independientes por palabra (capas de texto y distintivos sin imagen). */
export function acceptsWordStyles(item: Pick<LayerData, "kind" | "assetId">): boolean {
  return !item.assetId && (item.kind === "text" || item.kind === "badge");
}

/** Divide el texto por espacios. La puntuación queda con la palabra que acompaña. */
export function textWords(text: string): string[] {
  return text.match(/\S+/gu) ?? [];
}

/** Rango de índices de palabra (base cero) que corresponde a un renglón escrito separado por saltos de línea. */
export type TextLineWordRange = {
  /** Índice del renglón escrito desde cero (el mismo que recibe `line` en `style-word`). */
  line: number;
  /** Texto original de ese renglón tal como se escribió. */
  text: string;
  /** Primer índice global de palabra en este renglón, o -1 si el renglón está vacío. */
  start: number;
  /** Último índice global de palabra en este renglón, o -1 si el renglón está vacío. */
  end: number;
  /** Lista ordenada de índices globales de palabra que pertenecen a este renglón. */
  indices: number[];
};

/**
 * Agrupa los índices globales de palabra por renglón escrito (`\n`, `\r\n`, `\u2028` o `\u2029`).
 * Lo comparten la receta (`style-word` con `line`) y el Inspector para que ambos cuenten renglones igual.
 */
export function textLineWordRanges(text: string): TextLineWordRange[] {
  const rawLines = text.split(/\r\n|[\r\n\u2028\u2029]/u);
  const ranges: TextLineWordRange[] = [];
  let cursor = 0;
  for (let lineIndex = 0; lineIndex < rawLines.length; lineIndex += 1) {
    const rawLine = rawLines[lineIndex];
    const words = textWords(rawLine);
    const start = words.length ? cursor : -1;
    const indices = words.map((_, offset) => cursor + offset);
    cursor += words.length;
    ranges.push({
      line: lineIndex,
      text: rawLine,
      start,
      end: words.length ? cursor - 1 : -1,
      indices,
    });
  }
  return ranges;
}

/** Ubica los estilos guardados en el texto actual, en índices de palabra desde cero. */
export function resolveWordStyles(text: string, stored?: StoredStyles) {
  const styles = new Map<number, WordFormat>();
  if (!stored?.words.length) return styles;
  const old = textWords(stored.text);
  const next = textWords(text);
  const original = new Map(stored.words.map(({ index, ...style }) => [index, style]));
  const shared = Math.min(old.length, next.length);
  let prefix = 0;
  let suffix = 0;
  // Separa los extremos intactos antes de comparar el tramo que cambió.
  while (prefix < shared && old[prefix] === next[prefix]) prefix++;
  while (suffix < shared - prefix && old[old.length - suffix - 1] === next[next.length - suffix - 1]) suffix++;

  let from = 0;
  let to = 0;

  /** Conserva el formato de las posiciones que se corresponden y avanza al siguiente tramo. */
  function copyStyles(oldEnd: number, newEnd: number) {
    const length = Math.min(oldEnd - from, newEnd - to);
    for (let offset = 0; offset < length; offset++) {
      const style = original.get(from + offset);
      if (style) styles.set(to + offset, style);
    }
    from = oldEnd;
    to = newEnd;
  }

  copyStyles(prefix, prefix);
  const oldEnd = old.length - suffix;
  const newEnd = next.length - suffix;
  // Un límite de 256 inserciones o borrados mantiene ágil el inspector con reescrituras largas.
  const changes = diffArrays(old.slice(prefix, oldEnd), next.slice(prefix, newEnd), { maxEditLength: 256 });
  let oldCursor = from;
  let newCursor = to;
  for (const { added, removed, count } of changes ?? []) {
    if (added) newCursor += count;
    else if (removed) oldCursor += count;
    else {
      // Entre las palabras que coinciden, las nuevas heredan la posición de las que reemplazan.
      copyStyles(oldCursor, newCursor);
      oldCursor += count;
      newCursor += count;
      copyStyles(oldCursor, newCursor);
    }
  }
  // Si la reescritura supera el límite, usa posiciones en el tramo central y conserva los extremos.
  copyStyles(oldEnd, newEnd);
  copyStyles(old.length, next.length);
  return styles;
}

/** Selector admitido por la operación `style-word`: posición numérica, palabra/frase buscada o renglón escrito. */
export type StyleWordSelector = {
  index?: number;
  match?: string;
  occurrence?: number;
  line?: number;
};

/** Quita signos de puntuación y símbolos solo en los extremos de una palabra, conservando su cuerpo. */
function stripEdgePunctuation(word: string): string {
  return word.replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, "");
}

/** Normaliza una palabra a minúsculas sin puntuación en los extremos para comparaciones flexibles. */
function normalizeMatchToken(word: string): string {
  return stripEdgePunctuation(word).toLocaleLowerCase("es");
}

/** Comprueba si una palabra del texto coincide con un token de búsqueda según el modo elegido. */
function tokenMatches(word: string, queryToken: string, caseSensitive: boolean): boolean {
  const strippedQuery = stripEdgePunctuation(queryToken);
  if (strippedQuery !== queryToken) {
    return caseSensitive
      ? word === queryToken
      : word.toLocaleLowerCase("es") === queryToken.toLocaleLowerCase("es");
  }
  return caseSensitive
    ? stripEdgePunctuation(word) === queryToken
    : normalizeMatchToken(word) === normalizeMatchToken(queryToken);
}

/**
 * Resuelve todos los índices de palabra (base cero) que coinciden con `index`, `line` (renglón escrito desde 0)
 * o `match` (una sola palabra o una frase corta de palabras consecutivas, con `occurrence` opcional desde 1).
 * Con `match`, busca primero respetando mayúsculas y solo flexibiliza a minúsculas si no hubo ninguna coincidencia.
 */
export function resolveStyleWordIndices(text: string, selector: StyleWordSelector): number[] {
  if (selector.index !== undefined) return [selector.index];
  if (selector.line !== undefined) {
    if (!Number.isInteger(selector.line) || selector.line < 0) {
      throw Error("line debe ser un entero mayor o igual a 0.");
    }
    const ranges = textLineWordRanges(text);
    if (selector.line >= ranges.length) {
      throw Error(`La capa solo tiene ${ranges.length} ${ranges.length === 1 ? "renglón" : "renglones"}; line usa índice desde 0.`);
    }
    const chosen = ranges[selector.line];
    if (!chosen.indices.length) {
      throw Error(`El renglón ${selector.line} está vacío y no tiene palabras.`);
    }
    return chosen.indices;
  }
  const query = selector.match?.trim() ?? "";
  if (!query) throw Error("Indica index, match o line para elegir la palabra, frase o renglón.");
  const occurrence = selector.occurrence ?? 1;
  if (!Number.isInteger(occurrence) || occurrence < 1) {
    throw Error("occurrence debe ser un entero mayor o igual a 1.");
  }
  const queryTokens = textWords(query);
  const words = textWords(text);

  /** Busca posiciones iniciales de secuencias contiguas que coinciden con `queryTokens`. */
  function findStarts(caseSensitive: boolean): number[] {
    const starts: number[] = [];
    const limit = words.length - queryTokens.length;
    for (let start = 0; start <= limit; start++) {
      let ok = true;
      for (let offset = 0; offset < queryTokens.length; offset++) {
        if (!tokenMatches(words[start + offset], queryTokens[offset], caseSensitive)) {
          ok = false;
          break;
        }
      }
      if (ok) starts.push(start);
    }
    return starts;
  }

  let starts = findStarts(true);
  if (!starts.length) starts = findStarts(false);

  if (starts.length >= occurrence) {
    const first = starts[occurrence - 1];
    return queryTokens.map((_, offset) => first + offset);
  }
  if (starts.length === 0) throw Error(formatMissingStyleWordError(text, query));
  throw Error(`Solo hay ${starts.length} coincidencia${starts.length === 1 ? "" : "s"} de «${query}» en el texto de la capa.`);
}

/**
 * Resuelve el primer índice de palabra (base cero) a partir de `index` o de `match` (+ `occurrence` opcional).
 * Conserva la firma de un solo índice para llamadas puntuales sobre una palabra.
 */
export function resolveStyleWordIndex(text: string, selector: StyleWordSelector): number {
  return resolveStyleWordIndices(text, selector)[0];
}

/**
 * Guarda el estilo de una palabra, un arreglo de índices, una frase consecutiva (`match`) o un renglón (`line`).
 * Valida primero que la capa sea de texto o distintivo sin imagen; un valor nulo restaura el ajuste de la capa.
 */
export function styleWord(
  item: LayerData,
  target: number | readonly number[] | StyleWordSelector,
  patch: WordFormatPatch | null,
): StoredStyles | undefined {
  if (!acceptsWordStyles(item)) throw Error("El estilo por palabra se aplica a una capa de texto o a un distintivo sin imagen.");
  const indices = typeof target === "number"
    ? [target]
    : Array.isArray(target)
      ? [...new Set(target)]
      : resolveStyleWordIndices(item.text, target as StyleWordSelector);
  if (!indices.length) throw Error("Selecciona al menos una palabra para aplicar el estilo.");
  const totalWords = textWords(item.text).length;
  const styles = resolveWordStyles(item.text, item.wordStyles);
  for (const index of indices) {
    if (!Number.isInteger(index) || index < 0 || index >= totalWords) {
      throw Error("No existe esa palabra en el texto de la capa.");
    }
    const current = styles.get(index);
    const ink = patch?.ink === undefined ? current?.ink : patch.ink;
    const bold = patch?.bold === undefined ? current?.bold : patch.bold;
    const italic = patch?.italic === undefined ? current?.italic : patch.italic;
    const fontSize = patch?.fontSize === undefined ? current?.fontSize : patch.fontSize;
    const highlight = patch?.highlight === undefined ? current?.highlight : patch.highlight;
    const shadowColor = patch?.shadowColor === undefined ? current?.shadowColor : patch.shadowColor;
    const underline = patch?.underline === undefined ? current?.underline : patch.underline;
    const underlineColor = patch?.underlineColor === undefined ? current?.underlineColor : patch.underlineColor;
    const strike = patch?.strike === undefined ? current?.strike : patch.strike;
    // Solo se guardan las propiedades que la palabra define por su cuenta.
    if (patch && (ink != null || bold != null || italic != null || fontSize != null || highlight != null || shadowColor != null || underline != null || underlineColor != null || strike != null)) {
      styles.set(index, {
        ...(ink != null && { ink }), ...(bold != null && { bold }),
        ...(italic != null && { italic }), ...(fontSize != null && { fontSize }),
        ...(highlight != null && { highlight }), ...(shadowColor != null && { shadowColor }),
        ...(underline != null && { underline }), ...(underlineColor != null && { underlineColor }),
        ...(strike != null && { strike }),
      });
    } else {
      styles.delete(index);
    }
  }
  if (styles.size === 0) return undefined;
  return { text: item.text, words: [...styles].sort(([a], [b]) => a - b).map(([index, style]) => ({ index, ...style })) };
}
