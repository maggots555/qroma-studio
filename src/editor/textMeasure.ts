import Konva from "konva";
import { badgeTextBox, innerTextLayer } from "./badgeLayout";
import { isConnector } from "./connectors";
import { defaultLineHeight } from "./designs";
import { canvasFont, loadCanvasFonts } from "./fonts";
import {
  anchorOrigin, insetBox, insetOrigin, layerBounds, layerSelectionBounds, localBoxOnLayer, unionBounds,
  type AnchorPlace, type Bounds, type InsetSide,
} from "./layerLayout";
import { fontNames, type LayerData } from "./model";
import { layerContentBounds, type ContentZoneName } from "./shapeContentBox";
import { layoutCurvedText } from "./curvedTextLayout";
import { hasCurvedText } from "./textCurve";
import { fitTextSize, textFitSettings } from "./textFit";
import { effectiveVerticalAlign, verticalTextOffset, type TextVerticalAlign } from "./textVerticalAlign";
import { canvasFontSpec, hasItalicFace, konvaFontStyle } from "./typography";
import { acceptsWordStyles } from "./wordStyles";
import { hasWordText, layoutWordText } from "./wordTextLayout";

export type LocalWord = {
  index: number;
  text: string;
  line: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

/** Caja de cada renglón en el espacio local del nodo, con la misma alineación que usa Konva. */
export function konvaLineBoxes(node: Konva.Text) {
  const lines = node.textArr;
  const fontSize = node.fontSize();
  const lineHeightPx = fontSize * node.lineHeight();
  const padding = node.padding();
  const availableWidth = node.width() - padding * 2;
  const availableHeight = node.height() - padding * 2;
  const vertical = node.verticalAlign() as TextVerticalAlign;
  const top = padding + verticalTextOffset(availableHeight, lines.length * lineHeightPx, vertical);
  const alignment = node.align() === "right" ? 1 : node.align() === "center" ? 0.5 : 0;
  return lines.map(({ width }, index) => ({
    x: padding + (availableWidth - width) * alignment,
    y: top + index * lineHeightPx,
    width,
    height: lineHeightPx,
  }));
}

/**
 * Reparte un renglón de Konva en palabras.
 * Los espacios no tienen índice y la puntuación se queda con la palabra, igual que style-word.
 */
export function wordsOnTextNode(node: Konva.Text): LocalWord[] {
  const lines = konvaLineBoxes(node);
  const spacing = node.letterSpacing();
  let index = 0;
  const words: LocalWord[] = [];
  node.textArr.forEach((line, lineIndex) => {
    const box = lines[lineIndex];
    if (!box) return;
    const parts = line.text.match(/\s+|\S+/gu) ?? [];
    let cursor = box.x;
    for (const part of parts) {
      // Konva suma el espaciado una vez por carácter. La misma cuenta mantiene el cursor sobre el renglón.
      const glyphs = Array.from(part).length;
      const width = node.measureSize(part).width + (spacing ? spacing * glyphs : 0);
      if (/\S/u.test(part)) {
        words.push({
          index: index++, text: part, line: lineIndex,
          x: cursor, y: box.y, width, height: box.height,
        });
      }
      cursor += width;
    }
  });
  return words;
}

/** Arma el nodo con el que se dibuja un texto sin estilos por palabra, para medir sus palabras. */
function openPlainText(item: LayerData, verticalAlign: TextVerticalAlign) {
  const { fontFamily, fontStyle, lineHeight, tracking } = textFitSettings(item);
  const fontSize = fitTextSize(
    item.text, item.width, item.height, item.fontSize, fontFamily, fontStyle, lineHeight, tracking,
  );
  return new Konva.Text({
    text: item.text, width: item.width, height: item.height, fontSize, fontFamily, fontStyle,
    align: item.align, verticalAlign, lineHeight, letterSpacing: fontSize * tracking,
  });
}

/**
 * Devuelve los renglones realmente medidos (`text` y `width` en píxeles) de una capa de texto o distintivo,
 * o un arreglo vacío si el texto quedó recortado. Sirve para revisar palabras huérfanas desde el Inspector.
 */
export function localMeasuredLines(item: LayerData): Array<{ text: string; width: number }> {
  if (!item.text.trim() || !acceptsWordStyles(item)) return [];
  const inner = innerTextLayer(item);
  if (hasCurvedText(inner)) {
    const layout = layoutCurvedText(inner);
    return layout.fits ? layout.lines.map(({ text, width }) => ({ text, width })) : [];
  }
  if (hasWordText(inner)) {
    const layout = layoutWordText(inner);
    return layout.fits ? layout.lines.map(({ text, width }) => ({ text, width })) : [];
  }
  const node = openPlainText(inner, effectiveVerticalAlign(item));
  try {
    const lines = node.textArr.map(({ text, width }) => ({ text, width }));
    const clipped = lines.map(({ text }) => text).join("").replace(/\s/g, "") !== item.text.replace(/\s/g, "");
    return clipped ? [] : lines;
  } finally {
    node.destroy();
  }
}

/**
 * Devuelve la caja visual real (en coordenadas del anuncio) de los renglones dibujados de una capa de texto,
 * sin contar el espacio vacío sobrante de `item.height`. Devuelve `null` si no es texto o está vacío.
 * Comparte el mismo motor de medición local que `localMeasuredLines` para que el Inspector y `fit-container`
 * calculen exactamente los mismos márgenes que `qroma_medir`.
 */
export function localMeasuredTextBounds(item: LayerData): Bounds | null {
  if (item.kind !== "text" || !item.text.trim()) return null;
  let localLines: Bounds[];
  if (hasCurvedText(item)) {
    const layout = layoutCurvedText(item);
    const boxes = layout.lines.map((line) => line.bounds).filter((box) => box.width > 0);
    localLines = boxes.length ? boxes : [layout.bounds];
  } else if (hasWordText(item)) {
    const layout = layoutWordText(item);
    localLines = layout.lines
      .filter((line) => line.width > 0)
      .map((line) => ({ x: line.x, y: line.y, width: line.width, height: line.height }));
  } else {
    const node = openPlainText(item, effectiveVerticalAlign(item));
    try {
      localLines = konvaLineBoxes(node).filter((box) => box.width > 0);
    } finally {
      node.destroy();
    }
  }
  if (!localLines.length) return null;
  const projected = localLines.map((box) => localBoxOnLayer(item, box));
  return unionBounds(projected);
}

/** Devuelve las palabras en coordenadas locales de una capa de texto o distintivo sin imagen. */
export function localWordBoxes(item: LayerData): LocalWord[] {
  if (!item.text.trim() || !acceptsWordStyles(item)) return [];
  const offset = item.kind === "badge" ? badgeTextBox(item) : { x: 0, y: 0 };
  const inner = innerTextLayer(item);
  const shift = (word: LocalWord): LocalWord =>
    offset.x || offset.y ? { ...word, x: word.x + offset.x, y: word.y + offset.y } : word;
  if (hasCurvedText(inner)) {
    return layoutCurvedText(inner).words.map((word) => shift({
      index: word.index, text: word.text, line: word.line, ...word.bounds,
    }));
  }
  if (hasWordText(inner)) {
    return layoutWordText(inner).lines.flatMap((line, lineIndex) => line.words.map((word) => shift({
      index: word.index, text: word.text, line: lineIndex,
      x: line.x + word.x, y: line.y, width: word.width, height: line.height,
    })));
  }
  const node = openPlainText(inner, effectiveVerticalAlign(item));
  try {
    return wordsOnTextNode(node).map(shift);
  } finally {
    node.destroy();
  }
}

/**
 * Caja de la capa completa, de su zona útil interior (en globos, rectángulos con borde y formas contenedor
 * como sellos, círculos, boletos o marcos polaroid cuando `place` es `"inside"`, admitiendo además una `zone`
 * nombrada como `"stub"` o `"caption"`) o de una de sus palabras, en píxeles del diseño.
 * Sirve para anclar otra capa sin volver a dibujar el lienzo.
 */
export function referenceBox(
  item: LayerData,
  word?: number,
  place: AnchorPlace = "outside",
  zone?: ContentZoneName,
): Bounds {
  if (zone !== undefined && place !== "inside") throw Error("zone solo se usa con place inside.");
  if (zone !== undefined && word !== undefined) throw Error("No combines zone con word en el mismo anclaje.");
  if (word === undefined) {
    // Al anclar por dentro de un globo, viñeta con borde o forma contenedor, usa su caja segura interior (o zona elegida).
    if (place === "inside") {
      const contentBox = layerContentBounds(item, zone);
      if (contentBox) return contentBox;
    }
    return layerBounds(item);
  }
  if (!acceptsWordStyles(item)) throw Error("La palabra solo se usa cuando la referencia es texto o distintivo sin imagen.");
  const local = localWordBoxes(item).find((entry) => entry.index === word);
  if (!local) throw Error(`La capa «${item.name}» no tiene la palabra ${word}.`);
  return localBoxOnLayer(item, local);
}

/**
 * Calcula el parche de posición (y de tamaño cuando `fit` es true) para anclar `item` respecto a `target`,
 * sumando al final un desplazamiento fino opcional (`offsetX`, `offsetY`) en píxeles del anuncio.
 * Si `place` es `"inside"` sobre un globo o forma contenedor, usa su `contentBox` (o la subzona `zone` pedida).
 * Lo comparten `AnchorFields` en la pantalla del editor y `agentComposition` en recetas, BYOK y MCP.
 */
export function anchorLayerPatch(
  item: LayerData,
  target: LayerData,
  layers: readonly LayerData[],
  { side, place = "outside", gap, word, zone, fit = false, offsetX = 0, offsetY = 0 }: {
    side: InsetSide;
    place?: AnchorPlace;
    gap: number;
    word?: number;
    zone?: ContentZoneName;
    fit?: boolean;
    offsetX?: number;
    offsetY?: number;
  },
): { x: number; y: number; width?: number; height?: number } {
  if (side === "center" && place !== "inside") throw Error("center solo se usa con place inside.");
  if (fit && (place !== "inside" || side !== "center")) {
    throw Error("fit solo se usa con place inside y side center.");
  }
  if (zone !== undefined && place !== "inside") throw Error("zone solo se usa con place inside.");
  if (zone !== undefined && word !== undefined) throw Error("No combines zone con word en el mismo anclaje.");
  const box = isConnector(target) && word === undefined && zone === undefined
    ? layerSelectionBounds([target], layers)! : referenceBox(target, word, place, zone);
  const base = fit
    ? insetBox(item, box, gap)
    : place === "inside"
      ? insetOrigin(item, box, side, gap)
      : anchorOrigin(item, box, side === "center" ? "right" : side, gap);
  // Suma el desfase fino opcional en píxeles del anuncio sin alterar el tamaño ajustado por fit.
  return offsetX || offsetY ? { ...base, x: base.x + offsetX, y: base.y + offsetY } : base;
}

export type PhraseMeasure = {
  text: string;
  font: LayerData["font"];
  fontSize: number;
  bold: boolean;
  italic?: boolean;
  width?: number;
  tracking?: number;
  leading?: number;
};

/**
 * Mide una frase suelta, sin anuncio ni archivos.
 * Si llega width, el texto salta de renglón dentro de ese ancho. Si no, cada salto escrito es un renglón.
 */
export async function measurePhrase(input: PhraseMeasure) {
  if (!input.text.trim()) throw Error("La frase está vacía.");
  if (!fontNames.includes(input.font)) throw Error(`La fuente «${input.font}» no está en el catálogo.`);
  // La medición de Gemini también llega por HTTP. Una cadena "false" no debe activar la cursiva.
  if (input.italic !== undefined && typeof input.italic !== "boolean") throw Error("Para italic usa true o false.");
  if (input.italic && !hasItalicFace(input.font)) throw Error(`La fuente «${input.font}» no tiene cursiva.`);
  if (!(input.fontSize > 0) || input.fontSize > 8192) throw Error("El tamaño de la frase debe estar entre 0 y 8192 px.");
  const family = canvasFont(input.font);
  await loadCanvasFonts();
  // Carga y mide la misma variante para conservar el ancho real de la frase.
  const loaded = await document.fonts.load(canvasFontSpec(family, input.bold, input.fontSize, input.italic), input.text);
  if (!loaded.length) throw Error(`La fuente ${family} no está lista.`);
  const leading = input.leading ?? defaultLineHeight;
  const tracking = input.tracking ?? 0;
  // Sin ancho pedido, una caja muy ancha deja cada salto de línea escrito en su propio renglón.
  const boxWidth = input.width ?? 100000;
  const node = new Konva.Text({
    text: input.text,
    width: boxWidth,
    height: 100000,
    fontSize: input.fontSize,
    fontFamily: family,
    fontStyle: konvaFontStyle(input.bold, input.italic),
    align: "left",
    verticalAlign: "top",
    lineHeight: leading,
    letterSpacing: input.fontSize * (tracking / 100),
  });
  try {
    const lines = node.textArr.map(({ text, width }) => ({
      text,
      width: Number(width.toFixed(2)),
    }));
    const width = lines.reduce((wide, line) => Math.max(wide, line.width), 0);
    return {
      units: "px" as const,
      font: input.font,
      fontSize: input.fontSize,
      bold: input.bold,
      ...(input.italic !== undefined && { italic: input.italic }),
      width: Number(width.toFixed(2)),
      height: Number((lines.length * input.fontSize * leading).toFixed(2)),
      lines,
    };
  } finally {
    node.destroy();
  }
}
