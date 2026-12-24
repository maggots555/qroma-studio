/**
 * Cálculo puro de la sombra de semitono cómic (`shadowStyle: "halftone"`) para tarjetas,
 * placas y distintivos rectangulares.
 *
 * En lugar de un bloque sólido o difuminado, proyecta una trama regular en tresbolillo de puntos
 * desplazada abajo-derecha detrás de la forma principal, 100 % determinista entre lienzo y PNG.
 */

export type HalftoneShadowLayout = {
  offsetX: number;
  offsetY: number;
  step: number;
  dotRadius: number;
  color: string;
  opacity: number;
};

/** Calcula el desplazamiento, paso de rejilla, radio y opacidad de una sombra de semitono. */
export function halftoneShadowLayout(
  strength: number,
  width: number,
  height: number,
  color = "#000000",
): HalftoneShadowLayout | null {
  if (!(strength > 0) || !(width > 0) || !(height > 0)) return null;
  const short = Math.min(width, height);
  const offset = Math.min(20, Math.max(6, Math.round(short * 0.08)));
  // Curva sublineal: mantiene paso equilibrado entre chips pequeños (40 px) y tarjetas grandes (420 px).
  const step = Math.min(10, Math.max(7, Math.round(6 + Math.sqrt(short) * 0.22)));
  const clamped = Math.min(1, Math.max(0.05, strength));
  const dotRadius = Math.max(1.25, step * (0.22 + clamped * 0.12));
  return {
    offsetX: offset,
    offsetY: offset,
    step,
    dotRadius,
    color: color || "#000000",
    opacity: Math.min(0.95, 0.45 + clamped * 0.5),
  };
}

/** Genera las coordenadas de los puntos en tresbolillo que llenan una caja `width × height`. */
export function halftoneShadowDots(
  width: number,
  height: number,
  layout: HalftoneShadowLayout,
): Array<{ x: number; y: number }> {
  const dots: Array<{ x: number; y: number }> = [];
  const rowStep = layout.step * 0.866;
  const rows = Math.ceil(height / rowStep) + 1;
  const cols = Math.ceil(width / layout.step) + 1;
  for (let row = 0; row <= rows; row += 1) {
    const y = row * rowStep;
    const xOffset = (row % 2) * (layout.step * 0.5);
    for (let col = -1; col <= cols; col += 1) {
      const x = col * layout.step + xOffset;
      if (x < -layout.dotRadius || x > width + layout.dotRadius) continue;
      if (y < -layout.dotRadius || y > height + layout.dotRadius) continue;
      dots.push({ x, y });
    }
  }
  return dots;
}
