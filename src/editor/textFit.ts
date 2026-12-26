import Konva from "konva";
import { badgeOuterSizeForInner, innerTextLayer } from "./badgeLayout";
import { layoutCurvedText } from "./curvedTextLayout";
import { defaultLineHeight } from "./designs";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { hasCurvedText } from "./textCurve";
import { isTextRing } from "./textRing";
import { fontFamilyStack, konvaFontStyle } from "./typography";
import { acceptsWordStyles } from "./wordStyles";
import { hasWordText, layoutWordText } from "./wordTextLayout";

export type TextBoxRecommendation = { width: number; height: number };

/**
 * Causa principal del encogido automático (`TEXT_SHRUNK`):
 * - `height`: el alto de la caja no alcanza para los renglones actuales al tamaño pedido.
 * - `width`: al menos una palabra o carácter es más ancho que la caja al tamaño pedido.
 * - `wrap`: al tamaño pedido el texto salta a más renglones por falta de ancho y desborda el alto.
 */
export type TextShrinkCause = "height" | "width" | "wrap";

/** Diagnóstico completo cuando un texto o distintivo se dibuja más pequeño que su `fontSize` pedido. */
export type TextShrinkDiagnosis = {
  cause: TextShrinkCause;
  drawnLines: number;
  requestedLines: number;
  /** Mayor tamaño entero de letra que cabe en la caja actual (se omite si alguna palabra fija su propio `fontSize`). */
  recommendedFontSize?: number;
  recommendedBox?: TextBoxRecommendation;
  recommendedSameLinesBox?: TextBoxRecommendation;
};

type InnerShrinkPlan = {
  cause: TextShrinkCause;
  requestedLines: number;
  recommendedBox: TextBoxRecommendation | null;
  recommendedSameLinesBox: TextBoxRecommendation | null;
};

// Límite superior de ancho y alto de capa admitido por el documento v1.
const maxLayerSide = 8192;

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

/**
 * Calcula un `fontSize` recomendado menor al solicitado que cabe sin encogerse en la caja actual.
 * Prefiere un entero en píxeles para que la receta y el inspector queden limpios.
 */
function suggestedFontSize(drawnFontSize: number, requestedFontSize: number): number {
  const floored = Math.floor(drawnFontSize);
  if (floored >= 1 && floored < requestedFontSize) return floored;
  return Number(Math.max(0.1, Math.min(drawnFontSize, requestedFontSize - 0.1)).toFixed(2));
}

/** Cuenta cuántos renglones dibuja Konva en el texto normal con un tamaño ya ajustado. */
function plainDrawnLineCount(item: LayerData, drawnFontSize: number): number {
  const { fontFamily, fontStyle, lineHeight, tracking } = textFitSettings(item);
  const probe = new Konva.Text({
    text: item.text,
    width: item.width,
    height: item.height,
    fontSize: drawnFontSize,
    fontFamily,
    fontStyle,
    lineHeight,
    letterSpacing: drawnFontSize * tracking,
  });
  try {
    return Math.max(1, probe.textArr.length);
  } finally {
    probe.destroy();
  }
}

/** Verifica y devuelve el alto entero mínimo que conserva todo el texto de Konva con el ancho ya fijado en `probe`. */
function verifiedKonvaHeight(probe: Konva.Text, content: string, minHeight: number): number | null {
  let height = Math.max(minHeight, Math.ceil(probe.height()));
  // Comprueba la altura fija. Un píxel adicional absorbe diferencias de redondeo entre renglones.
  if (!containsText(probe.height(height), content)) height = Math.ceil(height + 1);
  return containsText(probe.height(height), content) ? height : null;
}

/**
 * Diagnostica un texto normal sin estilos por palabra ni curvatura.
 * Además de la caja manteniendo el ancho actual (`recommendedBox`), cuando el tamaño pedido agrega
 * saltos de renglón extra (`requestedLines > drawnLines`), calcula el ancho mínimo que conserva `drawnLines`.
 */
