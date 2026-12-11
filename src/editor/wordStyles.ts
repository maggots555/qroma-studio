import { diffArrays } from "diff";
import type { LayerData } from "./model";

type StoredStyles = NonNullable<LayerData["wordStyles"]>;
type WordStyle = StoredStyles["words"][number];
export type WordFormat = Omit<WordStyle, "index">;
export type WordFormatPatch = { [Key in keyof WordFormat]?: WordFormat[Key] | null };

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

/** Guarda el estilo de una palabra sobre el texto actual. Un valor nulo restaura el ajuste de la capa. */
export function styleWord(item: LayerData, index: number, patch: WordFormatPatch | null): StoredStyles | undefined {
  if (item.kind !== "text" || item.assetId) throw Error("El estilo por palabra se aplica a una capa de texto.");
  if (!Number.isInteger(index) || index < 0 || index >= textWords(item.text).length) {
    throw Error("No existe esa palabra en el texto de la capa.");
  }
  const styles = resolveWordStyles(item.text, item.wordStyles);
  const current = styles.get(index);
  const ink = patch?.ink === undefined ? current?.ink : patch.ink;
  const bold = patch?.bold === undefined ? current?.bold : patch.bold;
  const italic = patch?.italic === undefined ? current?.italic : patch.italic;
  const fontSize = patch?.fontSize === undefined ? current?.fontSize : patch.fontSize;
  const highlight = patch?.highlight === undefined ? current?.highlight : patch.highlight;
  const shadowColor = patch?.shadowColor === undefined ? current?.shadowColor : patch.shadowColor;
  // Solo se guardan las propiedades que la palabra define por su cuenta.
  if (patch && (ink != null || bold != null || italic != null || fontSize != null || highlight != null || shadowColor != null)) {
    styles.set(index, { ...(ink != null && { ink }), ...(bold != null && { bold }),
      ...(italic != null && { italic }), ...(fontSize != null && { fontSize }),
      ...(highlight != null && { highlight }), ...(shadowColor != null && { shadowColor }) });
  } else {
    styles.delete(index);
  }
  if (styles.size === 0) return undefined;
  return { text: item.text, words: [...styles].sort(([a], [b]) => a - b).map(([index, style]) => ({ index, ...style })) };
}
