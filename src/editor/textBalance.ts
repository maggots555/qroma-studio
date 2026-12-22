import type { z } from "zod";
import type { LayerData } from "./model";

/**
 * Balance equilibrado de renglones (`design.textBalance`) y diagnóstico `UNBALANCED_LINES`.
 *
 * El ajuste voraz tradicional llena cada renglón al máximo y suele dejar un último renglón muy corto
 * en títulos o subtítulos de 2 a 4 líneas. Este módulo aporta:
 * 1) Una partición por programación dinámica que conserva exactamente el mismo número de renglones
 *    y minimiza la diferencia de anchos entre ellos (compatible con Konva y con `wordStyles`).
 * 2) El aviso informativo `UNBALANCED_LINES` cuando un párrafo envuelto deja un último renglón
 *    de 2+ palabras demasiado corto (<= 45 % del ancho del párrafo) sin duplicar `ORPHAN_WORD`.
 */

/** Aviso informativo cuando un párrafo envuelto de 2 a 4 renglones deja un cierre visualmente corto. */
export type UnbalancedLinesWarning = {
  layer: string;
  index: number;
  code: "UNBALANCED_LINES";
  severity: "info";
  /** Número de renglón final (desde 1) que quedó desbalanceado. */
  line: number;
  /** Cantidad total de renglones envueltos en ese párrafo. */
  lineCount: number;
  /** Porcentaje del ancho del renglón más ancho del párrafo ocupado por la última línea. */
  lastLineWidthPercent: number;
  hint: string;
};

// Relación máxima del último renglón frente al renglón más ancho del párrafo para avisar desbalance.
const maxUnbalancedLastRatio = 0.45;
// Tope de renglones y palabras por párrafo donde tiene sentido equilibrar títulos y bajadas.
const maxBalancedLines = 8;
const maxBalancedWords = 60;

type MeasuredLine = {
  text: string;
  width: number;
};

// Contexto 2D reutilizado solo para medir anchos de palabra al balancear texto plano de Konva.
let plainMeasureCtx: CanvasRenderingContext2D | undefined;

/** Indica si una capa admite equilibrio automático de renglones (`text` o `badge` sin imagen). */
export function acceptsTextBalance(item: Pick<LayerData, "kind" | "assetId">): boolean {
  return (item.kind === "text" || item.kind === "badge") && !item.assetId;
}

/** Indica si el equilibrio de renglones está activo en esta capa. */
export function isTextBalanced(item: Pick<LayerData, "kind" | "assetId" | "design">): boolean {
  return acceptsTextBalance(item) && Boolean(item.design?.textBalance);
}

/**
 * Construye el parche de `design` para activar o desactivar `textBalance` en el Inspector
 * sin dejar `textBalance: false` ni un objeto `design` vacío en el documento v1.
 */
export function textBalancePatch(
  item: Pick<LayerData, "design">,
  enabled: boolean,
): Pick<LayerData, "design"> {
  const { textBalance: _removed, ...rest } = item.design ?? {};
  if (enabled) return { design: { ...rest, textBalance: true } };
  return { design: Object.keys(rest).length ? rest : undefined };
}

/** Valida dentro de `documentSchema` que `design.textBalance` solo viva en `text` o `badge` sin imagen. */
export function validateTextBalance(item: LayerData, index: number, ctx: z.RefinementCtx) {
  if (item.design?.textBalance !== undefined && !acceptsTextBalance(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "textBalance"],
      message: "Usa textBalance solo en una capa de texto o un distintivo sin imagen",
    });
  }
}

/**
 * Calcula los índices de corte (inicio de cada renglón a partir del segundo) que particionan
 * una secuencia de bloques con anchos `itemWidths` y separadores `gapWidths` en el mismo número
 * de renglones que el ajuste voraz dentro de `maxWidth`, minimizando la disparidad de anchos.
 *
 * Devuelve `null` si el párrafo cabe en 1 línea, supera los topes editoriales o no puede equilibrarse.
 */