function diagnosePlainText(item: LayerData, content: string, drawnLines: number): InnerShrinkPlan {
  const { fontFamily, fontStyle, lineHeight, tracking } = textFitSettings(item);
  const probe = new Konva.Text({
    text: item.text, width: item.width, fontSize: item.fontSize,
    fontFamily, fontStyle, lineHeight, letterSpacing: item.fontSize * tracking,
  });
  try {
    let width = item.width;
    let widenedForWord = false;
    // Sin límite de altura, si siguen faltando caracteres, hace falta ensanchar la caja para dibujarlos.
    if (!containsText(probe, content)) {
      widenedForWord = true;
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
    if (!containsText(probe, content)) {
      return { cause: "width", requestedLines: drawnLines, recommendedBox: null, recommendedSameLinesBox: null };
    }
    const requestedLines = Math.max(1, probe.textArr.length);
    const height = verifiedKonvaHeight(probe, content, item.height);
    const recommendedBox = height !== null ? { width, height } : null;

    if (widenedForWord) {
      return { cause: "width", requestedLines, recommendedBox, recommendedSameLinesBox: null };
    }

    if (requestedLines > drawnLines) {
      // Usa una sonda limpia sin límite de altura para buscar el menor ancho que conserve <= drawnLines renglones.
      const wideProbe = new Konva.Text({
        text: item.text, width: item.width, fontSize: item.fontSize,
        fontFamily, fontStyle, lineHeight, letterSpacing: item.fontSize * tracking,
      });
      try {
        const unwrappedWidth = Math.ceil(wideProbe.width("auto").width());
        const upper = Math.min(maxLayerSide, Math.max(Math.ceil(item.width) + 1, unwrappedWidth));
        wideProbe.width(upper);
        let recommendedSameLinesBox: TextBoxRecommendation | null = null;
        if (containsText(wideProbe, content) && wideProbe.textArr.length <= drawnLines) {
          let low = Math.floor(item.width);
          let high = upper;
          while (high - low > 1) {
            const candidate = Math.floor((low + high) / 2);
            if (candidate <= low) break;
            wideProbe.width(candidate);
            if (containsText(wideProbe, content) && wideProbe.textArr.length <= drawnLines) high = candidate;
            else low = candidate;
          }
          wideProbe.width(high);
          const sameHeight = verifiedKonvaHeight(wideProbe, content, item.height);
          if (sameHeight !== null && high > item.width) {
            recommendedSameLinesBox = { width: high, height: sameHeight };
          }
        }
        return { cause: "wrap", requestedLines, recommendedBox, recommendedSameLinesBox };
      } finally {
        wideProbe.destroy();
      }
    }

    return { cause: "height", requestedLines, recommendedBox, recommendedSameLinesBox: null };
  } finally {
    probe.destroy();
  }
}

/**
 * Diagnostica un texto con estilos por palabra (`wordStyles`) a escala completa,
 * detectando también cuándo el tamaño solicitado agregó renglones extra por falta de ancho.
 */
function diagnoseStyledText(item: LayerData, drawnLines: number): InnerShrinkPlan {
  let layout = layoutWordText(item, false);
  const longest = layout.lines.reduce((maximum, line) => Math.max(maximum, line.width), 0);
  // Una palabra que no cabe obliga a abrir el ancho. Después se recalculan los saltos con ese ancho.
  const widenedForWord = longest > item.width;
  const width = widenedForWord ? Math.ceil(longest) : item.width;
  if (width !== item.width) layout = layoutWordText({ ...item, width }, false);
  const requestedLines = Math.max(1, layout.lines.length);
  const recommendedBox: TextBoxRecommendation = { width, height: Math.max(item.height, Math.ceil(layout.height)) };

  if (widenedForWord) {
    return { cause: "width", requestedLines, recommendedBox, recommendedSameLinesBox: null };
  }

  if (requestedLines > drawnLines) {
    const unwrapped = layoutWordText({ ...item, width: 100000 }, false);
    const maxLineW = unwrapped.lines.reduce((maximum, line) => Math.max(maximum, line.width), 0);
    const upper = Math.min(maxLayerSide, Math.max(Math.ceil(item.width) + 1, Math.ceil(maxLineW)));
    const check = (candidateWidth: number) => {
      const trial = layoutWordText({ ...item, width: candidateWidth }, false);
      const ok = trial.lines.length <= drawnLines && trial.lines.every((line) => line.width <= candidateWidth);
      return { ok, height: trial.height };
    };
    let recommendedSameLinesBox: TextBoxRecommendation | null = null;
    if (check(upper).ok) {
      let low = Math.floor(item.width);
      let high = upper;
      while (high - low > 1) {
        const candidate = Math.floor((low + high) / 2);
        if (candidate <= low) break;
        if (check(candidate).ok) high = candidate;
        else low = candidate;
      }
      const finalCheck = check(high);
      if (high > item.width) {
        recommendedSameLinesBox = { width: high, height: Math.max(item.height, Math.ceil(finalCheck.height)) };
      }
    }
    return { cause: "wrap", requestedLines, recommendedBox, recommendedSameLinesBox };
  }

  return { cause: "height", requestedLines, recommendedBox, recommendedSameLinesBox: null };
}

/** Diagnostica un texto curvo en arco o sello circular 360° a escala completa sin encogerse. */
function diagnoseCurvedText(item: LayerData, drawnLines: number): InnerShrinkPlan {
  let full = layoutCurvedText(item, false);
  if (isTextRing(item)) {
    const lineLen = full.lines[0]?.width ?? 0;
    const minDiameter = Math.ceil(lineLen / (0.96 * Math.PI) + item.fontSize * 2.2) + 4;
    const width = Math.max(item.width, minDiameter);
    const height = Math.max(item.height, minDiameter);
    return {
      cause: width > item.width ? "width" : "height",
      requestedLines: 1,
      recommendedBox: { width, height },
      recommendedSameLinesBox: null,
    };
  }
  const width = Math.max(item.width, Math.ceil(full.bounds.width) + 2);
  // Al ensanchar la caja cambia el radio del arco; recalculamos la altura exacta para ese nuevo ancho.
  if (width !== item.width) full = layoutCurvedText({ ...item, width }, false);
  const requestedLines = Math.max(1, full.lines.length);
  const recommendedBox: TextBoxRecommendation = {
    width,
    height: Math.max(item.height, Math.ceil(full.bounds.height) + 2),
  };
  const cause: TextShrinkCause = width > item.width ? "width" : requestedLines > drawnLines ? "wrap" : "height";
  return { cause, requestedLines, recommendedBox, recommendedSameLinesBox: null };
}

/** Convierte una caja recomendada de área interior a dimensiones exteriores de la capa cuando se trata de un distintivo. */
function mapInnerBoxToLayer(item: LayerData, innerBox: TextBoxRecommendation | null): TextBoxRecommendation | undefined {
  if (!innerBox) return undefined;
  const outer = item.kind === "badge"
    ? badgeOuterSizeForInner(item, innerBox.width, innerBox.height)
    : innerBox;
  return outer.width > item.width || outer.height > item.height ? outer : undefined;
}

/**
 * Tolerancia subpíxel (px) al detectar `TEXT_SHRUNK`: ajustes mínimos por redondeo de métricas
 * de fuente (p. ej. `0.55 px`) no se reportan como encogido real.
 */
export const textShrinkSubpixelTolerancePx = 0.6;

/**
 * Diagnostica por qué una capa de texto o distintivo se encogió (`TEXT_SHRUNK`), reportando su causa
 * (`height`, `width` o `wrap`), los renglones dibujados frente a los del tamaño solicitado,
 * el tamaño de letra recomendado que cabe sin encogerse y las cajas sugeridas (incluyendo el ancho
 * mínimo para conservar el número de renglones cuando hubo un salto extra por ancho).
 */
export function diagnoseTextShrink(
  item: LayerData,
  drawnFontSize?: number,
  drawnLinesCount?: number,
): TextShrinkDiagnosis | null {
  const content = item.text.replace(/\s/g, "");
  if (!acceptsWordStyles(item) || !content) return null;
  const inner = innerTextLayer(item);
  const curved = hasCurvedText(inner);
  const styled = hasWordText(inner);

  let resolvedFontSize = drawnFontSize;
  let resolvedDrawnLines = drawnLinesCount;
  if (resolvedFontSize === undefined || resolvedDrawnLines === undefined) {
    if (curved) {
      const drawn = layoutCurvedText(inner);
      resolvedFontSize ??= drawn.fontSize;
      resolvedDrawnLines ??= Math.max(1, drawn.lines.length);
    } else if (styled) {
      const drawn = layoutWordText(inner);
      resolvedFontSize ??= drawn.fontSize;
      resolvedDrawnLines ??= Math.max(1, drawn.lines.length);
    } else {
      const { fontFamily, fontStyle, lineHeight, tracking } = textFitSettings(inner);
      resolvedFontSize ??= fitTextSize(
        inner.text, inner.width, inner.height, inner.fontSize, fontFamily, fontStyle, lineHeight, tracking,
      );
      resolvedDrawnLines ??= plainDrawnLineCount(inner, resolvedFontSize);
    }
  }
  if (resolvedFontSize >= item.fontSize) return null;

  const plan = curved
    ? diagnoseCurvedText(inner, resolvedDrawnLines)
    : styled
      ? diagnoseStyledText(inner, resolvedDrawnLines)
      : diagnosePlainText(inner, content, resolvedDrawnLines);

  const recommendedBox = mapInnerBoxToLayer(item, plan.recommendedBox);
  const recommendedSameLinesBox = mapInnerBoxToLayer(item, plan.recommendedSameLinesBox);

  // Si alguna palabra fija su propio fontSize, bajar solo el tamaño base de la capa no garantiza quitar el encogido.
  const hasWordFontSizeOverride = Boolean(item.wordStyles?.words.some((word) => word.fontSize !== undefined));

  return {
    cause: plan.cause,
    drawnLines: resolvedDrawnLines,
    requestedLines: plan.requestedLines,
    ...(!hasWordFontSizeOverride && { recommendedFontSize: suggestedFontSize(resolvedFontSize, item.fontSize) }),
    ...(recommendedBox && { recommendedBox }),
    ...(recommendedSameLinesBox && { recommendedSameLinesBox }),
  };
}

/** Recomienda ancho y alto en píxeles cuando una capa de texto o distintivo se dibuja con letra reducida. */
export function recommendTextBox(item: LayerData, drawnFontSize?: number): TextBoxRecommendation | null {
  return diagnoseTextShrink(item, drawnFontSize)?.recommendedBox ?? null;
}
