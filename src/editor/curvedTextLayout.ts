import { defaultLineHeight } from "./designs";
import { canvasFont } from "./fonts";
import type { Bounds } from "./layerLayout";
import type { LayerData } from "./model";
import {
  curveBaseRadius, curvePointAtAngle, effectiveTextCurve, rotatedGlyphBounds, unionBounds,
} from "./textCurve";
import { isTextRing } from "./textRing";
import { layoutTextRing } from "./textRingLayout";
import { effectiveVerticalAlign, verticalTextOffset } from "./textVerticalAlign";
import { canvasFontSpec } from "./typography";
import { resolveWordStyles, type WordUnderlineStyle } from "./wordStyles";

export type CurvedGlyph = {
  char: string;
  x: number;
  y: number;
  rotation: number;
  width: number;
  ascent: number;
  descent: number;
  ink: string;
  /** true cuando el glifo pertenece a una palabra con color propio en `wordStyles`. */
  customInk?: boolean;
  bold: boolean;
  italic: boolean;
  fontSize: number;
  shadowColor?: string;
};

export type CurvedWord = {
  index: number;
  text: string;
  line: number;
  ink: string;
  /** true cuando la palabra recibió un color propio en `wordStyles`. */
  customInk?: boolean;
  bold: boolean;
  italic: boolean;
  fontSize: number;
  requestedSize: number;
  highlight?: string;
  shadowColor?: string;
  underline?: WordUnderlineStyle;
  underlineColor?: string;
  strike?: boolean;
  bounds: Bounds;
  startPhi: number;
  endPhi: number;
  midRadius: number;
  baselineRadius: number;
  inverted?: boolean;
  bandHeight: number;
  centerX: number;
  centerY: number;
  /** Cajas individuales de cada glifo rotado para evitar falsos positivos de cobertura por AABB diagonal. */
  glyphBoxes: Bounds[];
  samplePoints: Array<{ x: number; y: number }>;
};

export type CurvedLine = {
  text: string;
  width: number;
  radius: number;
  centerX: number;
  centerY: number;
  bounds: Bounds;
  glyphs: CurvedGlyph[];
  words: CurvedWord[];
};

export type CurvedTextLayout = {
  lines: CurvedLine[];
  words: CurvedWord[];
  bounds: Bounds;
  fits: boolean;
  scale: number;
  family: string;
  tracking: number;
  leading: number;
  fontSize: number;
  curve: number;
  upward: boolean;
};

