import type { AnchorPlace, Bounds, InsetSide } from "./layerLayout";
import type { LayerData } from "./model";
import { acceptsWordStyles, resolveStyleWordIndices } from "./wordStyles";

/** Caja local de una palabra medida dentro de una capa de texto o distintivo sin imagen. */
export type MeasuredLocalWord = {
  index: number;
  text: string;
  line: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

/** Objetivo tipográfico calculado desde las palabras realmente dibujadas (`ink` o `lastLine`). */
export type TextTargetMode = "ink" | "lastLine";

/** Selector de tramo de texto admitido por `anchor`: índice de palabra, frase consecutiva, renglón escrito o área dibujada. */
export type TextSpanSelector = {
  word?: number;
  match?: string;
  occurrence?: number;
  line?: number;
  textTarget?: TextTargetMode;
};

/** Redondea una medida en píxeles a centésimas para evitar ruido de punto flotante. */
function roundPx(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Indica si el selector pide un tramo de texto concreto (`word`, `match`, `line` o `textTarget`). */
export function hasTextSpanSelector(selector: TextSpanSelector): boolean {
  return selector.word !== undefined
    || selector.match !== undefined
    || selector.line !== undefined
    || selector.textTarget !== undefined;
}

/**
 * Valida que los selectores de tramo de texto no se mezclen entre sí ni con `zone`,
 * y que `occurrence` se use únicamente junto con `match`.
 */
export function validateTextSpanSelector(
  selector: TextSpanSelector & { zone?: string },
): void {
  const count =
    Number(selector.word !== undefined) +
    Number(selector.match !== undefined) +
    Number(selector.line !== undefined) +
    Number(selector.textTarget !== undefined) +
    Number(selector.zone !== undefined);
  if (count > 1) {
    throw Error("Usa solo un selector entre word, match, line, textTarget o zone en el mismo anclaje.");
  }
  if (selector.occurrence !== undefined && selector.match === undefined) {
    throw Error("occurrence solo se usa junto con match.");
  }
}

/**
 * Resuelve la caja envolvente local (en píxeles internos de `item`) de una palabra (`word`),
 * una frase consecutiva (`match` + `occurrence` opcional), un renglón escrito (`line`),
 * el bloque de tinta visible completo (`textTarget: "ink"`) o el último renglón dibujado
 * (`textTarget: "lastLine"`).
 * Reutiliza `resolveStyleWordIndices` de `wordStyles.ts` para que `anchor` y `style-word`
 * interpreten exactamente igual mayúsculas, puntuación en bordes y saltos de línea.
 */
export function resolveTextSpanLocalBox(
  item: Pick<LayerData, "name" | "kind" | "assetId" | "text">,
  words: readonly MeasuredLocalWord[],
  selector: TextSpanSelector,
): Bounds {
  validateTextSpanSelector(selector);
  if (!acceptsWordStyles(item)) {
    throw Error("word, match, line y textTarget solo se usan cuando la referencia es texto o distintivo sin imagen.");
  }
  let matched: MeasuredLocalWord[] = [];
  if (selector.textTarget !== undefined) {
    if (!words.length) {
      throw Error(`La capa «${item.name}» no tiene palabras visibles para medir ${selector.textTarget}.`);
    }
    if (selector.textTarget === "ink") {
      // Toma el envolvente exacto de todas las palabras dibujadas, descartando el aire vacío de la caja.
      matched = [...words];
    } else {
      // El último renglón dibujado respeta tanto saltos manuales como el ajuste automático de línea.
      const lastLine = Math.max(...words.map((entry) => entry.line));
      matched = words.filter((entry) => entry.line === lastLine);
    }
  } else {
    const indices = resolveStyleWordIndices(item.text, {
      index: selector.word,
      match: selector.match,
      occurrence: selector.occurrence,
      line: selector.line,
    });
    const byIndex = new Map(words.map((entry) => [entry.index, entry]));
    for (const index of indices) {
      const found = byIndex.get(index);
      if (!found) {
        throw Error(`La capa «${item.name}» no tiene la palabra ${index} visible en su caja.`);
      }
      matched.push(found);
    }
  }
  const minX = Math.min(...matched.map((entry) => entry.x));
  const minY = Math.min(...matched.map((entry) => entry.y));
  const maxX = Math.max(...matched.map((entry) => entry.x + entry.width));
  const maxY = Math.max(...matched.map((entry) => entry.y + entry.height));
  return {
    x: roundPx(minX),
    y: roundPx(minY),
    width: Math.max(1, roundPx(maxX - minX)),
    height: Math.max(1, roundPx(maxY - minY)),
  };
}

/** Comprueba si dos ángulos en grados coinciden (módulo 360°) dentro de 1 grado de tolerancia. */
function sameRotation(a: number, b: number): boolean {
  const diff = Math.abs((((a - b) % 360) + 360) % 360);
  return diff <= 1 || diff >= 359;
}

/**
 * Calcula el ancho objetivo (en píxeles del anuncio, entre 1 y 8192) para `anchor` con `fitWidth: true`.
 * Si `layer` comparte rotación con `target` y existe un ancho local exacto del tramo de texto, usa ese
 * ancho real para que un subrayado o resaltador inclinado no se infle con el AABB del giro.
 * Cuando se centra por dentro (`place: "inside"` + `side: "center"`), descuenta `gap` por ambos lados.
 */
export function anchorSpanTargetWidth({
  item,
  target,
  targetBox,
  localSpanWidth,
  place,
  side,
  gap,
}: {
  item: Pick<LayerData, "rotation">;
  target: Pick<LayerData, "rotation">;
  targetBox: Bounds;
  localSpanWidth?: number;
  place: AnchorPlace;
  side: InsetSide;
  gap: number;
}): number {
  const baseWidth = localSpanWidth !== undefined && sameRotation(item.rotation, target.rotation)
    ? localSpanWidth
    : targetBox.width;
  const pad = place === "inside" && side === "center" ? Math.max(0, gap) : 0;
  return Math.min(8192, Math.max(1, roundPx(baseWidth - pad * 2)));
}
