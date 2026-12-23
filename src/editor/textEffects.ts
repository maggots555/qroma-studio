import type { z } from "zod";
import { hasBrandArtwork } from "./designs";
import type { LayerData } from "./model";
import { textHollowStrokeWidth } from "./textHollow";

// El inspector y el lienzo usan este color inicial cuando se activa un contorno por primera vez.
export const defaultTextOutlineColor = "#0f172a";
// Si la capa no guardó color, la sombra sigue negra para no cambiar los anuncios que ya existían.
export const defaultTextShadowColor = "#000000";

/** Límites permitidos por el documento v1 para el desplazamiento horizontal y vertical de la sombra del texto (en px). */
export const textShadowOffsetLimits = { min: -80, max: 80 } as const;

/**
 * Calcula el desplazamiento por defecto (`x`, `y`) en píxeles de la sombra del texto según su estilo y tamaño,
 * cuando la capa no fijó `textShadowOffsetX` o `textShadowOffsetY` explícitamente.
 */
export function defaultTextShadowOffset(
  design: LayerData["design"],
  fontSize: number,
): { x: number; y: number } {
  if (design?.textExtrude) {
    // La extrusión 3D parte de una diagonal más generosa para mostrar profundidad al instante.
    const depth = Math.min(18, Math.max(4, Math.round(fontSize * 0.11)));
    return { x: depth, y: depth };
  }
  if (design?.shadowStyle === "hard") {
    const hardOffset = Math.min(10, Math.max(2, fontSize * 0.06));
    return { x: hardOffset, y: hardOffset };
  }
  return { x: 0, y: Math.min(8, Math.max(1, fontSize * 0.05)) };
}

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

  // La sombra usa el desplazamiento explícito en píxeles si se fijó, o conserva la proporción clásica por defecto.
  const hard = design?.shadowStyle === "hard";
  const defaults = defaultTextShadowOffset(design, fontSize);
  const shadowOffsetX = design?.textShadowOffsetX ?? defaults.x;
  const shadowOffsetY = design?.textShadowOffsetY ?? defaults.y;
  const shadow = opacity > 0 ? {
    shadowColor: design?.textShadowColor ?? defaultTextShadowColor,
    shadowOpacity: opacity,
    shadowBlur: hard ? 0 : Math.min(16, Math.max(2, fontSize * 0.1)),
    shadowOffsetX,
    shadowOffsetY,
  } : {};

  return { ...outline, ...shadow };
}

/** Indica si una capa dibuja texto y puede guardar desplazamientos configurables de sombra de texto. */
export function acceptsTextShadowOffsets(item: LayerData): boolean {
  return (!item.assetId && (item.kind === "text" || item.kind === "badge")) || hasBrandArtwork(item);
}

/**
 * Escala los desplazamientos en píxeles de la sombra del texto (`textShadowOffsetX`, `textShadowOffsetY`)
 * al cambiar el tamaño del lienzo con un factor uniforme `scale`.
 */
export function scaledTextShadowDesign(
  design: LayerData["design"],
  scale: number,
): Partial<NonNullable<LayerData["design"]>> {
  if (!design) return {};
  const clamp = (value: number) => Math.min(
    textShadowOffsetLimits.max,
    Math.max(textShadowOffsetLimits.min, Math.round(value * 10) / 10),
  );
  const scaled: Partial<NonNullable<LayerData["design"]>> = {};
  if (design.textShadowOffsetX !== undefined && design.textShadowOffsetX !== 0) {
    scaled.textShadowOffsetX = clamp(design.textShadowOffsetX * scale);
  }
  if (design.textShadowOffsetY !== undefined && design.textShadowOffsetY !== 0) {
    scaled.textShadowOffsetY = clamp(design.textShadowOffsetY * scale);
  }
  return scaled;
}

/**
 * Valida dentro de `documentSchema` que `textShadowOffsetX`, `textShadowOffsetY` y `textExtrude`
 * solo se guarden en capas que dibujan texto (texto libre, distintivo sin imagen o logo tipográfico).
 */
export function validateTextShadowOffsets(
  item: LayerData,
  index: number,
  ctx: z.RefinementCtx,
) {
  const field = item.design?.textShadowOffsetX !== undefined ? "textShadowOffsetX"
    : item.design?.textShadowOffsetY !== undefined ? "textShadowOffsetY"
    : item.design?.textExtrude !== undefined ? "textExtrude" : null;
  if (field && !acceptsTextShadowOffsets(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", field],
      message: field === "textExtrude"
        ? "Usa la extrusión 3D solo en una capa de texto, distintivo o logo tipográfico"
        : "Usa el desplazamiento de sombra de texto solo en una capa de texto, distintivo o logo tipográfico",
    });
  }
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
