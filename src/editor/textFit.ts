import Konva from "konva";
import { defaultLineHeight } from "./designs";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { layoutCurvedText } from "./curvedTextLayout";
import { hasCurvedText } from "./textCurve";
import { hasWordText, layoutWordText } from "./wordTextLayout";
import { fontFamilyStack, konvaFontStyle } from "./typography";

export type TextBoxRecommendation = { width: number; height: number };

/** Obtiene los atributos que usa Konva para ajustar y dibujar el texto normal. */
export function textFitSettings(item: LayerData) {
  return {
    fontFamily: fontFamilyStack(canvasFont(item.font)), fontStyle: konvaFontStyle(item.bold, item.italic),
    lineHeight: item.design?.leading ?? defaultLineHeight, tracking: (item.design?.tracking ?? 0) / 100,
  };
}

/** Confirma que los renglones de Konva conservan el texto original, sin contar espacios de ajuste. */
function containsText(probe: Konva.Text, content: string) {
  return probe.textArr.map((line) => line.text).join("").replace(/\s/g, "") === content;
}

/** Calcula el mayor tamaño de letra que cabe en la caja actual, en píxeles del anuncio. */
export function fitTextSize(
  text: string, width: number, height: number, fontSize: number, fontFamily: string, fontStyle: string,
  lineHeight: number, tracking: number,
) {
  const content = text.replace(/\s/g, "");
  if (!content) return fontSize;
  const probe = new Konva.Text({ text, width, height, fontSize, fontFamily, fontStyle, lineHeight });

  /** Comprueba que Konva dibuje todo el contenido con este tamaño y con la caja original. */
  function fits(size: number) {
    // El espaciado es una proporción de la letra. También se reduce si el texto necesita ajustarse.
    probe.setAttrs({ fontSize: size, letterSpacing: size * tracking });
    return containsText(probe, content);
  }

  try {
    if (fits(fontSize)) return fontSize;
    // Si falta texto, buscamos el tamaño mayor que cabe sin redimensionar la caja.
    let hi = Math.min(fontSize, height / lineHeight);
    if (fits(hi)) return hi;
    let lo = 0;
    while (hi - lo > 0.05) {
      const middle = (lo + hi) / 2;
      if (fits(middle)) lo = middle;
      else hi = middle;
    }
    // Evita un tamaño nulo incluso con cajas de menos de un píxel en un documento importado.
    return lo || hi;
  } finally {
    probe.destroy();
  }
}

/** Calcula una caja para el texto normal al tamaño solicitado y verifica el resultado con Konva. */
function plainTextBox(item: LayerData, content: string): TextBoxRecommendation | null {
  const { fontFamily, fontStyle, lineHeight, tracking } = textFitSettings(item);
  const probe = new Konva.Text({
    text: item.text, width: item.width, fontSize: item.fontSize,
    fontFamily, fontStyle, lineHeight, letterSpacing: item.fontSize * tracking,
  });
  try {
    let width = item.width;
    // Sin límite de altura, si siguen faltando caracteres, hace falta ensanchar la caja para dibujarlos.
    if (!containsText(probe, content)) {
      let low = item.width;
      let high = Math.max(low + 1, Math.ceil(probe.width("auto").width()));
      while (high - low > 1) {
        const candidate = Math.floor((low + high) / 2);
        // La caja final usa enteros al crecer. Una caja importada puede empezar con un ancho fraccionario.
        if (candidate <= low) break;
        if (containsText(probe.width(candidate), content)) high = candidate;
        else low = candidate;
      }
      width = Math.ceil(high);
      probe.width(width);
    }
    if (!containsText(probe, content)) return null;
    let height = Math.max(item.height, Math.ceil(probe.height()));
    // Comprueba la altura fija. Un píxel adicional absorbe diferencias de redondeo entre renglones.
    if (!containsText(probe.height(height), content)) height = Math.ceil(height + 1);
    return containsText(probe.height(height), content) ? { width, height } : null;
  } finally {
    probe.destroy();
  }
}

/** Calcula la caja a escala completa, incluidos los pesos y tamaños propios de cada palabra. */
function styledTextBox(item: LayerData): TextBoxRecommendation {
  let layout = layoutWordText(item, false);
  const longest = layout.lines.reduce((maximum, line) => Math.max(maximum, line.width), 0);
  // Una palabra que no cabe obliga a abrir el ancho. Después se recalculan los saltos con ese ancho.
  const width = longest > item.width ? Math.ceil(longest) : item.width;
  if (width !== item.width) layout = layoutWordText({ ...item, width }, false);
  return { width, height: Math.max(item.height, Math.ceil(layout.height)) };
}

/** Calcula la caja necesaria para un texto curvo a escala completa sin encogerse. */
function curvedTextBox(item: LayerData): TextBoxRecommendation {
  let full = layoutCurvedText(item, false);
  const width = Math.max(item.width, Math.ceil(full.bounds.width) + 2);
  // Al ensanchar la caja cambia el radio del arco; recalculamos la altura exacta para ese nuevo ancho.
  if (width !== item.width) full = layoutCurvedText({ ...item, width }, false);
  return {
    width,
    height: Math.max(item.height, Math.ceil(full.bounds.height) + 2),
  };
}

/** Recomienda ancho y alto en píxeles cuando una capa de texto independiente se dibuja con letra reducida. */
export function recommendTextBox(item: LayerData, drawnFontSize?: number): TextBoxRecommendation | null {
  const content = item.text.replace(/\s/g, "");
  if (item.kind !== "text" || item.assetId || !content) return null;
  const curved = hasCurvedText(item);
  const styled = hasWordText(item);
  // El informe ya conoce el tamaño dibujado. En el inspector se obtiene con el mismo ajuste del lienzo.
  if (drawnFontSize === undefined) {
    const { fontFamily, fontStyle, lineHeight, tracking } = textFitSettings(item);
    drawnFontSize = curved
      ? layoutCurvedText(item).fontSize
      : styled ? layoutWordText(item).fontSize : fitTextSize(
        item.text, item.width, item.height, item.fontSize, fontFamily, fontStyle, lineHeight, tracking,
      );
  }
  if (drawnFontSize >= item.fontSize) return null;
  const box = curved ? curvedTextBox(item) : styled ? styledTextBox(item) : plainTextBox(item, content);
  return box && (box.width > item.width || box.height > item.height) ? box : null;
}
