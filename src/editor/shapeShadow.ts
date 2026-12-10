import { techDesignOf } from "./designs";
import { diagonalBandStyles } from "./diagonals";
import { isGraphicStyle } from "./graphics";
import type { LayerData } from "./model";

// La misma escala que la sombra de apoyo de una foto: 0 la apaga y 1 es la más oscura que dibuja Qroma.
export const shapeShadowLimits = { min: 0, max: 1 } as const;
// Si la capa no guardó color, la sombra corta sigue negra para no cambiar las placas que ya existían.
export const defaultShapeShadowColor = "#000000";

type ShadowLayer = Pick<LayerData, "kind" | "style">;

/**
 * Indica si la capa puede apoyar una sombra corta.
 * Sirve en distintivos y en formas rellenas. Una foto ya tiene su sombra de apoyo,
 * el texto tiene la suya, y un patrón, una diagonal o un conector no tienen una placa que levantar.
 */
export function acceptsShapeShadow(item: ShadowLayer) {
  if (item.kind === "badge") return true;
  if (item.kind !== "graphic" || item.style === "connector" || item.style === "spotlight" || item.style === "speedLines") return false;
  if (techDesignOf(item.style)) return false;
  if ((diagonalBandStyles as readonly string[]).includes(item.style)) return false;
  return isGraphicStyle(item.style);
}

/**
 * Convierte la fuerza guardada en la sombra que Konva dibuja, en píxeles del anuncio.
 * La fuerza va de 0 a 1, igual que en el inspector y en la receta. 0 no dibuja nada.
 * El lado corto de la capa decide qué tan baja y difusa queda, para que se lea como piso y no como una mancha.
 * scale compensa el aumento de una forma: Konva vuelve a multiplicar el desenfoque por esa escala.
 * color es el hexadecimal guardado. Si no hay, la sombra queda negra.
 */
export function shapeShadowProps(
  strength: number,
  width: number,
  height: number,
  scale: { x: number; y: number } = { x: 1, y: 1 },
  color = defaultShapeShadowColor,
) {
  if (!(strength > 0) || !(width > 0) || !(height > 0)) return {};
  const short = Math.min(width, height);
  const offset = Math.min(12, Math.max(2, short * 0.06));
  const blur = Math.min(18, Math.max(3, short * 0.12));
  const scaleY = Math.max(Math.abs(scale.y), 0.0001);
  const blurScale = Math.max(Math.min(Math.abs(scale.x), Math.abs(scale.y)), 0.0001);
  // Un color vacío no debe apagar la sombra: se vuelve al negro de siempre.
  const shadowColor = color || defaultShapeShadowColor;
  return {
    shadowColor,
    shadowOpacity: Math.min(0.55, strength * 0.55),
    shadowBlur: blur / blurScale,
    shadowOffsetX: 0,
    shadowOffsetY: offset / scaleY,
  };
}
