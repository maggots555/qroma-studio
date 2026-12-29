import { formatCountUpText } from "./motionCountUp";
import { canvasFontSpec } from "./typography";
import type { layoutWordText } from "./wordTextLayout";

/**
 * Proyección tipográfica pura para `countUp` dentro de `WordTextArtwork`.
 *
 * Cuando una capa de texto con `wordStyles` anima cifras numéricas (`countUp < 1`),
 * los dígitos proporcionales como `1` y `2` tienen distinto ancho. Si cada palabra conserva
 * su coordenada `x` del texto final, aparecen huecos visuales entre la cifra y su unidad
 * (p. ej. `"$174   M"`). Este módulo mide cada palabra animada con exactamente el mismo
 * `fontSize` final, conserva los espacios originales entre palabras y realinea el renglón
 * según `align` para que texto, pastillas y subrayados se muevan juntos sin saltos.
 */

export type WordTextLayoutResult = ReturnType<typeof layoutWordText>;

/** Función medidora de ancho en píxeles (inyectable en pruebas unitarias sin navegador). */
export type WordWidthMeasurer = (
  text: string,
  bold: boolean,
  italic: boolean,
  fontSize: number,
  family: string,
  tracking: number,
) => number;

let countUpMeasureCtx: CanvasRenderingContext2D | undefined;

/** Mide el ancho en píxeles de una palabra usando un contexto 2D fuera de pantalla. */
function measureWordWidthCanvas(
  text: string,
  bold: boolean,
  italic: boolean,
  fontSize: number,
  family: string,
  tracking: number,
): number {
  countUpMeasureCtx ??= document.createElement("canvas").getContext("2d") ?? undefined;
  if (!countUpMeasureCtx) return 0;
  countUpMeasureCtx.font = canvasFontSpec(family, bold, fontSize, italic);
  (countUpMeasureCtx as unknown as { letterSpacing?: string }).letterSpacing = `${fontSize * tracking}px`;
  return countUpMeasureCtx.measureText(text).width;
}

/**
 * Proyecta las palabras y renglones de `layout` al progreso `countUp` (`0..1`).
 * Cuando `countUp >= 1` devuelve el mismo `layout` sin costo ni cambios.
 */
export function projectWordTextCountUp(
  layout: WordTextLayoutResult,
  options: { width: number; align: "left" | "center" | "right" },
  countUp: number,
  measureWidth: WordWidthMeasurer = measureWordWidthCanvas,
): WordTextLayoutResult {
  if (countUp >= 1) return layout;

  let anyLineChanged = false;
  const projectedLines = layout.lines.map((line) => {
    if (!line.words.length) return line;
    const drawnTexts = line.words.map((word) => formatCountUpText(word.text, countUp));
    const lineHasChange = drawnTexts.some((txt, idx) => txt !== line.words[idx]!.text);
    if (!lineHasChange) return line;
    anyLineChanged = true;

    // Conserva los anchos de espacio exactos entre palabras originales del renglón.
    let cursorX = 0;
    const nextWords = line.words.map((word, idx) => {
      if (idx > 0) {
        const prev = line.words[idx - 1]!;
        const originalGap = Math.max(0, word.x - (prev.x + prev.width));
        cursorX += originalGap;
      }
      const nextText = drawnTexts[idx]!;
      const nextWidth = nextText === word.text
        ? word.width
        : measureWidth(nextText, word.bold, word.italic, word.fontSize, layout.family, layout.tracking);
      const nextWord = { ...word, text: nextText, x: cursorX, width: nextWidth };
      cursorX += nextWidth;
      return nextWord;
    });

    const nextLineWidth = cursorX;
    // Conserva sangrado izquierdo (p. ej. listas con viñeta) si la alineación es izquierda.
    const remaining = Math.max(0, options.width - nextLineWidth);
    const nextLineX = options.align === "center"
      ? remaining / 2
      : options.align === "right"
        ? remaining
        : line.x;

    return {
      ...line,
      text: drawnTexts.join(" "),
      x: nextLineX,
      width: nextLineWidth,
      words: nextWords,
    };
  });

  return anyLineChanged ? { ...layout, lines: projectedLines } : layout;
}
