import type { LayerData } from "./model";
import { textHollowStrokeWidth } from "./textHollow";

// El inspector y el lienzo usan este color inicial cuando se activa un contorno por primera vez.
export const defaultTextOutlineColor = "#0f172a";
// Si la capa no guardó color, la sombra sigue negra para no cambiar los anuncios que ya existían.
export const defaultTextShadowColor = "#000000";

/**
 * Convierte los efectos guardados en propiedades de Konva según el tamaño de letra en píxeles del anuncio.
 * Cuando `design.textHollow` está activo, garantiza un trazo visible (usando `textOutlineColor` o `fallbackInk`)
 * para que las letras huecas nunca queden invisibles aunque el usuario no haya ajustado el grosor todavía.
 */
export function textEffects(design: LayerData["design"], fontSize: number, fallbackInk?: string) {
  const hollow = Boolean(design?.textHollow);
  const width = hollow ? textHollowStrokeWidth(design, fontSize) : (design?.textOutlineWidth ?? 0);
  const opacity = design?.textShadowOpacity ?? 0;

  // En texto relleno pinta el relleno sobre el contorno para no comerse trazos finos; en modo hueco solo queda el trazo.
  const outline = width > 0 ? {
    stroke: design?.textOutlineColor ?? (hollow && fallbackInk ? fallbackInk : defaultTextOutlineColor),
    strokeWidth: width,
    lineJoin: "round" as const,
    fillAfterStrokeEnabled: !hollow,
    hitStrokeWidth: 0,
  } : {};

  // La sombra usa el tamaño de letra que realmente se dibuja. En modo "hard" quita el blur y desplaza en diagonal.
  const hard = design?.shadowStyle === "hard";
  const hardOffset = Math.min(10, Math.max(2, fontSize * 0.06));
  const shadow = opacity > 0 ? (
    hard ? {
      shadowColor: design?.textShadowColor ?? defaultTextShadowColor,
      shadowOpacity: opacity,
      shadowBlur: 0,
      shadowOffsetX: hardOffset,
      shadowOffsetY: hardOffset,
    } : {
      shadowColor: design?.textShadowColor ?? defaultTextShadowColor,
      shadowOpacity: opacity,
      shadowBlur: Math.min(16, Math.max(2, fontSize * 0.1)),
      shadowOffsetY: Math.min(8, Math.max(1, fontSize * 0.05)),
    }
  ) : {};

  return { ...outline, ...shadow };
}

/**
 * Calcula el valor CSS `shadowColor` para dibujar una palabra dentro del contexto Canvas 2D.
 * Konva combina `shadowColor` y `shadowOpacity` en `rgba(...)` antes de llamar a `sceneFunc`;
 * al cambiar el color por palabra se conserva exactamente la misma opacidad de la capa,
 * o se devuelve `"transparent"` cuando `wordShadow` es `"none"` o la sombra está apagada.
 */
export function wordShadowCanvasColor(
  wordShadow: string | undefined,
  fallbackColor: string,
  opacity: number,
): string {
  if (!(opacity > 0) || wordShadow === "none") return "transparent";
  const chosen = wordShadow ?? fallbackColor;
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(chosen);
  if (!match) return chosen;
  const r = Number.parseInt(match[1], 16);
  const g = Number.parseInt(match[2], 16);
  const b = Number.parseInt(match[3], 16);
  const clamped = Math.min(1, Math.max(0, opacity));
  return `rgba(${r}, ${g}, ${b}, ${clamped})`;
}