type Run = {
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

// Contexto compartido solo para medir glifos con la misma familia y peso que dibuja Konva.
let measuring: CanvasRenderingContext2D | undefined;

/** Divide el contenido en palabras, espacios y saltos explícitos respetando los índices de wordStyles. */
function styledRuns(item: LayerData): Run[] {
  const formats = resolveWordStyles(item.text, item.wordStyles);
  let index = 0;
  const tokens = item.text.match(/\r\n|[\r\n\u2028\u2029]|[^\S\r\n\u2028\u2029]+|\S+/gu) ?? [];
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

/** Agrupa los tokens en renglones separados únicamente por saltos de línea explícitos. */
function splitExplicitLines(runs: readonly Run[]): Run[][] {
  const lines: Run[][] = [[]];
  for (const run of runs) {
    if (/^[\r\n\u2028\u2029]/u.test(run.text)) {
      lines.push([]);
      continue;
    }
    lines[lines.length - 1].push(run);
  }
  return lines;
}

/**
 * Calcula la geometría completa de una capa de texto curvo: posición y rotación de cada glifo,
 * arcos concéntricos cuando hay varios renglones, cajas exactas de cada palabra y auto-ajuste
 * proporcional para que el arco quepa dentro de `item.width × item.height`.
 */
export function layoutCurvedText(item: LayerData, fitToBox = true): CurvedTextLayout {
  if (isTextRing(item)) return layoutTextRing(item, fitToBox);
  const family = canvasFont(item.font);
  const tracking = (item.design?.tracking ?? 0) / 100;
  const leading = item.design?.leading ?? defaultLineHeight;
  const curve = effectiveTextCurve(item) || 1;
  const upward = curve > 0;
  const runs = styledRuns(item);
  const explicitLines = splitExplicitLines(runs);
  const largest = runs.reduce((size, run) => Math.max(size, run.requestedSize), item.fontSize);
  measuring ??= document.createElement("canvas").getContext("2d")!;
  const ctx = measuring;
  ctx.textBaseline = "alphabetic";
  ctx.letterSpacing = "0px";

  /** Distribuye todos los renglones sobre arcos concéntricos a una escala de letra dada. */
  function arrange(scale: number) {
    const memo = new Map<string, GlyphMetric>();
    const rBase = curveBaseRadius(item.width, curve);
    let lineOffset = 0;
    let collides = false;
    const rawLines: CurvedLine[] = [];
    const allGlyphBoxes: Bounds[] = [];

    /** Mide un carácter individual una vez por intento para calcular su avance y altura real. */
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

    for (const [lineIndex, lineRuns] of explicitLines.entries()) {
      const lineText = lineRuns.map((run) => run.text).join("");
      let maxFontSize = item.fontSize * scale;
      let maxAscent = maxFontSize * 0.78;
      let maxDescent = maxFontSize * 0.22;

      type MeasuredItem =
        | { kind: "space"; advance: number }
        | {
          kind: "word";
          run: Run;
          fontSize: number;
          chars: Array<{ char: string; advance: number; ascent: number; descent: number }>;
        };

      const measured: MeasuredItem[] = [];
      let lineLength = 0;

      for (const run of lineRuns) {
        const fontSize = run.requestedSize * scale;
        const extraTracking = fontSize * tracking;
        if (run.index < 0) {
          const chars = Array.from(run.text);
          let advance = 0;
          for (const ch of chars) advance += measureGlyph(ch, run.bold, run.italic, fontSize).width + extraTracking;
          measured.push({ kind: "space", advance });
          lineLength += advance;
          continue;
        }
        const chars = Array.from(run.text).map((char) => {
          const metric = measureGlyph(char, run.bold, run.italic, fontSize);
          maxFontSize = Math.max(maxFontSize, fontSize);
          maxAscent = Math.max(maxAscent, metric.ascent);
          maxDescent = Math.max(maxDescent, metric.descent);
          return { char, advance: metric.width + extraTracking, ascent: metric.ascent, descent: metric.descent };
        });
        for (const itemChar of chars) lineLength += itemChar.advance;
        measured.push({ kind: "word", run, fontSize, chars });
      }

      const lineHeightPx = Math.max(maxFontSize * leading, maxAscent + maxDescent);
      // Los renglones sucesivos comparten el mismo centro formando arcos concéntricos hacia abajo.
      // Si un arco hacia arriba se queda sin radio suficiente para separar los renglones, pide encoger la letra.
      const minRadius = lineHeightPx * 1.1;
      if (upward && rBase - lineOffset < minRadius) collides = true;
      const radius = upward ? Math.max(minRadius, rBase - lineOffset) : rBase + lineOffset;
      const lineSpan = lineLength / radius;
      // Si el texto rodea casi los 360° se tocan inicio y fin: pedimos encoger hasta abrir espacio.
      if (lineSpan > Math.PI * 1.92) collides = true;

      let cursorPhi = -lineSpan / 2;
      const glyphs: CurvedGlyph[] = [];
      const words: CurvedWord[] = [];
      const lineBoxes: Bounds[] = [];

      for (const piece of measured) {
        if (piece.kind === "space") {
          cursorPhi += piece.advance / radius;
          continue;
        }
        const wordStartPhi = cursorPhi;
        const wordBoxes: Bounds[] = [];
        const samplePoints: Array<{ x: number; y: number }> = [];
        let wordAscent = 0;
        let wordDescent = 0;

        for (const glyph of piece.chars) {
          const deltaPhi = glyph.advance / radius;
          const midPhi = cursorPhi + deltaPhi / 2;
          const pos = curvePointAtAngle(0, 0, radius, midPhi, upward);
          const box = rotatedGlyphBounds(pos.x, pos.y, glyph.advance, glyph.ascent, glyph.descent, pos.rotation);
          wordBoxes.push(box);
          lineBoxes.push(box);
          allGlyphBoxes.push(box);
          wordAscent = Math.max(wordAscent, glyph.ascent);
          wordDescent = Math.max(wordDescent, glyph.descent);
          // Punto central real de la letra para medir el contraste del fondo justo detrás del glifo.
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
          cursorPhi += deltaPhi;
        }

        const wordEndPhi = cursorPhi;
        const midShift = (wordAscent - wordDescent) / 2;
        words.push({
          index: piece.run.index,
          text: piece.run.text,
          line: lineIndex,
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
          midRadius: upward ? radius + midShift : Math.max(1, radius - midShift),
          baselineRadius: radius,
          bandHeight: Math.max(piece.fontSize, wordAscent + wordDescent),
          centerX: 0,
          centerY: 0,
          glyphBoxes: wordBoxes,
          samplePoints,
        });
      }

      rawLines.push({
        text: lineText,
        width: lineLength,
        radius,
        centerX: 0,
        centerY: 0,
        bounds: unionBounds(lineBoxes),
        glyphs,
        words,
      });
      lineOffset += lineHeightPx;
    }

    const rawBounds = unionBounds(allGlyphBoxes);
    const fits = !collides && rawBounds.width <= item.width + 0.5 && rawBounds.height <= item.height + 0.5;
    return { rawLines, rawBounds, fits, scale };
  }

  let best = arrange(1);
  if (fitToBox && !best.fits) {
    // Búsqueda binaria idéntica a layoutWordText para conservar proporciones sin salirse de la caja.
    let low = 0;
    let high = 1;
    for (let attempt = 0; attempt < 28 && (!best.fits || (high - low) * largest > 0.05); attempt++) {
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

  const { rawBounds } = best;
  const shiftX = item.align === "left"
    ? -rawBounds.x
    : item.align === "right"
      ? item.width - (rawBounds.x + rawBounds.width)
      : (item.width - rawBounds.width) / 2 - rawBounds.x;
  const offsetY = verticalTextOffset(item.height, rawBounds.height, effectiveVerticalAlign(item));
  const shiftY = offsetY - rawBounds.y;

  const shiftBox = (box: Bounds): Bounds => ({ ...box, x: box.x + shiftX, y: box.y + shiftY });

  const lines: CurvedLine[] = best.rawLines.map((line) => ({
    ...line,
    centerX: shiftX,
    centerY: shiftY,
    bounds: shiftBox(line.bounds),
    glyphs: line.glyphs.map((glyph) => ({ ...glyph, x: glyph.x + shiftX, y: glyph.y + shiftY })),
    words: line.words.map((word) => ({
      ...word,
      centerX: shiftX,
      centerY: shiftY,
      bounds: shiftBox(word.bounds),
      glyphBoxes: word.glyphBoxes.map(shiftBox),
      samplePoints: word.samplePoints.map((pt) => ({ x: pt.x + shiftX, y: pt.y + shiftY })),
    })),
  }));

  const words = lines.flatMap((line) => line.words);
  const bounds = shiftBox(rawBounds);

  return {
    lines,
    words,
    bounds,
    fits: best.fits,
    scale: best.scale,
    family,
    tracking,
    leading,
    fontSize: item.fontSize * best.scale,
    curve,
    upward,
  };
}
