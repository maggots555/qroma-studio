import { bulletPrefixRunsAt, hasBulletHangingIndent, maxBulletIndentRatio } from "./bulletHangingIndent";
import { defaultLineHeight } from "./designs";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { acceptsWordStyles, resolveWordStyles, type WordUnderlineStyle } from "./wordStyles";
import { computeBalancedBreaks, isTextBalanced } from "./textBalance";
import { effectiveVerticalAlign, verticalTextOffset } from "./textVerticalAlign";
import { canvasFontSpec } from "./typography";

type Run = {
  text: string;
  index: number;
  ink: string;
  /** true cuando la palabra recibió un color propio en `wordStyles` y no debe heredar el degradado de la capa. */
  customInk?: boolean;
  bold: boolean;
  italic: boolean;
  requestedSize: number;
  highlight?: string;
  shadowColor?: string;
  underline?: WordUnderlineStyle;
  underlineColor?: string;
  strike?: boolean;
};
type DrawnWord = Run & { x: number; width: number; fontSize: number };
type Line = { text: string; x: number; y: number; width: number; height: number; baseline: number; words: DrawnWord[] };
type Widths = { width: number; ascent: number; descent: number };

// Este contexto solo mide. El contexto del lienzo dibuja con los mismos atributos.
let measuring: CanvasRenderingContext2D | undefined;

/** Distingue el texto o distintivo compuesto por palabras (con estilos o listas con sangría francesa) del texto plano de Konva. */
export function hasWordText(item: LayerData) {
  return acceptsWordStyles(item) && (Boolean(item.wordStyles?.words.length) || hasBulletHangingIndent(item));
}

/** Divide el texto en palabras, espacios y saltos conservando los índices usados por el inspector. */
function styledRuns(item: LayerData): Run[] {
  const formats = resolveWordStyles(item.text, item.wordStyles);
  let index = 0;
  const runs = item.text.match(/\r\n|[\r\n\u2028\u2029]|[^\S\r\n\u2028\u2029]+|\S+/gu) ?? [];
  return runs.map((text) => {
    // Los espacios heredan la apariencia general y no ocupan un índice de palabra.
    const word = /\S/u.test(text) ? index++ : -1;
    const format = formats.get(word);
    return {
      text, index: word, ink: format?.ink ?? item.ink,
      ...(format?.ink !== undefined && { customInk: true }),
      bold: format?.bold ?? item.bold, italic: format?.italic ?? item.italic ?? false,
      requestedSize: format?.fontSize ?? item.fontSize,
      ...(format?.highlight && { highlight: format.highlight }),
      ...(format?.shadowColor && { shadowColor: format.shadowColor }),
      ...(format?.underline && { underline: format.underline }),
      ...(format?.underlineColor && { underlineColor: format.underlineColor }),
      ...(format?.strike && { strike: true }),
    };
  });
}

