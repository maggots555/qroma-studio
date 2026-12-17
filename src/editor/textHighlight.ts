import type { LayerData } from "./model";

/** Rango de opacidad del resaltado por renglón: 0 lo apaga y 1 deja pastillas completamente opacas. */
export const textHighlightLimits = { min: 0, max: 1 } as const;

/** Color inicial del resaltado por renglón cuando la persona lo activa por primera vez. */
export const defaultTextHighlightColor = "#facc15";

/** Configuración activa del resaltado por renglón para una capa de texto. */
export type TextHighlight = {
  color: string;
  opacity: number;
};

/** Caja de un renglón en coordenadas locales de la capa, en píxeles del anuncio. */
export type TextLineBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/** Geometría de la pastilla redondeada que respalda a un renglón de texto. */
export type HighlightPill = {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
};

/** Indica si la capa acepta resaltado de fondo por renglón (solo capas de texto sin imagen). */
export function acceptsTextHighlight(item: Pick<LayerData, "kind" | "assetId">) {
  return item.kind === "text" && !item.assetId;
}

/**
 * Devuelve el color y la opacidad del resaltado por renglón cuando está activo, o null si está apagado.
 */
export function textHighlightProps(item: Pick<LayerData, "kind" | "assetId" | "design">): TextHighlight | null {
  const opacity = item.design?.textHighlightOpacity ?? 0;
  if (!acceptsTextHighlight(item) || !(opacity > 0)) return null;
  return {
    color: item.design?.textHighlightColor ?? defaultTextHighlightColor,
    opacity,
  };
}

/**
 * Calcula la pastilla redondeada para un renglón de texto (o un tramo de palabras), con margen horizontal cómodo
 * y limitada al ancho de la capa para no salirse de la caja al alinear a la izquierda o derecha.
 * `horizontalPad` permite ajustar por separado el margen izquierdo y derecho (por ejemplo, para respetar palabras vecinas).
 */
export function highlightPillRect(
  line: TextLineBox,
  fontSize: number,
  maxWidth: number,
  horizontalPad?: { left?: number; right?: number },
): HighlightPill | null {
  if (!(line.width > 0) || !(line.height > 0)) return null;
  const defaultPadX = Math.max(6, fontSize * 0.24);
  const padLeft = Math.max(0, horizontalPad?.left ?? defaultPadX);
  const padRight = Math.max(0, horizontalPad?.right ?? defaultPadX);
  const padY = Math.max(2, fontSize * 0.06);
  const x = Math.max(0, line.x - padLeft);
  const right = Math.min(maxWidth, line.x + line.width + padRight);
  const width = Math.max(0, right - x);
  if (!(width > 0)) return null;
  const height = line.height + padY * 2;
  const radius = Math.min(height / 2, Math.max(6, fontSize * 0.2));
  return { x, y: line.y - padY, width, height, radius };
}

/**
 * Calcula el margen lateral ideal en píxeles de una pastilla por palabra (`style-word` + `highlight`).
 * Cuando existe una palabra vecina en el mismo renglón a una distancia `gap` en píxeles, acota el margen
 * para dejar aire limpio (sin morder la letra vecina) y evitar que dos pastillas de distinto color se encimen.
 */
export function wordHighlightSidePadding(
  fontSize: number,
  gap?: number,
  neighborHighlighted = false,
): number {
  const ideal = Math.max(5, Math.min(20, fontSize * 0.2));
  if (gap === undefined) return ideal;
  const safeGap = Math.max(0, gap);
  // Si la palabra vecina también lleva pastilla (de otro color), cada lado toma menos de la mitad del hueco.
  const limit = safeGap * (neighborHighlighted ? 0.42 : 0.56);
  return Math.min(ideal, limit);
}

/** Corrida consecutiva de palabras dentro de un renglón que comparten el mismo color de marcador `highlight`. */
export type HighlightWordRun<T extends { highlight?: string }> = {
  /** Índice de la primera palabra de la corrida dentro del renglón. */
  startIndex: number;
  /** Índice de la última palabra de la corrida dentro del renglón. */
  endIndex: number;
  /** Color hexadecimal original de la corrida. */
  color: string;
  /** Palabras pertenecientes a esta pastilla continua, en orden de lectura. */
  words: T[];
};

