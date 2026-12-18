import { defaultGradientEnd } from "./designs";
import type { Bounds } from "./layerLayout";
import type { LayerData } from "./model";

/**
 * Reglas puras y cálculo geométrico del relleno degradado lineal en capas de texto (`text`).
 *
 * Reutiliza los mismos campos del documento v1 que los distintivos y formas (`design.gradientFill`,
 * `design.endColor` y `design.angle`), tomando `item.ink` como color inicial y `design.endColor`
 * como color final. Provee la misma proyección tanto para Konva (`<Text>`), Canvas 2D (`WordTextArtwork`
 * y `CurvedTextArtwork`) y el muestreador de contraste WCAG (`readability.ts`).
 */

/** Puntos de inicio y fin de un degradado lineal en coordenadas locales de la capa. */
export type GradientEndpoints = {
  start: { x: number; y: number };
  end: { x: number; y: number };
};

/** Indica si la capa admite relleno degradado en las letras (solo capas `text` sin imagen). */
export function acceptsTextGradient(item: Pick<LayerData, "kind" | "assetId">): boolean {
  return item.kind === "text" && !item.assetId;
}

/** Indica si la capa de texto tiene el degradado lineal activado actualmente. */
export function hasTextGradient(item: Pick<LayerData, "kind" | "assetId" | "design">): boolean {
  return acceptsTextGradient(item) && item.design?.gradientFill === true;
}

/** Devuelve el color inicial (`ink`) y el color final (`endColor`) efectivos de un texto degradado. */
export function textGradientColors(item: Pick<LayerData, "ink" | "design">): { startColor: string; endColor: string } {
  return {
    startColor: item.ink,
    endColor: item.design?.endColor ?? defaultGradientEnd,
  };
}

/** Devuelve el ángulo del degradado del texto en grados, coincidiendo con el defecto 315° de `gradientAngleOf`. */
export function textGradientAngle(item: Pick<LayerData, "design">): number {
  return item.design?.angle ?? 315;
}

/**
 * Proyecta una caja rectangular (`box`) sobre el ángulo `angle` (en grados) para que el degradado
 * recorra de borde a borde exactamente el área ocupada por el texto sin desperdiciar el aire sobrante.
 */
export function textGradientEndpoints(box: Bounds, angle: number): GradientEndpoints {
  const width = Math.max(1, box.width);
  const height = Math.max(1, box.height);
  const cx = box.x + width / 2;
  const cy = box.y + height / 2;
  const radians = (angle * Math.PI) / 180;
  const dx = Math.cos(radians);
  const dy = Math.sin(radians);
  // Proyección sobre ambos ejes para que el degradado alcance las esquinas al girar el ángulo.
  const reach = (Math.abs(dx) * width + Math.abs(dy) * height) / 2;
  return {
    start: { x: cx - dx * reach, y: cy - dy * reach },
    end: { x: cx + dx * reach, y: cy + dy * reach },
  };
}

/**
 * Calcula la caja envolvente de un conjunto de renglones o palabras en coordenadas locales de la capa.
 * Si la lista está vacía, usa la caja completa de la capa como respaldo seguro.
 */
