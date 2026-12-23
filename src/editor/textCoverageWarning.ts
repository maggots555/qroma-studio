import type Konva from "konva";
import { connectorCoversWord } from "./connectorCoverage";
import type { Bounds } from "./layerLayout";

// Un filete o un subrayado que apenas roza la caja no es una tapa. Ocho píxeles en cada eje sí lo son.
const coverMinimumPx = 8;

/** Vista mínima de una capa medida necesaria para detectar palabras tapadas por capas superiores. */
export type MeasuredTextCoverageLayer = {
  index: number;
  name: string;
  bounds: Bounds;
  opaqueBounds?: Bounds;
  /** Índice de la capa marco cuando `clipTo` recorta esta capa dentro de otra (ej. relleno de una máscara de texto). */
  clipToIndex?: number;
  /** Si es true, la capa es texto decorativo de fondo y quedar detrás de otros objetos es intencional. */
  decorative?: boolean;
  text?: {
    words: readonly { index: number; x: number; y: number; width: number; height: number }[];
  };
};

/** Aviso accionable cuando una capa dibujada encima cubre una palabra visible del texto. */
export type TextCoveredWarning = {
  layer: string;
  index: number;
  code: "TEXT_COVERED";
  word: number;
  cover: string;
  coverIndex: number;
};

/** Calcula el cruce de dos cajas en píxeles. Un valor negativo significa que no se tocan. */
export function boxOverlapSize(a: Bounds, b: Bounds) {
  return {
    width: Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x),
    height: Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y),
  };
}

/**
 * Avisa cuando una capa dibujada encima tapa una palabra.
 * Una placa o una retícula que quedó detrás no avisa: el texto se pinta después y se lee.
 * En recortes transparentes compara contra `opaqueBounds` para evitar falsos positivos por aire vacío,
 * y en palabras curvas (`curvedWordGlyphs`) exige cruce real con al menos un glifo dibujado.
 */
export function coveredTextWarnings(
  layers: readonly MeasuredTextCoverageLayer[],
  connectors: ReadonlyMap<number, Konva.Node>,
  curvedWordGlyphs?: ReadonlyMap<string, readonly Bounds[]>,
): TextCoveredWarning[] {
  const warnings: TextCoveredWarning[] = [];
  for (const textLayer of layers) {
    // Una tipografía decorativa de fondo (marca de agua o texto monumental detrás de un producto) no avisa cobertura.
    if (textLayer.decorative) continue;
    const words = textLayer.text?.words;
    if (!words?.length) continue;
    for (const word of words) {
      const box = { x: word.x, y: word.y, width: word.width, height: word.height };
      const glyphBoxes = curvedWordGlyphs?.get(`${textLayer.index}:${word.index}`);
      for (const cover of layers) {
        if (cover.index <= textLayer.index) continue;
        // Una capa recortada dentro de este texto (`clipTo`) actúa como su relleno visual y no lo cubre por error.
        if (cover.clipToIndex === textLayer.index) continue;
        const coverBox = cover.opaqueBounds ?? cover.bounds;
        const overlap = boxOverlapSize(box, coverBox);
        if (overlap.width < coverMinimumPx || overlap.height < coverMinimumPx) continue;
        // En palabras curvas o en anillo 360°, la AABB de la palabra abarca aire interior: exige tocar al menos un glifo real.
        if (glyphBoxes?.length) {
          const hitsGlyph = glyphBoxes.some((gbox) => {
            const gOverlap = boxOverlapSize(gbox, coverBox);
            const minW = Math.min(coverMinimumPx, gbox.width * 0.5);
            const minH = Math.min(coverMinimumPx, gbox.height * 0.5);
            return gOverlap.width >= minW && gOverlap.height >= minH;
          });
          if (!hitsGlyph) continue;
        }
        const connector = connectors.get(cover.index);
        if (connector && !connectorCoversWord(connector, box, coverMinimumPx)) continue;
        warnings.push({
          layer: textLayer.name,
          index: textLayer.index,
          code: "TEXT_COVERED",
          word: word.index,
          cover: cover.name,
          coverIndex: cover.index,
        });
      }
    }
  }
  return warnings;
}