/** Calcula los renglones y su altura en píxeles, con ajuste de escala o conservando el tamaño solicitado. */
export function layoutWordText(item: LayerData, fitToBox = true) {
  const family = canvasFont(item.font);
  const tracking = (item.design?.tracking ?? 0) / 100;
  const leading = item.design?.leading ?? defaultLineHeight;
  const runs = styledRuns(item);
  const largest = runs.reduce((size, run) => Math.max(size, run.requestedSize), item.fontSize);
  measuring ??= document.createElement("canvas").getContext("2d")!;
  const ctx = measuring;
  ctx.textBaseline = "alphabetic";

  /** Distribuye todas las palabras a una escala dada, usando su línea base común por renglón. */
  function arrange(scale: number) {
    const lines: Line[] = [];
    let y = 0;
    let width = 0;
    let gap = 0;
    let text = "";
    let spaces = "";
    let ascent = 0;
    let descent = 0;
    let size = 0;
    let words: DrawnWord[] = [];
    // Estado de sangría francesa para párrafos de lista (`• `, `- `, etc.) en texto alineado a la izquierda.
    const hangingEnabled = hasBulletHangingIndent(item);
    let paraContinuationIndent = 0;
    let isFirstLineOfPara = true;
    const memo = new Map<string, Widths>();

    /** Devuelve el sangrado izquierdo efectivo del renglón actual (0 en la línea de la viñeta o sin lista). */
    const activeLineIndent = () => (hangingEnabled && !isFirstLineOfPara ? paraContinuationIndent : 0);
    /** Ancho disponible real del renglón actual tras descontar la sangría francesa en líneas envueltas. */
    const activeMaxWidth = () => Math.max(1, item.width - activeLineIndent());
    /** Calcula el ancho exacto del marcador y espacio de un párrafo que inicia en `startIdx`. */
    const computeParaIndent = (startIdx: number) => {
      if (!hangingEnabled) return 0;
      let endIdx = startIdx;
      while (endIdx < runs.length && !/^[\r\n\u2028\u2029]/u.test(runs[endIdx]!.text)) endIdx += 1;
      const prefix = bulletPrefixRunsAt(runs, startIdx, endIdx);
      if (!prefix) return 0;
      const markerW = measure(prefix.marker.text, prefix.marker.bold, prefix.marker.italic, prefix.marker.requestedSize * scale).width;
      const spaceW = measure(prefix.space.text, prefix.space.bold, prefix.space.italic, prefix.space.requestedSize * scale).width;
      return Math.min(item.width * maxBulletIndentRatio, markerW + spaceW);
    };
    paraContinuationIndent = computeParaIndent(0);

    /** Mide cada combinación de cadena, tamaño y variante una vez en este intento. */
    function measure(value: string, bold: boolean, italic: boolean, fontSize: number) {
      const font = canvasFontSpec(family, bold, fontSize, italic);
      const key = font + "\0" + value;
      const cached = memo.get(key);
      if (cached) return cached;
      ctx.font = font;
      ctx.letterSpacing = fontSize * tracking + "px";
      const metrics = ctx.measureText(value);
      const dimensions = { width: metrics.width, ascent: metrics.actualBoundingBoxAscent, descent: metrics.actualBoundingBoxDescent };
      memo.set(key, dimensions);
      return dimensions;
    }

    /** Alinea el renglón completo y reserva altura para sus palabras más altas. */
    function finishLine(endsParagraph = false) {
      const height = Math.max((size || item.fontSize * scale) * leading, ascent + descent);
      const indent = activeLineIndent();
      const remaining = Math.max(0, item.width - width);
      const x = indent > 0
        ? indent
        : (item.align === "center" ? remaining / 2 : item.align === "right" ? remaining : 0);
      const baseline = y + (height - ascent - descent) / 2 + ascent;
      lines.push({ text, x, y, width, height, baseline, words });
      y += height;
      width = gap = ascent = descent = size = 0;
      text = spaces = "";
      words = [];
      isFirstLineOfPara = endsParagraph;
    }

    // Un espacio inseparable (\u00a0 o \u202f) une dos palabras en el mismo bloque indivisible al envolver renglones.
    const nonBreakingSpace = /^[\u00a0\u202f]+$/u;
    const balanceActive = isTextBalanced(item);

    // Cuando textBalance está activo, precalcula qué índices de run deben iniciar un renglón balanceado por párrafo.
    const forcedBreaks = new Set<number>();
    if (balanceActive) {
      let paraStart = 0;
      while (paraStart < runs.length) {
        let paraEnd = paraStart;
        while (paraEnd < runs.length && !/^[\r\n\u2028\u2029]/u.test(runs[paraEnd]!.text)) paraEnd += 1;
        // Conserva el ritmo natural de las listas con sangría francesa sin forzar cortes de párrafo balanceado.
        if (hangingEnabled && bulletPrefixRunsAt(runs, paraStart, paraEnd)) {
          paraStart = paraEnd + 1;
          continue;
        }
        const clusterStarts: number[] = [];
        const clusterWidths: number[] = [];
        const gapWidths: number[] = [];
        let pendingGap = 0;
        let idx = paraStart;
        while (idx < paraEnd) {
          const run = runs[idx]!;
          const fontSize = run.requestedSize * scale;
          const metrics = measure(run.text, run.bold, run.italic, fontSize);
          if (run.index < 0) {
            pendingGap += metrics.width;
            idx += 1;
            continue;
          }
          if (clusterStarts.length > 0) gapWidths.push(pendingGap);
          pendingGap = 0;
          clusterStarts.push(idx);
          let clusterWidth = metrics.width;
          while (idx + 2 < paraEnd) {
            const spaceRun = runs[idx + 1]!;
            const nextWord = runs[idx + 2]!;
            if (spaceRun.index >= 0 || !nonBreakingSpace.test(spaceRun.text) || nextWord.index < 0) break;
            clusterWidth += measure(spaceRun.text, spaceRun.bold, spaceRun.italic, spaceRun.requestedSize * scale).width
              + measure(nextWord.text, nextWord.bold, nextWord.italic, nextWord.requestedSize * scale).width;
            idx += 2;
          }
          clusterWidths.push(clusterWidth);
          idx += 1;
        }
        const cuts = computeBalancedBreaks(clusterWidths, gapWidths, item.width);
        if (cuts) {
          for (const cut of cuts) {
            const runIdx = clusterStarts[cut];
            if (runIdx !== undefined) forcedBreaks.add(runIdx);
          }
        }
        paraStart = paraEnd + 1;
      }
    }

    for (let runIndex = 0; runIndex < runs.length; runIndex += 1) {
      const run = runs[runIndex];
      if (/^[\r\n\u2028\u2029]/u.test(run.text)) {
        finishLine(true);
        paraContinuationIndent = computeParaIndent(runIndex + 1);
        continue;
      }
      const fontSize = run.requestedSize * scale;
      const metrics = measure(run.text, run.bold, run.italic, fontSize);
      if (run.index < 0) {
        gap += metrics.width;
        spaces += run.text;
        continue;
      }
      // Calcula el ancho completo del bloque unido por espacios inseparables (ej. "80\u00a0%") antes de decidir el salto.
      let clusterWidth = metrics.width;
      let lookAhead = runIndex;
      while (lookAhead + 2 < runs.length) {
        const spaceRun = runs[lookAhead + 1];
        const nextWordRun = runs[lookAhead + 2];
        if (spaceRun.index >= 0 || !nonBreakingSpace.test(spaceRun.text) || nextWordRun.index < 0) break;
        const spaceMetrics = measure(spaceRun.text, spaceRun.bold, spaceRun.italic, spaceRun.requestedSize * scale);
        const nextMetrics = measure(nextWordRun.text, nextWordRun.bold, nextWordRun.italic, nextWordRun.requestedSize * scale);
        clusterWidth += spaceMetrics.width + nextMetrics.width;
        lookAhead += 2;
      }
      // Respeta los cortes equilibrados de textBalance y nunca parte justo después de un espacio inseparable.
      if (words.length && !nonBreakingSpace.test(spaces) && (forcedBreaks.has(runIndex) || width + gap + clusterWidth > activeMaxWidth())) finishLine(false);
      words.push({ ...run, x: width + gap, width: metrics.width, fontSize });
      width += gap + metrics.width;
      text += spaces + run.text;
      gap = 0;
      spaces = "";
      ascent = Math.max(ascent, metrics.ascent);
      descent = Math.max(descent, metrics.descent);
      size = Math.max(size, fontSize);
    }
    finishLine(true);
    const fits = y <= item.height && lines.every((line) => line.x + line.width <= item.width + 0.01);
    return { lines, fits, scale, height: y };
  }

  let layout = arrange(1);
  if (fitToBox && !layout.fits) {
    // Busca el mayor tamaño que quepa sin cambiar las proporciones de las palabras ni su caja.
    let low = 0;
    let high = 1;
    for (let attempt = 0; attempt < 30 && (!layout.fits || (high - low) * largest > 0.05); attempt++) {
      const candidate = arrange((low + high) / 2);
      if (candidate.fits) {
        layout = candidate;
        low = candidate.scale;
      } else {
        high = candidate.scale;
      }
    }
    if (!layout.fits) layout = arrange(high);
  }
  const offsetY = verticalTextOffset(item.height, layout.height, effectiveVerticalAlign(item));
  const lines = offsetY > 0
    ? layout.lines.map((line) => ({ ...line, y: line.y + offsetY, baseline: line.baseline + offsetY }))
    : layout.lines;
  return { ...layout, lines, family, tracking, leading, fontSize: item.fontSize * layout.scale };
}
