import { techDesignOf } from "./designs";
import { diagonalBandStyles } from "./diagonals";
import { isGraphicStyle } from "./graphics";
import type { LayerData } from "./model";

// La misma escala que la sombra de apoyo de una foto: 0 la apaga y 1 es la más oscura que dibuja Qroma.
export const shapeShadowLimits = { min: 0, max: 1 } as const;
// Si la capa no guardó color, la sombra corta sigue negra para no cambiar las placas que ya existían.
export const defaultShapeShadowColor = "#000000";

/** Estilos de sombra disponibles: suave (difuminada), dura (bloque sólido cómic) o semitono (trama de puntos cómic). */
export const shadowStyles = ["soft", "hard", "halftone"] as const;
export type ShadowStyle = (typeof shadowStyles)[number];

/** Etiquetas visibles para el selector de estilo de sombra en el inspector. */
export const shadowStyleLabels: Record<ShadowStyle, string> = {
  soft: "Suave",
  hard: "Dura (cómic)",
  halftone: "Semitono (cómic)",
};

type ShadowLayer = Pick<LayerData, "kind" | "style">;

/**
 * Indica si la capa puede apoyar una sombra corta.
 * Sirve en fotos (como sombra de tarjeta sobre su marco), distintivos y formas rellenas.
 * El texto tiene su propia sombra, y un patrón, una diagonal o un conector no tienen una placa que levantar.
 */
export function acceptsShapeShadow(item: ShadowLayer) {
  if (item.kind === "badge" || item.kind === "photo") return true;
  if (item.kind !== "graphic" || item.style === "connector" || item.style === "spotlight" || item.style === "speedLines") return false;
  if (techDesignOf(item.style)) return false;
  if ((diagonalBandStyles as readonly string[]).includes(item.style)) return false;
  return isGraphicStyle(item.style);
}

/**
 * Convierte la fuerza guardada en la sombra que Konva dibuja, en píxeles del anuncio.
 * La fuerza va de 0 a 1, igual que en el inspector y en la receta. 0 no dibuja nada.
 * En modo `"soft"` (defecto) aplica difuminado hacia abajo; en `"hard"` pinta una sombra sólida
 * sin difuminado desplazada en diagonal abajo-derecha (estilo cómic / neo-brutalismo).
 * `scale` compensa el aumento de una forma: Konva vuelve a multiplicar el desenfoque y el desplazamiento.
 */
export function shapeShadowProps(
  strength: number,
  width: number,
  height: number,
  scale: { x: number; y: number } = { x: 1, y: 1 },
  color = defaultShapeShadowColor,
  shadowStyle: ShadowStyle = "soft",
) {
  if (!(strength > 0) || !(width > 0) || !(height > 0)) return {};
  const short = Math.min(width, height);
  const scaleX = Math.max(Math.abs(scale.x), 0.0001);
  const scaleY = Math.max(Math.abs(scale.y), 0.0001);
  // Konva multiplica shadowOffset por el signo de la escala; conservar el signo mantiene la sombra siempre abajo-derecha.
  const signedX = scale.x < 0 ? -scaleX : scaleX;
  const signedY = scale.y < 0 ? -scaleY : scaleY;
  // Un color vacío no debe apagar la sombra: se vuelve al negro de siempre.
  const shadowColor = color || defaultShapeShadowColor;
  if (shadowStyle === "hard" || shadowStyle === "halftone") {
    // Las placas rectangulares montan HalftoneRectShadow y omiten esta sombra;
    // cualquier otra capa con "halftone" cae a sombra dura cómic en lugar de perder su sombra en silencio.
    const hardOffset = Math.min(14, Math.max(3, short * 0.05));
    return {
      shadowColor,
      shadowOpacity: Math.min(1, strength),
      shadowBlur: 0,
      shadowOffsetX: hardOffset / signedX,
      shadowOffsetY: hardOffset / signedY,
    };
  }
  const offset = Math.min(12, Math.max(2, short * 0.06));
  const blur = Math.min(18, Math.max(3, short * 0.12));
  const blurScale = Math.max(Math.min(Math.abs(scale.x), Math.abs(scale.y)), 0.0001);
  return {
    shadowColor,
    shadowOpacity: Math.min(0.55, strength * 0.55),
    shadowBlur: blur / blurScale,
    shadowOffsetX: 0,
    shadowOffsetY: offset / signedY,
  };
}
