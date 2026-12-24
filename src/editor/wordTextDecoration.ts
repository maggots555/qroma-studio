import { contrastInkOnHex } from "./chartExtras";
import type { WordUnderlineStyle } from "./wordStyles";

/** Color de marcador por defecto de alto contraste cuando la palabra no define `underlineColor`. */
export const defaultWordMarkerColor = "#facc15";

/** Resuelve el color efectivo de un subrayado `solid`, `wavy` o `marker`. */
export function resolveWordUnderlineColor(
  style: WordUnderlineStyle,
  ink: string,
  underlineColor?: string,
): string {
  if (underlineColor) return underlineColor;
  if (style === "marker") {
    // Sobre tintas oscuras/saturadas (que prefieren texto claro encima), usa amarillo resaltador cálido.
    return contrastInkOnHex(ink) === "#ffffff" ? defaultWordMarkerColor : ink;
  }
  return ink;
}

/**
 * Geometría pura para los trazos decorativos por palabra (`underline`: `"solid" | "wavy" | "marker"`
 * y `strike`: `true`) sobre los renglones ya dispuestos por `wordTextLayout.ts`.
 *
 * Agrupa palabras consecutivas del mismo renglón que comparten estilo y color para dibujar
 * un solo trazo continuo (sin huecos entre palabras) en el lienzo, la vista previa y el PNG.
 */

/** Datos mínimos de una palabra dispuesta por `layoutWordText` para calcular sus trazos. */
export type DecoratedWord = {
  x: number;
  width: number;
  fontSize: number;
  ink: string;
  underline?: WordUnderlineStyle;
  underlineColor?: string;
  strike?: boolean;
};

/** Datos mínimos de un renglón dispuesto por `layoutWordText`. */
export type DecoratedLine = {
  x: number;
  baseline: number;
  words: readonly DecoratedWord[];
};

/** Segmento continuo de subrayado (`solid`, `wavy` o `marker`) sobre un renglón. */
export type WordUnderlineSegment = {
  style: WordUnderlineStyle;
  color: string;
  x: number;
  y: number;
  width: number;
  thickness: number;
  /** Altura de onda usada únicamente por el estilo `wavy`. */
  amplitude: number;
  /** Longitud horizontal de cada ciclo de onda usada únicamente por `wavy`. */
  wavelength: number;
};

/** Segmento continuo de tachado horizontal (`strike`) sobre un renglón. */
export type WordStrikeSegment = {
  color: string;
  x: number;
  y: number;
  width: number;
  thickness: number;
};

/**
 * Calcula los segmentos continuos de subrayado para un renglón, fusionando palabras contiguas
 * que tengan el mismo estilo (`solid`, `wavy` o `marker`) y el mismo color de tinta.
 */
export function wordUnderlineSegments(line: DecoratedLine): WordUnderlineSegment[] {
  const segments: WordUnderlineSegment[] = [];
  let active: { style: WordUnderlineStyle; color: string; startX: number; endX: number; fontSize: number } | null = null;

  /** Cierra el tramo activo y calcula sus medidas tipográficas proporcionales al mayor tamaño del tramo. */
  function flush() {
    if (!active) return;
    const width = active.endX - active.startX;
    if (width <= 0) {
      active = null;
      return;
    }
    const size = active.fontSize;
    if (active.style === "marker") {
      // El trazo de marcador se dibuja detrás de la base de las letras como un subrayador translúcido.
      const thickness = Math.max(4, size * 0.28);
      segments.push({
        style: "marker",
        color: active.color,
        x: active.startX - size * 0.06,
        y: line.baseline - size * 0.14,
        width: width + size * 0.12,
        thickness,
        amplitude: 0,
        wavelength: 0,
      });
    } else if (active.style === "wavy") {
      segments.push({
        style: "wavy",
        color: active.color,
        x: active.startX,
        y: line.baseline + size * 0.19,
        width,
        thickness: Math.max(1.5, size * 0.06),
        amplitude: Math.max(1.6, size * 0.045),
        wavelength: Math.max(9, size * 0.3),
      });
    } else {
      segments.push({
        style: "solid",
        color: active.color,
        x: active.startX,
        y: line.baseline + size * 0.17,
        width,
        thickness: Math.max(1.5, size * 0.068),
        amplitude: 0,
        wavelength: 0,
      });
    }
    active = null;
  }

  for (const word of line.words) {
    if (!word.underline) {
      flush();
      continue;
    }
    const wordLeft = line.x + word.x;
    const wordRight = wordLeft + word.width;
    const effectiveColor = resolveWordUnderlineColor(word.underline, word.ink, word.underlineColor);
    if (active && active.style === word.underline && active.color.toLowerCase() === effectiveColor.toLowerCase()) {
      active.endX = Math.max(active.endX, wordRight);
      active.fontSize = Math.max(active.fontSize, word.fontSize);
    } else {
      flush();
      active = { style: word.underline, color: effectiveColor, startX: wordLeft, endX: wordRight, fontSize: word.fontSize };
    }
  }
  flush();
  return segments;
}

/**
 * Calcula los segmentos continuos de tachado (`strike`) para un renglón, fusionando palabras contiguas
 * del mismo color para que el trazo cruce limpio por el centro de la altura media.
 */
export function wordStrikeSegments(line: DecoratedLine): WordStrikeSegment[] {
  const segments: WordStrikeSegment[] = [];
  let active: { color: string; startX: number; endX: number; fontSize: number } | null = null;

  /** Cierra el tramo activo de tachado y calcula su altura sobre la línea base. */
  function flush() {
    if (!active) return;
    const width = active.endX - active.startX;
    if (width > 0) {
      const size = active.fontSize;
      segments.push({
        color: active.color,
        x: active.startX - size * 0.03,
        y: line.baseline - size * 0.28,
        width: width + size * 0.06,
        thickness: Math.max(1.5, size * 0.068),
      });
    }
    active = null;
  }

  for (const word of line.words) {
    if (!word.strike) {
      flush();
      continue;
    }
    const wordLeft = line.x + word.x;
    const wordRight = wordLeft + word.width;
    if (active && active.color.toLowerCase() === word.ink.toLowerCase()) {
      active.endX = Math.max(active.endX, wordRight);
      active.fontSize = Math.max(active.fontSize, word.fontSize);
    } else {
      flush();
      active = { color: word.ink, startX: wordLeft, endX: wordRight, fontSize: word.fontSize };
    }
  }
  flush();
  return segments;
}

/** Genera los vértices de una onda suave para dibujar subrayados `wavy` de forma determinista. */
export function wavyUnderlinePoints(segment: WordUnderlineSegment): Array<{ x: number; y: number }> {
  const wavelength = Math.max(4, segment.wavelength);
  const steps = Math.max(8, Math.ceil((segment.width / wavelength) * 8));
  const points: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const x = segment.x + segment.width * t;
    const phase = ((x - segment.x) / wavelength) * Math.PI * 2;
    points.push({ x, y: segment.y + Math.sin(phase) * segment.amplitude });
  }
  return points;
}
