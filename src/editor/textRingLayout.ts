import { defaultLineHeight } from "./designs";
import { canvasFont } from "./fonts";
import type { Bounds } from "./layerLayout";
import type { LayerData } from "./model";
import type { CurvedGlyph, CurvedLine, CurvedTextLayout, CurvedWord } from "./curvedTextLayout";
import { curvePointAtAngle, rotatedGlyphBounds, unionBounds } from "./textCurve";
import { isTextRingRepeat, isTextRingUprightBottom, textRingShapeOf, textRingStartAngle } from "./textRing";
import {
  buildRingArcTable,
  computeRingRepeatCount,
  endsWithRingSeparator,
  ringDistanceAtAngle,
  sampleRingPath,
} from "./textRingEllipse";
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
  const ringShape = textRingShapeOf(item.design);
  const isEllipse = ringShape === "ellipse";
  const autoRepeat = isTextRingRepeat(item.design);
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

  /** Distribuye las palabras alrededor de los 360° (circular o elíptico) a una escala de fuente dada (`0..1`). */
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
        /** Índice de copia en `textRingRepeat` (`-1` para separadores fijos como `•` o `★`). */
        repGroup?: number;
        chars: Array<{ char: string; advance: number; ascent: number; descent: number }>;
      };

    /** Convierte una lista de corridas `RingRun` en piezas medidas y acumula métricas de altura y longitud. */
    let maxFontSize = item.fontSize * scale;
    let maxAscent = maxFontSize * 0.78;
    let maxDescent = maxFontSize * 0.22;

    const measureRunList = (list: readonly RingRun[]) => {
      const measured: MeasuredPiece[] = [];
      let length = 0;
      let chars = 0;
      let spaces = 0;
      for (const run of list) {
        const fontSize = run.requestedSize * scale;
        const extraTracking = fontSize * tracking;
        if (run.index < 0) {
          const spaceW = Math.max(1, measureGlyph(" ", run.bold, run.italic, fontSize).width + extraTracking);
          measured.push({ kind: "space", advance: spaceW });
          length += spaceW;
          spaces += 1;
          continue;
        }
        const glyphList = Array.from(run.text).map((char) => {
          const metric = measureGlyph(char, run.bold, run.italic, fontSize);
          maxFontSize = Math.max(maxFontSize, fontSize);
          maxAscent = Math.max(maxAscent, metric.ascent);
          maxDescent = Math.max(maxDescent, metric.descent);
          chars += 1;
          const advance = metric.width + extraTracking;
          length += advance;
          return { char, advance, ascent: metric.ascent, descent: metric.descent };
        });
        measured.push({ kind: "word", run, fontSize, chars: glyphList });
      }
      return { measured, length, chars, spaces };
    };

    // Quita espacios sueltos al principio o final; el espacio de cierre se añade una sola vez por vuelta.
    const trimmedRuns = runs.slice();
    while (trimmedRuns.length && trimmedRuns[0].index < 0) trimmedRuns.shift();
    while (trimmedRuns.length && trimmedRuns[trimmedRuns.length - 1].index < 0) trimmedRuns.pop();

    const baseMeasured = measureRunList(trimmedRuns);
    const baseFont = item.fontSize * scale;
    const baseSpaceW = Math.max(1, measureGlyph(" ", item.bold, item.italic ?? false, baseFont).width + baseFont * tracking);

    // Define el contorno exacto (círculo inscrito en el lado corto o elipse adaptada a width × height).
    const baselineRadius = Math.max(4, halfSide - maxAscent - 2);
    const rx = Math.max(4, item.width / 2 - maxAscent - 2);
    const ry = Math.max(4, item.height / 2 - maxAscent - 2);
    const arcTable = isEllipse ? buildRingArcTable(cx, cy, rx, ry) : null;
    const circumference = arcTable ? arcTable.perimeter : 2 * Math.PI * baselineRadius;
    const radiusTooTight = (arcTable ? Math.min(rx, ry) : baselineRadius) < maxFontSize * 0.9;

    // En modo `textRingRepeat`, repite la frase automáticamente hasta llenar el perímetro con separador armónico.
    let pieces: MeasuredPiece[] = baseMeasured.measured;
    let charCount = baseMeasured.chars;
    let spaceCount = baseMeasured.spaces;
    let naturalLength = baseMeasured.length;
    let lineText = trimmedRuns.map((run) => run.text).join("");

    if (autoRepeat && trimmedRuns.length > 0) {
      const hasTrailingSep = endsWithRingSeparator(lineText);
      const sepGap = Math.max(baseSpaceW * 1.4, maxFontSize * 0.65);
      const bulletMetric = hasTrailingSep ? null : measureGlyph("•", item.bold, false, baseFont);
      const bulletAdvance = bulletMetric ? bulletMetric.width + baseFont * tracking : 0;
      const unitSpan = baseMeasured.length + (hasTrailingSep ? 0 : sepGap + bulletAdvance);
      const repeatCount = computeRingRepeatCount(circumference * 0.96, unitSpan, sepGap);
      if (repeatCount > 1) {
        const expandedPieces: MeasuredPiece[] = [];
        const expandedTexts: string[] = [];
        let nextWordIndex = 0;
        let totalLen = 0;
        let totalChars = 0;
        let totalSpaces = 0;
        for (let rep = 0; rep < repeatCount; rep += 1) {
          const isSepText = (text: string) => !/[\p{L}\p{N}]/u.test(text);
          for (const piece of baseMeasured.measured) {
            if (piece.kind === "space") {
              expandedPieces.push({ kind: "space", advance: piece.advance });
              totalLen += piece.advance;
              totalSpaces += 1;
            } else {
              // Asigna un índice único secuencial por copia y conserva `repGroup` para no partir frases en el ecuador.
              expandedPieces.push({
                kind: "word",
                run: { ...piece.run, index: nextWordIndex++ },
                fontSize: piece.fontSize,
                repGroup: isSepText(piece.run.text) ? -1 : rep,
                chars: piece.chars,
              });
              totalLen += piece.chars.reduce((sum, g) => sum + g.advance, 0);
              totalChars += piece.chars.length;
            }
          }
          expandedTexts.push(lineText);
          if (!hasTrailingSep && bulletMetric) {
            expandedPieces.push({ kind: "space", advance: sepGap });
            totalLen += sepGap;
            totalSpaces += 1;
            const sepAdvance = Math.max(1, bulletAdvance);
            expandedPieces.push({
              kind: "word",
              run: {
                text: "•",
                index: nextWordIndex++,
                ink: item.ink,
                bold: item.bold,
                italic: false,
                requestedSize: item.fontSize,
              },
              fontSize: baseFont,
              repGroup: -1,
              chars: [{ char: "•", advance: sepAdvance, ascent: bulletMetric.ascent, descent: bulletMetric.descent }],
            });
            totalLen += sepAdvance;
            totalChars += 1;
            expandedTexts.push("•");
          }
          expandedPieces.push({ kind: "space", advance: sepGap });
          totalLen += sepGap;
          totalSpaces += 1;
        }
        pieces = expandedPieces;
        charCount = totalChars;
        spaceCount = totalSpaces;
        naturalLength = totalLen;
        lineText = expandedTexts.join(" ");
      } else if (pieces.length > 0) {
        naturalLength += baseSpaceW;
        spaceCount += 1;
      }
    } else if (pieces.length > 0) {
      // Espacio de cierre entre la última y la primera palabra del anillo para que nunca se peguen al dar la vuelta.
      naturalLength += baseSpaceW;
      spaceCount += 1;
    }

    const collides = radiusTooTight || naturalLength > circumference * 0.96;

    // Distribuye el sobrante de perímetro de manera armónica: primero un ligero tracking uniforme y luego en espacios.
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

    // Avanza en distancia real (`cursorDist`) a lo largo del perímetro para que círculo y elipse sean uniformes.
    const startDist = arcTable ? ringDistanceAtAngle(arcTable, startAngleRad) : startAngleRad * baselineRadius;
    let cursorDist = startDist;
    type PlacedSlot = {
      piece: Extract<MeasuredPiece, { kind: "word" }>;
      startDist: number;
      endDist: number;
      startPhi: number;
      endPhi: number;
      spanLength: number;
      isBottom: boolean;
    };
    const placedSlots: PlacedSlot[] = [];

    const angleAtDist = (dist: number) =>
      arcTable ? sampleRingPath(arcTable, dist).angle : dist / baselineRadius;

    for (const piece of pieces) {
      if (piece.kind === "space") {
        cursorDist += piece.advance + extraPerSpace;
        continue;
      }
      const wordStartDist = cursorDist;
      let spanLength = 0;
      for (const glyph of piece.chars) {
        const stepAdvance = glyph.advance + extraPerChar;
        spanLength += stepAdvance;
        cursorDist += stepAdvance;
      }
      const wordEndDist = cursorDist;
      const midDist = (wordStartDist + wordEndDist) / 2;
      const wordMidPhi = angleAtDist(midDist);
      // Las palabras cuyo centro cae en la mitad inferior (cos < -0.08, aprox. 95°..265°) se orientan derechas si se activó uprightBottom.
      const isBottom = uprightBottom && Math.cos(wordMidPhi) < -0.08;
      placedSlots.push({
        piece,
        startDist: wordStartDist,
        endDist: wordEndDist,
        startPhi: angleAtDist(wordStartDist),
        endPhi: angleAtDist(wordEndDist),
        spanLength,
        isBottom,
      });
    }

    // Cuando un bloque queda en la mitad inferior con lectura derecha, reordena sus ranuras de
    // izquierda a derecha dentro del mismo tramo de perímetro. En `textRingRepeat`, decide e invierte
    // cada frase repetida completa (`repGroup`) para no partir copias ni duplicar palabras en el ecuador.
    if (uprightBottom) {
      const isSeparatorToken = (text: string) => !/[\p{L}\p{N}]/u.test(text);
      const reorderSlotRun = (runSlots: PlacedSlot[]) => {
        if (runSlots.length < 2) return;
        const totalRunStart = runSlots[0].startDist;
        const totalRunEnd = runSlots[runSlots.length - 1].endDist;
        const totalWordsDist = runSlots.reduce((sum, s) => sum + (s.endDist - s.startDist), 0);
        const gapDist = Math.max(0, (totalRunEnd - totalRunStart - totalWordsDist) / (runSlots.length - 1));
        let distCursor = totalRunEnd;
        for (let k = 0; k < runSlots.length; k += 1) {
          const slot = runSlots[k];
          const spanDist = slot.endDist - slot.startDist;
          slot.endDist = distCursor;
          slot.startDist = distCursor - spanDist;
          slot.startPhi = angleAtDist(slot.startDist);
          slot.endPhi = angleAtDist(slot.endDist);
          distCursor = slot.startDist - gapDist;
        }
      };

      const hasRepGroups = placedSlots.some((s) => s.piece.repGroup !== undefined && s.piece.repGroup >= 0);
      if (hasRepGroups) {
        const groups = new Map<number, PlacedSlot[]>();
        for (const slot of placedSlots) {
          const gid = slot.piece.repGroup ?? -1;
          if (gid < 0) {
            slot.isBottom = false;
            continue;
          }
          const bucket = groups.get(gid);
          if (bucket) bucket.push(slot);
          else groups.set(gid, [slot]);
        }
        for (const groupSlots of groups.values()) {
          const midGroupDist = (groupSlots[0].startDist + groupSlots[groupSlots.length - 1].endDist) / 2;
          const groupIsBottom = Math.cos(angleAtDist(midGroupDist)) < -0.08;
          for (const slot of groupSlots) slot.isBottom = groupIsBottom;
          if (groupIsBottom) reorderSlotRun(groupSlots);
        }
      } else {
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
          if (endIdx > startIdx) reorderSlotRun(placedSlots.slice(startIdx, endIdx + 1));
          i = j + 1;
        }
      }
    }

    const glyphs: CurvedGlyph[] = [];
    const words: CurvedWord[] = [];
    const allGlyphBoxes: Bounds[] = [];
    const bandMidOffset = (maxAscent - maxDescent) / 2;
    const bandCenterRadius = baselineRadius + bandMidOffset;

    for (const slot of placedSlots) {
      const { piece, startDist: wordStartDist, endDist: wordEndDist, startPhi: wordStartPhi, endPhi: wordEndPhi, isBottom } = slot;
      const wordBoxes: Bounds[] = [];
      const samplePoints: Array<{ x: number; y: number }> = [];
      let wordAscent = 0;
      let wordDescent = 0;
      let dist = isBottom ? wordEndDist : wordStartDist;

      for (const glyph of piece.chars) {
        const stepAdvance = glyph.advance + extraPerChar;
        const midDist = isBottom ? dist - stepAdvance / 2 : dist + stepAdvance / 2;
        const pos = arcTable
          ? (() => {
            const outerOffset = isBottom ? bandMidOffset + (glyph.ascent - glyph.descent) / 2 : 0;
            const pt = sampleRingPath(arcTable, midDist, outerOffset);
            return { x: pt.x, y: pt.y, rotation: isBottom ? pt.rotation - Math.PI : pt.rotation };
          })()
          : (() => {
            const midPhi = midDist / baselineRadius;
            if (!isBottom) return curvePointAtAngle(cx, cy, baselineRadius, midPhi, true);
            const outerR = bandCenterRadius + (glyph.ascent - glyph.descent) / 2;
            return {
              x: cx + outerR * Math.sin(midPhi),
              y: cy - outerR * Math.cos(midPhi),
              rotation: midPhi - Math.PI,
            };
          })();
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
        dist = isBottom ? dist - stepAdvance : dist + stepAdvance;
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
      text: lineText,
      width: naturalLength,
      radius: arcTable ? (rx + ry) / 2 : baselineRadius,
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