export function textGradientBox(
  boxes: readonly Bounds[],
  fallbackWidth: number,
  fallbackHeight: number,
): Bounds {
  const valid = boxes.filter((box) => box.width > 0 && box.height > 0);
  if (!valid.length) return { x: 0, y: 0, width: Math.max(1, fallbackWidth), height: Math.max(1, fallbackHeight) };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const box of valid) {
    if (box.x < minX) minX = box.x;
    if (box.y < minY) minY = box.y;
    if (box.x + box.width > maxX) maxX = box.x + box.width;
    if (box.y + box.height > maxY) maxY = box.y + box.height;
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

/**
 * Devuelve las propiedades de relleno Konva para `<Text>`: `{ fill: item.ink }` cuando es sólido,
 * o `{ fillLinearGradientStartPoint, fillLinearGradientEndPoint, fillLinearGradientColorStops }`
 * cuando el degradado de texto está activo.
 */
export function textFillProps(
  item: Pick<LayerData, "kind" | "assetId" | "ink" | "design">,
  box: Bounds,
) {
  if (!hasTextGradient(item)) return { fill: item.ink };
  const { start, end } = textGradientEndpoints(box, textGradientAngle(item));
  const { startColor, endColor } = textGradientColors(item);
  return {
    fillLinearGradientStartPoint: start,
    fillLinearGradientEndPoint: end,
    fillLinearGradientColorStops: [0, startColor, 1, endColor],
  };
}

/**
 * Crea un `CanvasGradient` lineal en coordenadas locales de la capa para dibujar palabras
 * con degradado continuo en `WordTextArtwork`.
 */
export function createCanvasTextGradient(
  context: { createLinearGradient: (x0: number, y0: number, x1: number, y1: number) => CanvasGradient },
  item: Pick<LayerData, "ink" | "design">,
  box: Bounds,
): CanvasGradient {
  const { start, end } = textGradientEndpoints(box, textGradientAngle(item));
  const { startColor, endColor } = textGradientColors(item);
  const gradient = context.createLinearGradient(start.x, start.y, end.x, end.y);
  gradient.addColorStop(0, startColor);
  gradient.addColorStop(1, endColor);
  return gradient;
}

/**
 * Transforma los extremos globales del degradado al espacio rotado y trasladado de un glifo curvo
 * (`translate(gx, gy)` + `rotate(rotation)`), de modo que el degradado fluya sin cortes a lo largo del arco.
 */
export function localGlyphGradientEndpoints(
  endpoints: GradientEndpoints,
  glyphX: number,
  glyphY: number,
  rotation: number,
): GradientEndpoints {
  const cos = Math.cos(-rotation);
  const sin = Math.sin(-rotation);
  const toLocal = (point: { x: number; y: number }) => {
    const dx = point.x - glyphX;
    const dy = point.y - glyphY;
    return {
      x: dx * cos - dy * sin,
      y: dx * sin + dy * cos,
    };
  };
  return {
    start: toLocal(endpoints.start),
    end: toLocal(endpoints.end),
  };
}

/**
 * Crea el `CanvasGradient` transformado para un glifo individual en `CurvedTextArtwork`,
 * conservando la dirección exacta del degradado del bloque completo.
 */
export function createLocalGlyphGradient(
  context: { createLinearGradient: (x0: number, y0: number, x1: number, y1: number) => CanvasGradient },
  endpoints: GradientEndpoints,
  startColor: string,
  endColor: string,
  glyphX: number,
  glyphY: number,
  rotation: number,
): CanvasGradient {
  const local = localGlyphGradientEndpoints(endpoints, glyphX, glyphY, rotation);
  const gradient = context.createLinearGradient(local.start.x, local.start.y, local.end.x, local.end.y);
  gradient.addColorStop(0, startColor);
  gradient.addColorStop(1, endColor);
  return gradient;
}

/** Parsea un color hexadecimal `#rrggbb` a canales RGB `0..255`. */
function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    Number.parseInt(clean.slice(0, 2), 16) || 0,
    Number.parseInt(clean.slice(2, 4), 16) || 0,
    Number.parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

/** Convierte un canal `0..255` en dos dígitos hexadecimales. */
function toHexByte(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0");
}

/**
 * Evalúa el color hexadecimal `#rrggbb` real que pinta el degradado lineal en un punto local `(x, y)`
 * dentro de la capa. Lo usa la medición de contraste WCAG (`agentMeasurement.ts` / `readability.ts`)
 * para detectar si alguno de los extremos del degradado pierde legibilidad contra el fondo.
 */
export function sampleTextGradientHex(
  item: Pick<LayerData, "ink" | "design">,
  box: Bounds,
  point: { x: number; y: number },
): string {
  const { start, end } = textGradientEndpoints(box, textGradientAngle(item));
  const vx = end.x - start.x;
  const vy = end.y - start.y;
  const lenSq = vx * vx + vy * vy;
  // Proyección escalar acotada a [0, 1] entre el color inicial y el color final.
  const t = lenSq > 0
    ? Math.max(0, Math.min(1, ((point.x - start.x) * vx + (point.y - start.y) * vy) / lenSq))
    : 0;
  const { startColor, endColor } = textGradientColors(item);
  const [r0, g0, b0] = parseHexRgb(startColor);
  const [r1, g1, b1] = parseHexRgb(endColor);
  const r = r0 + (r1 - r0) * t;
  const g = g0 + (g1 - g0) * t;
  const b = b0 + (b1 - b0) * t;
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}
