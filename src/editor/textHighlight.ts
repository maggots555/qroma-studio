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
 * Calcula la pastilla redondeada para un renglón de texto, con margen horizontal cómodo
 * y limitada al ancho de la capa para no salirse de la caja al alinear a la izquierda o derecha.
 */
export function highlightPillRect(line: TextLineBox, fontSize: number, maxWidth: number): HighlightPill | null {
  if (!(line.width > 0) || !(line.height > 0)) return null;
  const padX = Math.max(6, fontSize * 0.24);
  const padY = Math.max(2, fontSize * 0.06);
  const x = Math.max(0, line.x - padX);
  const right = Math.min(maxWidth, line.x + line.width + padX);
  const width = Math.max(0, right - x);
  if (!(width > 0)) return null;
  const height = line.height + padY * 2;
  const radius = Math.min(height / 2, Math.max(6, fontSize * 0.2));
  return { x, y: line.y - padY, width, height, radius };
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
 * pastilla continua de marcador sin cortes en los espacios entre ellas.
 */
export function wordHighlightPills(
  line: { x: number; y: number; height: number; words: readonly HighlightableLineWord[] },
  maxWidth: number,
): Array<HighlightPill & { color: string }> {
  const pills: Array<HighlightPill & { color: string }> = [];
  let runStart = 0;
  let runEnd = 0;
  let runFontSize = 0;
  let runColor: string | null = null;

  /** Cierra y agrega el tramo continuo actual si tenía un color de resaltado activo. */
  function flush() {
    if (!runColor) return;
    const pill = highlightPillRect(
      { x: line.x + runStart, y: line.y, width: runEnd - runStart, height: line.height },
      runFontSize,
      maxWidth,
    );
    if (pill) pills.push({ ...pill, color: runColor });
    runColor = null;
  }

  for (const word of line.words) {
    if (!word.highlight) {
      flush();
      continue;
    }
    if (runColor === word.highlight) {
      // Extiende la misma pastilla sobre el espacio hasta el borde derecho de esta palabra.
      runEnd = Math.max(runEnd, word.x + word.width);
      runFontSize = Math.max(runFontSize, word.fontSize);
    } else {
      flush();
      runColor = word.highlight;
      runStart = word.x;
      runEnd = word.x + word.width;
      runFontSize = word.fontSize;
    }
  }
  flush();
  return pills;
}
