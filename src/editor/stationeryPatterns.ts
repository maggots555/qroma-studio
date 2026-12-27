import { contrastInkOnHex } from "./chartExtras";

/**
 * Utilidades puras para los acabados táctiles de papelería nativa:
 * - `tapePattern` en `washiTape`: tramas de rayas, lunares o fibra papelera con contraste automático.
 * - `waxSeal`: trazos de brillo y sombra interior para simular cera real prensada.
 * - `filmLabel` en `photoFilm`: longitud máxima de la marca de negativo (ej. "05A", "QROMA 400").
 */

/** Tramas táctiles opcionales admitidas en `washiTape` mediante `design.tapePattern`. */
export const tapePatterns = ["stripes", "polka", "grain"] as const;
export type TapePattern = (typeof tapePatterns)[number];

/** Etiquetas legibles en español para el selector del Inspector. */
export const tapePatternLabels: Record<TapePattern, string> = {
  stripes: "Rayas diagonales",
  polka: "Lunares",
  grain: "Fibra de papel",
};

/** Máximo de caracteres permitidos para la marca impresa en el margen del rollo `photoFilm`. */
export const filmLabelMaxLength = 16;

/**
 * Trazos SVG sutiles en el viewBox `100×100` de `waxSeal` para dar relieve táctil:
 * arco de brillo superior-izquierdo y media luna de sombra inferior-derecha dentro del disco central.
 */
export const waxSealHighlightPath = "M30 46A21 21 0 0 1 56 29";
export const waxSealShadowArcPath = "M70 54A21 21 0 0 1 44 71";

// Caché en memoria por clave `pattern|color` para reutilizar mosaicos sin recrear canvas en cada frame.
const washiTileCache = new Map<string, HTMLCanvasElement>();

/** Devuelve el trazo translúcido con mejor contraste sobre el color base de la cinta washi. */
export function washiPatternInk(baseHex: string, strong = false): string {
  const ink = contrastInkOnHex(baseHex);
  if (ink === "#ffffff") {
    return strong ? "rgba(255, 255, 255, 0.34)" : "rgba(255, 255, 255, 0.2)";
  }
  return strong ? "rgba(38, 28, 34, 0.2)" : "rgba(38, 28, 34, 0.11)";
}

/**
 * Crea o recupera un mosaico continuo de `24×24 px` para estampar dentro del contorno rasgado de `washiTape`.
 * Devuelve `null` fuera del navegador (SSR o pruebas unitarias sin DOM).
 */
export function washiPatternCanvas(pattern: TapePattern, baseHex: string): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const key = `${pattern}|${baseHex.toLowerCase()}`;
  const cached = washiTileCache.get(key);
  if (cached) return cached;

  const size = 24;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  if (pattern === "stripes") {
    ctx.strokeStyle = washiPatternInk(baseHex, true);
    ctx.lineWidth = 4;
    ctx.lineCap = "square";
    ctx.beginPath();
    ctx.moveTo(-6, 6);
    ctx.lineTo(6, -6);
    ctx.moveTo(0, size);
    ctx.lineTo(size, 0);
    ctx.moveTo(size - 6, size + 6);
    ctx.lineTo(size + 6, size - 6);
    ctx.stroke();
  } else if (pattern === "polka") {
    ctx.fillStyle = washiPatternInk(baseHex, true);
    const dots = [
      { x: 6, y: 6 },
      { x: 18, y: 18 },
    ];
    for (const dot of dots) {
      ctx.beginPath();
      ctx.arc(dot.x, dot.y, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Fibra papelera determinista: pequeños trazos orgánicos cortos que imitan papel washi japonés.
    ctx.strokeStyle = washiPatternInk(baseHex, false);
    ctx.lineWidth = 1;
    ctx.lineCap = "round";
    const fibers: Array<[number, number, number, number]> = [
      [2, 5, 7, 3],
      [13, 4, 18, 6],
      [5, 13, 10, 15],
      [16, 12, 21, 10],
      [3, 21, 8, 19],
      [14, 20, 19, 22],
      [10, 9, 12, 12],
      [20, 4, 22, 7],
    ];
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of fibers) {
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
    ctx.stroke();
  }

  washiTileCache.set(key, canvas);
  return canvas;
}
