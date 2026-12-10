import type { LayerData } from "./model";

// El inspector y el lienzo usan este color inicial cuando se activa un contorno por primera vez.
export const defaultTextOutlineColor = "#0f172a";
// Si la capa no guardó color, la sombra sigue negra para no cambiar los anuncios que ya existían.
export const defaultTextShadowColor = "#000000";

/** Convierte los efectos guardados en propiedades de Konva según el tamaño de letra en píxeles del anuncio. */
export function textEffects(design: LayerData["design"], fontSize: number) {
  const width = design?.textOutlineWidth ?? 0;
  const opacity = design?.textShadowOpacity ?? 0;

  // Pinta el relleno sobre el contorno para que el borde no tape los trazos finos de las letras.
  const outline = width > 0 ? {
    stroke: design?.textOutlineColor ?? defaultTextOutlineColor,
    strokeWidth: width,
    lineJoin: "round" as const,
    fillAfterStrokeEnabled: true,
    hitStrokeWidth: 0,
  } : {};

  // La sombra usa el tamaño de letra que realmente se dibuja. Los topes mantienen suave el efecto en títulos grandes.
  const shadow = opacity > 0 ? {
    shadowColor: design?.textShadowColor ?? defaultTextShadowColor,
    shadowOpacity: opacity,
    shadowBlur: Math.min(16, Math.max(2, fontSize * 0.1)),
    shadowOffsetY: Math.min(8, Math.max(1, fontSize * 0.05)),
  } : {};

  return { ...outline, ...shadow };
}
