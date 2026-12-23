import type { Context } from "konva/lib/Context";
import type { LayerData } from "./model";
import { surface } from "./photoRender";
import { defaultTextShadowColor, defaultTextShadowOffset, type textEffects } from "./textEffects";

/**
 * Cálculos puros para la extrusión / sombra 3D larga en texto (`design.textExtrude`).
 *
 * Genera pasos continuos de atrás hacia adelante a lo largo del vector `(offsetX, offsetY)`
 * para formar un bloque 3D sólido y nítido en texto recto, texto con estilos por palabra,
 * texto curvo/sello circular y logos tipográficos sin duplicar capas en el documento.
 */

/** Nombre del nodo Konva que dibuja la extrusión 3D en texto recto para ocultarlo al medir contraste. */
export const textExtrusionNodeName = "layer-text-extrusion";

/** Límite superior de pasos intermedios para mantener fluidez en desplazamientos largos (hasta 80 px). */
const maxExtrusionSteps = 80;

/** Plan de extrusión listo para dibujar en Konva o Canvas 2D. */
export type TextExtrusionPlan = {
  /** Desplazamientos `(x, y)` ordenados del extremo más lejano al más cercano al texto frontal. */
  steps: Array<{ x: number; y: number }>;
  /** Color hexadecimal base de la extrusión (`design.textShadowColor` o negro). */
  color: string;
  /** Opacidad global del bloque extruido (0 a 1). */
  opacity: number;
  /** Desplazamiento total horizontal en píxeles del anuncio. */
  offsetX: number;
  /** Desplazamiento total vertical en píxeles del anuncio. */
  offsetY: number;
};

/** Indica si una capa de texto tiene extrusión 3D activa y visible (`textExtrude` y `textShadowOpacity > 0`). */
export function isTextExtruded(design: LayerData["design"]): boolean {
  return Boolean(design?.textExtrude && (design?.textShadowOpacity ?? 0) > 0);
}

/**
 * Calcula los pasos de extrusión 3D para una capa de texto según sus desplazamientos guardados
 * (o la diagonal por defecto según `fontSize`). Devuelve `null` si la extrusión está apagada o tiene longitud 0.
 */
export function textExtrusionPlan(
  design: LayerData["design"],
  fontSize: number,
): TextExtrusionPlan | null {
  if (!isTextExtruded(design)) return null;
  const defaults = defaultTextShadowOffset(design, fontSize);
  const offsetX = design?.textShadowOffsetX ?? defaults.x;
  const offsetY = design?.textShadowOffsetY ?? defaults.y;
  const distance = Math.hypot(offsetX, offsetY);
  if (distance < 0.5) return null;

  // Un paso por píxel garantiza un bloque continuo sin escalones visibles incluso en ángulos oblicuos.
  const count = Math.max(2, Math.min(maxExtrusionSteps, Math.ceil(distance)));
  const steps: Array<{ x: number; y: number }> = [];
  for (let i = count; i >= 1; i -= 1) {
    const ratio = i / count;
    steps.push({ x: offsetX * ratio, y: offsetY * ratio });
  }

  return {
    steps,
    color: design?.textShadowColor ?? defaultTextShadowColor,
    opacity: Math.min(1, Math.max(0, design?.textShadowOpacity ?? 0)),
    offsetX,
    offsetY,
  };
}

/**
 * Retira las propiedades de sombra nativa de Konva de un objeto de efectos de texto cuando
 * la extrusión 3D se encarga de dibujar la sombra, evitando duplicar difuminados encima del bloque.
 */
export function textEffectsWithoutShadow(effects: ReturnType<typeof textEffects>) {
  const {
    shadowColor: _c,
    shadowOpacity: _o,
    shadowBlur: _b,
    shadowOffsetX: _x,
    shadowOffsetY: _y,
    ...rest
  } = effects;
  return rest;
}

/**
 * Dibuja los pasos de extrusión 3D sobre el contexto Konva recibido (`WordTextArtwork` y `CurvedTextArtwork`).
 * Cuando la opacidad es 100 % pinta directamente; cuando es semitransparente compone todos los pasos
 * primero en un lienzo auxiliar para evitar acumulación oscura en las zonas superpuestas.
 */
export function paintExtrusionLayer(
  context: Context,
  width: number,
  height: number,
  extrusion: TextExtrusionPlan,
  pad: number,
  drawStep: (ctx: CanvasRenderingContext2D, dx: number, dy: number) => void,
) {
  const nativeCtx = context._context as CanvasRenderingContext2D;
  if (extrusion.opacity >= 0.999) {
    nativeCtx.save();
    for (const step of extrusion.steps) {
      drawStep(nativeCtx, step.x, step.y);
    }
    nativeCtx.restore();
    return;
  }

  const minDx = Math.min(0, extrusion.offsetX);
  const maxDx = Math.max(0, extrusion.offsetX);
  const minDy = Math.min(0, extrusion.offsetY);
  const maxDy = Math.max(0, extrusion.offsetY);
  const outW = Math.max(1, width + (maxDx - minDx) + pad * 2);
  const outH = Math.max(1, height + (maxDy - minDy) + pad * 2);
  const scale = Math.min(2, 2200 / Math.max(outW, outH));
  const buffer = surface(Math.max(1, Math.round(outW * scale)), Math.max(1, Math.round(outH * scale)));
  const bCtx = buffer.getContext("2d")!;
  bCtx.scale(scale, scale);
  // Traslada el origen del lienzo auxiliar para que las coordenadas de la capa caigan dentro de [0, outW] × [0, outH].
  const originX = pad - minDx;
  const originY = pad - minDy;
  bCtx.translate(originX, originY);
  for (const step of extrusion.steps) {
    drawStep(bCtx, step.x, step.y);
  }

  nativeCtx.save();
  nativeCtx.globalAlpha *= extrusion.opacity;
  nativeCtx.drawImage(buffer, -originX, -originY, outW, outH);
  nativeCtx.restore();
}
