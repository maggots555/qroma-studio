import { contrastInkOnHex } from "./chartExtras";

/**
 * Mosaico diagonal reutilizable para el acabado rayado opcional (`design.patternFill: true`)
 * dentro de las barras de `barChart` (tanto verticales como horizontales).
 *
 * Aporta el look editorial de carteles tipo Rewind/risografía manteniendo los colores reales
 * de cada barra mediante un lienzo auxiliar superpuesto (`source-over`) con líneas translúcidas
 * de alto contraste automático.
 */

// Caché en memoria por color de trazo para evitar regenerar lienzos repetidos en cada frame de Konva.
const tileCache = new Map<string, HTMLCanvasElement>();

/** Devuelve el color de raya diagonal translúcida que mejor contrasta con el color de fondo de la barra. */
export function barStripeStrokeColor(fillHex: string): string {
  const ink = contrastInkOnHex(fillHex);
  return ink === "#ffffff" ? "rgba(255, 255, 255, 0.24)" : "rgba(15, 23, 42, 0.16)";
}

/**
 * Crea o recupera un mosaico de 16×16 px con rayas diagonales a 45° para dibujar encima de una barra.
 * Devuelve `null` fuera del navegador (SSR o pruebas unitarias sin DOM).
 */
export function barStripePatternCanvas(fillHex: string): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const stroke = barStripeStrokeColor(fillHex);
  const cached = tileCache.get(stroke);
  if (cached) return cached;

  const size = 16;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.strokeStyle = stroke;
  ctx.lineWidth = 3;
  ctx.lineCap = "square";
  // Tres segmentos cubren las cuatro esquinas para que el mosaico repita sin costuras.
  ctx.beginPath();
  ctx.moveTo(-4, 4);
  ctx.lineTo(4, -4);
  ctx.moveTo(0, size);
  ctx.lineTo(size, 0);
  ctx.moveTo(size - 4, size + 4);
  ctx.lineTo(size + 4, size - 4);
  ctx.stroke();

  tileCache.set(stroke, canvas);
  return canvas;
}

/**
 * Decide si una barra concreta recibe la superposición rayada:
 * - Si `patternFill` no está activo, devuelve `false`.
 * - Si existe `highlightIndex`, raya únicamente la barra destacada para guiar la mirada.
 * - Si no hay índice destacado, raya toda la serie de forma uniforme.
 */
export function shouldStripeBar(
  patternFill: boolean | undefined,
  barIndex: number,
  highlightIndex: number | undefined,
): boolean {
  if (!patternFill) return false;
  return highlightIndex === undefined || highlightIndex === barIndex;
}