export function computeBalancedBreaks(
  itemWidths: readonly number[],
  gapWidths: readonly number[],
  maxWidth: number,
): number[] | null {
  const count = itemWidths.length;
  if (count < 3 || count > maxBalancedWords || !(maxWidth > 0)) return null;

  // 1. Calcula cuántos renglones `targetLines` produce el ajuste voraz estándar.
  let targetLines = 1;
  let currentWidth = 0;
  for (let i = 0; i < count; i += 1) {
    const wordWidth = itemWidths[i]!;
    if (wordWidth > maxWidth) return null;
    const needed = i === 0 || currentWidth === 0 ? wordWidth : currentWidth + (gapWidths[i - 1] ?? 0) + wordWidth;
    if (currentWidth > 0 && needed > maxWidth) {
      targetLines += 1;
      currentWidth = wordWidth;
    } else {
      currentWidth = needed;
    }
  }
  if (targetLines < 2 || targetLines > maxBalancedLines || count <= targetLines) return null;

  // 2. Prefijos acumulados para obtener el ancho exacto de cualquier segmento [start..end] en O(1).
  const prefixWord = new Array<number>(count + 1).fill(0);
  const prefixGap = new Array<number>(count).fill(0);
  for (let i = 0; i < count; i += 1) {
    prefixWord[i + 1] = prefixWord[i]! + itemWidths[i]!;
    if (i > 0) prefixGap[i] = prefixGap[i - 1]! + (gapWidths[i - 1] ?? 0);
  }
  /** Devuelve el ancho del renglón formado por los bloques [start..end] (ambos inclusivos). */
  const spanWidth = (start: number, end: number) =>
    (prefixWord[end + 1]! - prefixWord[start]!) + (prefixGap[end]! - prefixGap[start]!);

  const totalWidth = spanWidth(0, count - 1);
  const idealWidth = totalWidth / targetLines;

  // 3. Programación dinámica: dp[line][end] = menor costo al cubrir [0..end-1] en `line` renglones.
  const inf = Number.POSITIVE_INFINITY;
  const dp: number[][] = Array.from({ length: targetLines + 1 }, () => new Array<number>(count + 1).fill(inf));
  const prev: number[][] = Array.from({ length: targetLines + 1 }, () => new Array<number>(count + 1).fill(-1));
  dp[0]![0] = 0;

  for (let line = 1; line <= targetLines; line += 1) {
    const isLast = line === targetLines;
    const minEnd = line;
    const maxEnd = isLast ? count : count - (targetLines - line);
    for (let end = minEnd; end <= maxEnd; end += 1) {
      const minStart = line === 1 ? 0 : line - 1;
      const maxStart = end - 1;
      for (let start = isLast ? minStart : (line === 1 ? 0 : minStart); start <= maxStart; start += 1) {
        if (line === 1 && start !== 0) break;
        const baseCost = dp[line - 1]![start]!;
        if (!Number.isFinite(baseCost)) continue;
        const width = spanWidth(start, end - 1);
        if (width > maxWidth) continue;
        const diff = width - idealWidth;
        // Penaliza ligeramente un último renglón demasiado corto respecto al ideal para evitar colas raquíticas.
        const weight = isLast && width < idealWidth * 0.7 ? 1.35 : 1;
        const cost = baseCost + diff * diff * weight;
        if (cost < dp[line]![end]!) {
          dp[line]![end] = cost;
          prev[line]![end] = start;
        }
      }
    }
  }

  if (!Number.isFinite(dp[targetLines]![count]!)) return null;

  // 4. Reconstruye los índices donde comienza cada nuevo renglón (excluyendo el 0).
  const starts: number[] = [];
  let cursor = count;
  for (let line = targetLines; line >= 2; line -= 1) {
    const start = prev[line]![cursor]!;
    if (start <= 0) return null;
    starts.push(start);
    cursor = start;
  }
  starts.reverse();
  return starts;
}

/**
 * Divide un párrafo en bloques separables únicamente por espacios normales (respetando
 * espacios inseparables `\u00a0` y `\u202f`) y devuelve el texto con saltos `\n` balanceados.
 */
export function balanceParagraphText(
  paragraph: string,
  maxWidth: number,
  measureWidth: (segment: string) => number,
): string {
  // Conserva los bloques unidos por espacio inseparable como una sola unidad indivisible.
  const tokens = paragraph.trim().match(/(?:\S+(?:[\u00a0\u202f]+\S+)*)/gu);
  if (!tokens || tokens.length < 3) return paragraph;
  const spaceWidth = measureWidth(" ");
  const itemWidths = tokens.map((token) => measureWidth(token));
  const gapWidths = new Array<number>(Math.max(0, tokens.length - 1)).fill(spaceWidth);
  const breaks = computeBalancedBreaks(itemWidths, gapWidths, maxWidth);
  if (!breaks || !breaks.length) return paragraph;

  const lines: string[] = [];
  let start = 0;
  for (const cut of breaks) {
    lines.push(tokens.slice(start, cut).join(" "));
    start = cut;
  }
  lines.push(tokens.slice(start).join(" "));
  return lines.join("\n");
}

/**
 * Equilibra los renglones de cada párrafo de un texto plano para Konva respetando los saltos `\n`
 * escritos por el usuario y sin modificar `layer.text` en el documento.
 */
