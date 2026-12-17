import { diffArrays } from "diff";
import type { LayerData } from "./model";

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

/** Selector admitido por la operación `style-word`: posición numérica o palabra buscada. */
export type StyleWordSelector = {
  index?: number;
  match?: string;
  occurrence?: number;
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
 * Resuelve todos los índices de palabra (base cero) que coinciden con `index` o con `match`
 * (una sola palabra o una frase corta de palabras consecutivas, con `occurrence` opcional desde 1).
 * Busca primero respetando mayúsculas y solo flexibiliza a minúsculas si no hubo ninguna coincidencia.
 */
export function resolveStyleWordIndices(text: string, selector: StyleWordSelector): number[] {
  if (selector.index !== undefined) return [selector.index];
  const query = selector.match?.trim() ?? "";
  if (!query) throw Error("Indica index o match para elegir la palabra o frase.");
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
  if (starts.length === 0) throw Error(`No se encontró «${query}» en el texto de la capa.`);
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
 * Guarda el estilo de una palabra o frase consecutiva sobre el texto actual (elegida por índice o por `match`).
 * Valida primero que la capa sea de texto o distintivo sin imagen; un valor nulo restaura el ajuste de la capa.
 */
export function styleWord(
  item: LayerData,
  target: number | StyleWordSelector,
  patch: WordFormatPatch | null,
): StoredStyles | undefined {
  if (!acceptsWordStyles(item)) throw Error("El estilo por palabra se aplica a una capa de texto o a un distintivo sin imagen.");
  const indices = typeof target === "number" ? [target] : resolveStyleWordIndices(item.text, target);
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
    // Solo se guardan las propiedades que la palabra define por su cuenta.
    if (patch && (ink != null || bold != null || italic != null || fontSize != null || highlight != null || shadowColor != null)) {
      styles.set(index, {
        ...(ink != null && { ink }), ...(bold != null && { bold }),
        ...(italic != null && { italic }), ...(fontSize != null && { fontSize }),
        ...(highlight != null && { highlight }), ...(shadowColor != null && { shadowColor }),
      });
    } else {
      styles.delete(index);
    }
  }
  if (styles.size === 0) return undefined;
  return { text: item.text, words: [...styles].sort(([a], [b]) => a - b).map(([index, style]) => ({ index, ...style })) };
}
