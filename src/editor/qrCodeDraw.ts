import type { Context } from "konva/lib/Context";
import { isModuleInLogoHole, isQrFinderModule, type QrCodeGeometry } from "./qrCodeGeometry";

/**
 * Traza un rectángulo con esquinas redondeadas compatible con `Konva.Context` y `CanvasRenderingContext2D`.
 */
function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const safeR = Math.max(0, Math.min(radius, Math.min(width, height) / 2));
  if (safeR > 0 && typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, width, height, safeR);
  } else {
    ctx.rect(x, y, width, height);
  }
}

/**
 * Dibuja un patrón de búsqueda 7×7 ("ojo" del QR) estilizado para los modos `"rounded"` y `"dots"`.
 * Mantiene proporciones exactas ISO (anillo exterior 7×7 con trazo de 1 módulo y núcleo 3×3)
 * para que las cámaras detecten el símbolo de forma instantánea incluso con módulos circulares.
 */
function drawStylizedFinder(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  modulePx: number,
  foreground: string,
  background: string,
  isDots: boolean,
) {
  const outer = modulePx * 7;
  const inner = modulePx * 5;
  const core = modulePx * 3;
  const outerR = modulePx * (isDots ? 2.1 : 1.5);
  const innerR = modulePx * (isDots ? 1.45 : 0.95);
  const coreR = modulePx * (isDots ? 1.5 : 0.72);

  // Anillo exterior oscuro.
  ctx.beginPath();
  traceRoundedRect(ctx, x, y, outer, outer, outerR);
  ctx.fillStyle = foreground;
  ctx.fill();

  // Anillo interior claro con el color real de la tarjeta del QR.
  ctx.beginPath();
  traceRoundedRect(ctx, x + modulePx, y + modulePx, inner, inner, innerR);
  ctx.fillStyle = background;
  ctx.fill();

  // Núcleo central oscuro 3×3.
  ctx.beginPath();
  traceRoundedRect(ctx, x + modulePx * 2, y + modulePx * 2, core, core, coreR);
  ctx.fillStyle = foreground;
  ctx.fill();
}

/**
 * Pinta la matriz QR completa sobre un contexto Konva respetando el estilo de módulos
 * (`"square"`, `"rounded"` o `"dots"`), los tres patrones de búsqueda estilizados y el hueco limpio del logo.
 */
export function drawQrMatrix(context: Context, geom: QrCodeGeometry) {
  const { matrix, originX, originY, modulePx, foreground, background, dotStyle, logo } = geom;
  const ctx = context._context as CanvasRenderingContext2D;
  ctx.save();

  if (dotStyle === "square") {
    // Un solo camino con micro-solape solo hacia vecinos oscuros elimina costuras subpíxel en miniaturas.
    const overlap = Math.min(0.6, Math.max(0.35, modulePx * 0.06));
    ctx.beginPath();
    for (let row = 0; row < matrix.size; row += 1) {
      const y = originY + row * modulePx;
      const line = matrix.modules[row];
      for (let col = 0; col < matrix.size; col += 1) {
        if (!line[col]) continue;
        if (isModuleInLogoHole(row, col, matrix.size, originX, originY, modulePx, logo)) continue;
        const extendRight = col + 1 < matrix.size && line[col + 1]
          && !isModuleInLogoHole(row, col + 1, matrix.size, originX, originY, modulePx, logo)
          ? overlap : 0;
        const extendBottom = row + 1 < matrix.size && matrix.modules[row + 1][col]
          && !isModuleInLogoHole(row + 1, col, matrix.size, originX, originY, modulePx, logo)
          ? overlap : 0;
        ctx.rect(originX + col * modulePx, y, modulePx + extendRight, modulePx + extendBottom);
      }
    }
    ctx.fillStyle = foreground;
    ctx.fill();
    ctx.restore();
    return;
  }

  const isDots = dotStyle === "dots";
  // Los 3 patrones de búsqueda se dibujan como ojos limpios para máxima velocidad de lectura óptica.
  drawStylizedFinder(ctx, originX, originY, modulePx, foreground, background, isDots);
  drawStylizedFinder(ctx, originX + (matrix.size - 7) * modulePx, originY, modulePx, foreground, background, isDots);
  drawStylizedFinder(ctx, originX, originY + (matrix.size - 7) * modulePx, modulePx, foreground, background, isDots);

  ctx.beginPath();
  const inset = isDots ? modulePx * 0.06 : modulePx * 0.04;
  const cell = Math.max(0.5, modulePx - inset * 2);
  const dotRadius = cell / 2;
  const roundedR = cell * 0.34;
  for (let row = 0; row < matrix.size; row += 1) {
    const y = originY + row * modulePx;
    const line = matrix.modules[row];
    for (let col = 0; col < matrix.size; col += 1) {
      if (!line[col] || isQrFinderModule(row, col, matrix.size)) continue;
      if (isModuleInLogoHole(row, col, matrix.size, originX, originY, modulePx, logo)) continue;
      const x = originX + col * modulePx;
      if (isDots) {
        const cx = x + modulePx / 2;
        const cy = y + modulePx / 2;
        ctx.moveTo(cx + dotRadius, cy);
        ctx.arc(cx, cy, dotRadius, 0, Math.PI * 2);
      } else {
        traceRoundedRect(ctx, x + inset, y + inset, cell, cell, roundedR);
      }
    }
  }
  ctx.fillStyle = foreground;
  ctx.fill();
  ctx.restore();
}