export function balancePlainTextForKonva(
  text: string,
  maxWidth: number,
  fontSize: number,
  fontFamily: string,
  fontStyle: string,
  tracking: number,
): string {
  if (!text.trim() || !(maxWidth > 0) || !(fontSize > 0)) return text;
  if (typeof document === "undefined") return text;
  plainMeasureCtx ??= document.createElement("canvas").getContext("2d")!;
  const ctx = plainMeasureCtx;
  ctx.font = `${fontStyle} ${fontSize}px ${fontFamily}`;
  const letterSpacing = fontSize * tracking;
  const memo = new Map<string, number>();

  /** Mide un segmento igual que `Konva.Text` sumando `letterSpacing` entre caracteres. */
  const measureWidth = (segment: string) => {
    const cached = memo.get(segment);
    if (cached !== undefined) return cached;
    const width = ctx.measureText(segment).width + Math.max(0, segment.length - 1) * letterSpacing;
    memo.set(segment, width);
    return width;
  };

  // Deja 0.5 px de margen de seguridad para evitar que un redondeo subpíxel de Konva genere un salto extra.
  const safeWidth = Math.max(1, maxWidth - 0.5);
  return text
    .split(/\r\n|[\r\n\u2028\u2029]/u)
    .map((paragraph) => paragraph.trim() ? balanceParagraphText(paragraph, safeWidth, measureWidth) : paragraph)
    .join("\n");
}

/**
 * Detecta párrafos envueltos automáticamente de 2 a 4 renglones cuya última línea tiene 2 o más
 * palabras pero ocupa <= 45 % del ancho del párrafo (complementando `ORPHAN_WORD` sin duplicarlo).
 * Respeta saltos de línea explícitos (`\n`) y omite capas que ya tienen `design.textBalance: true`.
 */
export function unbalancedLinesWarnings(
  layer: string,
  index: number,
  originalText: string,
  lines: readonly MeasuredLine[],
  alreadyBalanced = false,
): UnbalancedLinesWarning[] {
  if (alreadyBalanced || !originalText.trim() || lines.length < 2) return [];

  const paragraphs = originalText.split(/\r\n|[\r\n\u2028\u2029]/u);
  const warnings: UnbalancedLinesWarning[] = [];
  let lineCursor = 0;

  for (const paragraph of paragraphs) {
    const paraWords = paragraph.match(/\S+/gu) ?? [];
    if (paraWords.length === 0) {
      if (lineCursor < lines.length && !lines[lineCursor]!.text.trim()) {
        lineCursor += 1;
      }
      continue;
    }

    const paraLines: Array<{ lineNumber: number; width: number; words: string[] }> = [];
    let wordCursor = 0;

    while (wordCursor < paraWords.length && lineCursor < lines.length) {
      const current = lines[lineCursor]!;
      const tokens = current.text.match(/\S+/gu) ?? [];
      if (!tokens.length) return warnings;
      for (const token of tokens) {
        if (wordCursor >= paraWords.length || token !== paraWords[wordCursor]) {
          return warnings;
        }
        wordCursor += 1;
      }
      paraLines.push({ lineNumber: lineCursor + 1, width: current.width, words: tokens });
      lineCursor += 1;
    }

    if (wordCursor !== paraWords.length) return warnings;

    // Aplica solo a títulos/bajadas cortos envueltos de 2 a 4 renglones con al menos 4 palabras.
    if (paraLines.length < 2 || paraLines.length > 4 || paraWords.length < 4) continue;

    const lastLine = paraLines[paraLines.length - 1]!;
    const previousLine = paraLines[paraLines.length - 2]!;
    // Con 1 sola palabra ya avisa ORPHAN_WORD; aquí vigilamos colas de 2+ palabras demasiado cortas.
    if (lastLine.words.length < 2 || previousLine.words.length < 3) continue;

    const maxParagraphWidth = paraLines.reduce((wide, entry) => Math.max(wide, entry.width), 0);
    if (!(maxParagraphWidth > 0)) continue;

    const ratio = lastLine.width / maxParagraphWidth;
    if (ratio > maxUnbalancedLastRatio) continue;

    const lastLineWidthPercent = Math.round(ratio * 100);
    warnings.push({
      layer,
      index,
      code: "UNBALANCED_LINES",
      severity: "info",
      line: lastLine.lineNumber,
      lineCount: paraLines.length,
      lastLineWidthPercent,
      hint: `El último renglón quedó al ${lastLineWidthPercent} % del ancho del párrafo; activa design.textBalance: true o ajusta el ancho/texto para equilibrar los renglones.`,
    });
  }

  return warnings;
}
