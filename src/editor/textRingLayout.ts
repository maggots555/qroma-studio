import { defaultLineHeight } from "./designs";
import { canvasFont } from "./fonts";
import type { Bounds } from "./layerLayout";
import type { LayerData } from "./model";
import type { CurvedGlyph, CurvedLine, CurvedTextLayout, CurvedWord } from "./curvedTextLayout";
import { curvePointAtAngle, rotatedGlyphBounds, unionBounds } from "./textCurve";
import { isTextRingUprightBottom, textRingStartAngle } from "./textRing";
import { canvasFontSpec } from "./typography";
import { resolveWordStyles, type WordUnderlineStyle } from "./wordStyles";

type RingRun = {
  text: string;
  index: number;
  ink: string;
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

type GlyphMetric = { width: number; ascent: number; descent: number };

// Contexto compartido de Canvas 2D para medir glifos con la misma familia y peso que Konva.
let ringMeasuring: CanvasRenderingContext2D | undefined;

/**
 * Convierte el texto de una capa `textRing` en una sola secuencia continua de palabras y espacios
 * (reemplazando saltos de línea por espacios) y aplica los formatos por palabra (`wordStyles`).
 */
function ringRuns(item: LayerData): RingRun[] {
  const formats = resolveWordStyles(item.text, item.wordStyles);
  let index = 0;
  // En un anillo continuo los saltos de línea actúan como espacio separador para conservar el índice de palabra.
  const normalized = item.text.replace(/\r\n|[\r\n\u2028\u2029]+/gu, " ");
  const tokens = normalized.match(/\s+|\S+/gu) ?? [];
  return tokens.map((text) => {
    const word = /\S/u.test(text) ? index++ : -1;
    const format = formats.get(word);
    return {
      text,
      index: word,
      ink: format?.ink ?? item.ink,
      ...(format?.ink !== undefined && { customInk: true }),
      bold: format?.bold ?? item.bold,
      italic: format?.italic ?? item.italic ?? false,
      requestedSize: format?.fontSize ?? item.fontSize,
      ...(format?.highlight && { highlight: format.highlight }),
      ...(format?.shadowColor && { shadowColor: format.shadowColor }),
      ...(format?.underline && { underline: format.underline }),
      ...(format?.underlineColor && { underlineColor: format.underlineColor }),
      ...(format?.strike && { strike: true }),
    };
  });
}

/**
 * Calcula la distribución circular de 360° para una capa `text` con `style: "textRing"`.
 *
 * - Inscribe el anillo en el lado más corto de `item.width × item.height`, centrado en la caja.
 * - Si el texto es más corto que la circunferencia, reparte el espacio sobrante con equilibrio
 *   (un ligero respiro entre letras acotado a `0.25 × fontSize` y el resto entre espacios de palabra,
 *   incluyendo el espacio de cierre entre el final y el inicio del anillo).
 * - Si el texto supera el 96 % de la circunferencia, aplica búsqueda binaria para encoger la fuente
 *   hasta que el inicio y el final nunca se encimen, reportando el ajuste exacto a `qroma_medir`.
 */
export function layoutTextRing(item: LayerData, fitToBox = true): CurvedTextLayout {
  const family = canvasFont(item.font);
  const tracking = (item.design?.tracking ?? 0) / 100;
  const leading = item.design?.leading ?? defaultLineHeight;
  const startAngleRad = (textRingStartAngle(item.design) * Math.PI) / 180;
  const uprightBottom = isTextRingUprightBottom(item.design);
  const runs = ringRuns(item);
  const largest = runs.reduce((size, run) => Math.max(size, run.requestedSize), item.fontSize);
  ringMeasuring ??= document.createElement("canvas").getContext("2d")!;
  const ctx = ringMeasuring;
  ctx.textBaseline = "alphabetic";
  ctx.letterSpacing = "0px";

  const cx = item.width / 2;
  const cy = item.height / 2;
  const minSide = Math.max(4, Math.min(item.width, item.height));
  const halfSide = minSide / 2;

  /** Distribuye las palabras alrededor de los 360° a una escala de fuente dada (`0..1`). */
  function arrange(scale: number) {
    const memo = new Map<string, GlyphMetric>();
    /** Mide cada carácter una sola vez por intento. */
    function measureGlyph(char: string, bold: boolean, italic: boolean, fontSize: number): GlyphMetric {
      const font = canvasFontSpec(family, bold, fontSize, italic);
      const key = font + "\0" + char;
      const cached = memo.get(key);
      if (cached) return cached;
      ctx.font = font;
      const metrics = ctx.measureText(char);
      const ascent = metrics.actualBoundingBoxAscent || fontSize * 0.78;
      const descent = metrics.actualBoundingBoxDescent || fontSize * 0.22;
      const entry = { width: metrics.width, ascent, descent };
      memo.set(key, entry);
      return entry;
    }

    type MeasuredPiece =
      | { kind: "space"; advance: number }
      | {
        kind: "word";
        run: RingRun;
        fontSize: number;
        chars: Array<{ char: string; advance: number; ascent: number; descent: number }>;
      };

    const pieces: MeasuredPiece[] = [];
    let maxFontSize = item.fontSize * scale;
    let maxAscent = maxFontSize * 0.78;
    let maxDescent = maxFontSize * 0.22;
    let charCount = 0;
    let spaceCount = 0;
    let naturalLength = 0;

    // Quita espacios sueltos al principio o final; el espacio de cierre se añade una sola vez al cerrar el anillo.
    const trimmedRuns = runs.slice();
    while (trimmedRuns.length && trimmedRuns[0].index < 0) trimmedRuns.shift();
    while (trimmedRuns.length && trimmedRuns[trimmedRuns.length - 1].index < 0) trimmedRuns.pop();

    for (const run of trimmedRuns) {
      const fontSize = run.requestedSize * scale;
      const extraTracking = fontSize * tracking;
      if (run.index < 0) {
        const spaceW = measureGlyph(" ", run.bold, run.italic, fontSize).width + extraTracking;
        pieces.push({ kind: "space", advance: Math.max(1, spaceW) });
        naturalLength += Math.max(1, spaceW);
        spaceCount += 1;
        continue;
      }
      const chars = Array.from(run.text).map((char) => {
        const metric = measureGlyph(char, run.bold, run.italic, fontSize);
        maxFontSize = Math.max(maxFontSize, fontSize);
        maxAscent = Math.max(maxAscent, metric.ascent);
        maxDescent = Math.max(maxDescent, metric.descent);
        charCount += 1;
        const advance = metric.width + extraTracking;
        naturalLength += advance;
        return { char, advance, ascent: metric.ascent, descent: metric.descent };
      });
      pieces.push({ kind: "word", run, fontSize, chars });
    }

    // Espacio de cierre entre la última y la primera palabra del anillo para que nunca se peguen al dar la vuelta.
    const baseFont = item.fontSize * scale;
    const closingSpace = pieces.length > 0
      ? Math.max(1, measureGlyph(" ", item.bold, item.italic ?? false, baseFont).width + baseFont * tracking)
      : 0;
    if (pieces.length > 0) {
      naturalLength += closingSpace;
      spaceCount += 1;
    }

    // El radio de línea base deja espacio exterior exactamente para `maxAscent` + 2 px de respiro dentro de la caja.
    const baselineRadius = Math.max(4, halfSide - maxAscent - 2);
    const circumference = 2 * Math.PI * baselineRadius;
    const radiusTooTight = baselineRadius < maxFontSize * 0.9;
    const collides = radiusTooTight || naturalLength > circumference * 0.96;

    // Distribuye el sobrante de circunferencia de manera armónica: primero un ligero tracking uniforme y luego en espacios.
    const spare = Math.max(0, circumference - naturalLength);
    let extraPerChar = 0;
    let extraPerSpace = 0;
    if (!collides && pieces.length > 0 && spare > 0) {
      if (spaceCount > 1) {
        // Hay varias palabras: acota el estirado entre letras para mantener cada palabra unida y reparte el resto en espacios.
        const maxCharSpare = Math.min(spare * 0.45, charCount * maxFontSize * 0.22);
        extraPerChar = charCount > 0 ? maxCharSpare / charCount : 0;
        extraPerSpace = (spare - extraPerChar * charCount) / spaceCount;
      } else if (charCount > 0) {
        // Una sola palabra o símbolo: reparte el anillo uniformemente entre todos los caracteres.
        extraPerChar = spare / charCount;
      }
    }

    // Coloca el punto inicial en `startAngleRad` (0° arriba al centro, avanzando en sentido horario).
    let cursorPhi = startAngleRad;
    type PlacedSlot = {
      piece: Extract<MeasuredPiece, { kind: "word" }>;
      startPhi: number;
      endPhi: number;
      spanLength: number;
      isBottom: boolean;
    };
    const placedSlots: PlacedSlot[] = [];

    for (const piece of pieces) {
      if (piece.kind === "space") {
        cursorPhi += (piece.advance + extraPerSpace) / baselineRadius;
        continue;
      }
      const wordStartPhi = cursorPhi;
      let spanLength = 0;
      for (const glyph of piece.chars) {
        const stepAdvance = glyph.advance + extraPerChar;
        spanLength += stepAdvance;
        cursorPhi += stepAdvance / baselineRadius;
      }
      const wordEndPhi = cursorPhi;
      const wordMidPhi = (wordStartPhi + wordEndPhi) / 2;
      // Las palabras cuyo centro cae en la mitad inferior (cos < -0.08, aprox. 95°..265°) se orientan derechas si se activó uprightBottom.
      const isBottom = uprightBottom && Math.cos(wordMidPhi) < -0.08;
      placedSlots.push({ piece, startPhi: wordStartPhi, endPhi: wordEndPhi, spanLength, isBottom });
    }

    // Cuando un bloque contiguo de palabras queda en la mitad inferior con lectura derecha,
    // reordena sus ranuras de izquierda a derecha dentro del mismo tramo angular para que la frase no se lea al revés.
    // Los separadores simbólicos (p. ej. •, ★, ·) en los extremos de la corrida se dejan fijos para no juntarlos con otro separador.
    if (uprightBottom) {
      const isSeparatorToken = (text: string) => !/[\p{L}\p{N}]/u.test(text);
      let i = 0;
      while (i < placedSlots.length) {
        if (!placedSlots[i].isBottom) {
          i += 1;
          continue;
        }
        let j = i;
        while (j + 1 < placedSlots.length && placedSlots[j + 1].isBottom) j += 1;
        let startIdx = i;
        let endIdx = j;
        while (startIdx < endIdx && isSeparatorToken(placedSlots[startIdx].piece.run.text)) startIdx += 1;
        while (endIdx > startIdx && isSeparatorToken(placedSlots[endIdx].piece.run.text)) endIdx -= 1;
        if (endIdx > startIdx) {
          const runSlots = placedSlots.slice(startIdx, endIdx + 1);
          const totalRunStart = runSlots[0].startPhi;
          const totalRunEnd = runSlots[runSlots.length - 1].endPhi;
          const totalWordsRad = runSlots.reduce((sum, s) => sum + (s.endPhi - s.startPhi), 0);
          const gapRad = Math.max(0, (totalRunEnd - totalRunStart - totalWordsRad) / (runSlots.length - 1));
          // El primer slot en sentido horario está más a la derecha en la mitad inferior; al invertir
          // sus posiciones angulares, la primera palabra queda a la izquierda y se lee naturalmente.
          let phiCursor = totalRunEnd;
          for (let k = 0; k < runSlots.length; k += 1) {
            const slot = runSlots[k];
            const widthRad = slot.endPhi - slot.startPhi;
            slot.endPhi = phiCursor;
            slot.startPhi = phiCursor - widthRad;
            phiCursor = slot.startPhi - gapRad;
          }
        }
        i = j + 1;
      }
    }

    const glyphs: CurvedGlyph[] = [];
    const words: CurvedWord[] = [];
    const allGlyphBoxes: Bounds[] = [];
    // Radio medio de las letras superiores para alinear visualmente la mitad inferior derecha al mismo anillo.
    const bandCenterRadius = baselineRadius + (maxAscent - maxDescent) / 2;

    for (const slot of placedSlots) {
      const { piece, startPhi: wordStartPhi, endPhi: wordEndPhi, isBottom } = slot;
      const wordBoxes: Bounds[] = [];
      const samplePoints: Array<{ x: number; y: number }> = [];
      let wordAscent = 0;
      let wordDescent = 0;
      // En modo normal avanza de startPhi → endPhi (horario); en mitad inferior derecha avanza de endPhi → startPhi (izquierda a derecha).
      let phi = isBottom ? wordEndPhi : wordStartPhi;

      for (const glyph of piece.chars) {
        const stepAdvance = glyph.advance + extraPerChar;
        const deltaPhi = stepAdvance / baselineRadius;
        const midPhi = isBottom ? phi - deltaPhi / 2 : phi + deltaPhi / 2;
        const pos = isBottom
          // Desplaza la línea base hacia afuera en la mitad inferior para centrar la letra en el mismo círculo medio.
          ? (() => {
            const outerR = bandCenterRadius + (glyph.ascent - glyph.descent) / 2;
            return {
              x: cx + outerR * Math.sin(midPhi),
              y: cy - outerR * Math.cos(midPhi),
              rotation: midPhi - Math.PI,
            };
          })()
          : curvePointAtAngle(cx, cy, baselineRadius, midPhi, true);
        const box = rotatedGlyphBounds(pos.x, pos.y, glyph.advance, glyph.ascent, glyph.descent, pos.rotation);
        wordBoxes.push(box);
        allGlyphBoxes.push(box);
        wordAscent = Math.max(wordAscent, glyph.ascent);
        wordDescent = Math.max(wordDescent, glyph.descent);
        const midLift = -(glyph.ascent - glyph.descent) / 2;
        samplePoints.push({
          x: pos.x - midLift * Math.sin(pos.rotation),
          y: pos.y + midLift * Math.cos(pos.rotation),
        });
        glyphs.push({
          char: glyph.char,
          x: pos.x,
          y: pos.y,
          rotation: pos.rotation,
          width: glyph.advance,
          ascent: glyph.ascent,
          descent: glyph.descent,
          ink: piece.run.ink,
          ...(piece.run.customInk && { customInk: true }),
          bold: piece.run.bold,
          italic: piece.run.italic,
          fontSize: piece.fontSize,
          ...(piece.run.shadowColor && { shadowColor: piece.run.shadowColor }),
        });
        phi = isBottom ? phi - deltaPhi : phi + deltaPhi;
      }

      const midShift = (wordAscent - wordDescent) / 2;
      words.push({
        index: piece.run.index,
        text: piece.run.text,
        line: 0,
        ink: piece.run.ink,
        ...(piece.run.customInk && { customInk: true }),
        bold: piece.run.bold,
        italic: piece.run.italic,
        fontSize: piece.fontSize,
        requestedSize: piece.run.requestedSize,
        ...(piece.run.highlight && { highlight: piece.run.highlight }),
        ...(piece.run.shadowColor && { shadowColor: piece.run.shadowColor }),
        ...(piece.run.underline && { underline: piece.run.underline }),
        ...(piece.run.underlineColor && { underlineColor: piece.run.underlineColor }),
        ...(piece.run.strike && { strike: true }),
        bounds: unionBounds(wordBoxes),
        startPhi: wordStartPhi,
        endPhi: wordEndPhi,
        midRadius: isBottom ? bandCenterRadius : baselineRadius + midShift,
        baselineRadius: isBottom ? bandCenterRadius + (wordAscent - wordDescent) / 2 : baselineRadius,
        ...(isBottom && { inverted: true }),
        bandHeight: Math.max(piece.fontSize, wordAscent + wordDescent),
        centerX: cx,
        centerY: cy,
        glyphBoxes: wordBoxes,
        samplePoints,
      });
    }

    const bounds = allGlyphBoxes.length ? unionBounds(allGlyphBoxes) : { x: cx, y: cy, width: 0, height: 0 };
    const line: CurvedLine = {
      text: trimmedRuns.map((run) => run.text).join(""),
      width: naturalLength,
      radius: baselineRadius,
      centerX: cx,
      centerY: cy,
      bounds,
      glyphs,
      words,
    };
    const insideBox = bounds.x >= -0.5
      && bounds.y >= -0.5
      && bounds.x + bounds.width <= item.width + 0.5
      && bounds.y + bounds.height <= item.height + 0.5;
    const fits = !collides && insideBox;
    return { lines: [line], words, bounds, fits, scale };
  }

  let best = arrange(1);
  if (fitToBox && !best.fits) {
    let low = 0;
    let high = 1;
    for (let attempt = 0; attempt < 28 && (!best.fits || (high - low) * largest > 0.05); attempt += 1) {
      const candidate = arrange((low + high) / 2);
      if (candidate.fits) {
        best = candidate;
        low = candidate.scale;
      } else {
        high = candidate.scale;
      }
    }
    if (!best.fits) best = arrange(high);
  }

  return {
    lines: best.lines,
    words: best.words,
    bounds: best.bounds,
    fits: best.fits,
    scale: best.scale,
    family,
    tracking,
    leading,
    fontSize: item.fontSize * best.scale,
    curve: 100,
    upward: true,
  };
}