/**
 * Agrupa palabras consecutivas de un renglón que comparten el mismo color `highlight` (sin distinguir mayúsculas).
 * Lo comparten el texto recto (`wordHighlightPills`) y el texto curvo (`CurvedTextArtwork`) para garantizar
 * la misma fusión continua en ambos renderizadores.
 */
export function groupHighlightRuns<T extends { highlight?: string }>(
  words: readonly T[],
): HighlightWordRun<T>[] {
  const runs: HighlightWordRun<T>[] = [];
  let current: HighlightWordRun<T> | null = null;
  let currentKey = "";
  for (const [index, word] of words.entries()) {
    if (!word.highlight) {
      current = null;
      currentKey = "";
      continue;
    }
    const key = word.highlight.toLowerCase();
    if (current && key === currentKey) {
      current.endIndex = index;
      current.words.push(word);
    } else {
      current = { startIndex: index, endIndex: index, color: word.highlight, words: [word] };
      currentKey = key;
      runs.push(current);
    }
  }
  return runs;
}

/**
 * Equilibra el margen de un borde libre (inicio o fin del renglón) cuando el lado opuesto quedó acotado
 * por una palabra vecina, para que la pastilla se vea visualmente centrada alrededor de la palabra.
 */
export function balanceWordHighlightPads(
  fontSize: number,
  left: { gap?: number; neighborHighlighted: boolean },
  right: { gap?: number; neighborHighlighted: boolean },
): { left: number; right: number } {
  let padLeft = wordHighlightSidePadding(fontSize, left.gap, left.neighborHighlighted);
  let padRight = wordHighlightSidePadding(fontSize, right.gap, right.neighborHighlighted);
  if (left.gap !== undefined && right.gap === undefined) {
    padRight = Math.min(padRight, Math.max(padLeft * 1.25, padLeft + 2));
  } else if (right.gap !== undefined && left.gap === undefined) {
    padLeft = Math.min(padLeft, Math.max(padRight * 1.25, padRight + 2));
  }
  return { left: padLeft, right: padRight };
}

/** Palabra ya posicionada dentro de un renglón para agrupar pastillas consecutivas del mismo color. */
export type HighlightableLineWord = {
  x: number;
  width: number;
  fontSize: number;
  highlight?: string;
};

/**
 * Construye las pastillas de resaltado por palabra para un renglón completo.
 * Cuando dos o más palabras consecutivas comparten el mismo color `highlight`, las fusiona en una sola
 * pastilla continua de marcador sin cortes en los espacios entre ellas, respetando el aire hacia palabras vecinas.
 */
export function wordHighlightPills(
  line: { x: number; y: number; height: number; words: readonly HighlightableLineWord[] },
  maxWidth: number,
): Array<HighlightPill & { color: string }> {
  const pills: Array<HighlightPill & { color: string }> = [];
  for (const run of groupHighlightRuns(line.words)) {
    const runStart = run.words[0].x;
    const runEnd = run.words.reduce((maxRight, word) => Math.max(maxRight, word.x + word.width), runStart);
    const runFontSize = run.words.reduce((maxSize, word) => Math.max(maxSize, word.fontSize), 0);
    const prev = run.startIndex > 0 ? line.words[run.startIndex - 1] : undefined;
    const next = run.endIndex < line.words.length - 1 ? line.words[run.endIndex + 1] : undefined;
    const pads = balanceWordHighlightPads(
      runFontSize,
      {
        gap: prev ? Math.max(0, runStart - (prev.x + prev.width)) : undefined,
        neighborHighlighted: Boolean(prev?.highlight),
      },
      {
        gap: next ? Math.max(0, next.x - runEnd) : undefined,
        neighborHighlighted: Boolean(next?.highlight),
      },
    );
    const pill = highlightPillRect(
      { x: line.x + runStart, y: line.y, width: runEnd - runStart, height: line.height },
      runFontSize,
      maxWidth,
      pads,
    );
    if (pill) pills.push({ ...pill, color: run.color });
  }
  return pills;
}
