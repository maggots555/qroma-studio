import type Konva from "konva";
import { connectorCoversWord } from "./connectorCoverage";
import type { Bounds } from "./layerLayout";
import type { LayerData, TemplateDocument } from "./model";
import { rotatedCoverOverlapsWord } from "./orientedBox";
import { shapeFrameOverlapSize } from "./photoShapeGeometry";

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
    words: readonly { index: number; text?: string; x: number; y: number; width: number; height: number }[];
  };
};

/** Aviso accionable cuando una capa dibujada encima cubre una palabra visible del texto. */
export type TextCoveredWarning = {
  layer: string;
  index: number;
  code: "TEXT_COVERED";
  word: number;
  /** Texto exacto de la palabra cubierta (cuando el medidor dispone de él, p. ej. en frases largas o `textRing`). */
  text?: string;
  /** Solapamiento efectivo en píxeles (en palabras curvas refleja el glifo real de mayor cruce). */
  overlapPx: { width: number; height: number };
  cover: string;
  coverIndex: number;
};

/** Redondea una medida de solapamiento en píxeles a centésimas para mantener limpio el informe JSON. */
function roundOverlapPx(value: number): number {
  return Number(Math.max(0, value).toFixed(2));
}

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
 * En recortes transparentes compara contra `opaqueBounds`, en marcos fotográficos curvos o biselados
 * (`photoOval`, `photoRound`, `photoArch`, `photoRounded`, `photoChamfer`) usa su máscara real cuando se
 * proporciona `doc`, y en palabras curvas (`curvedWordGlyphs`) exige cruce real con al menos un glifo.
 */
export function coveredTextWarnings(
  layers: readonly MeasuredTextCoverageLayer[],
  connectors: ReadonlyMap<number, Konva.Node>,
  curvedWordGlyphs?: ReadonlyMap<string, readonly Bounds[]>,
  doc?: Pick<TemplateDocument, "layers">,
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
        const rawCover: LayerData | undefined = doc?.layers[cover.index];
        const rawText: LayerData | undefined = doc?.layers[textLayer.index];
        const useFrameMask = Boolean(rawCover && !cover.opaqueBounds);
        const overlap = useFrameMask
          ? shapeFrameOverlapSize(rawCover!, coverBox, box)
          : boxOverlapSize(box, coverBox);
        if (overlap.width < coverMinimumPx || overlap.height < coverMinimumPx) continue;
        // En capas giradas con el mismo ángulo o capa girada sobre texto recto, SAT evita falsos positivos por AABB.
        if (rawText && rawCover && !cover.opaqueBounds && !glyphBoxes?.length) {
          const satHit = rotatedCoverOverlapsWord(rawText, box, rawCover, coverMinimumPx);
          if (satHit === false) continue;
        }
        // En palabras curvas o en anillo 360°, la AABB de la palabra abarca aire interior: exige tocar al menos un glifo real.
        let reportedOverlap = overlap;
        if (glyphBoxes?.length) {
          let bestArea = -1;
          let bestOverlap: { width: number; height: number } | null = null;
          for (const gbox of glyphBoxes) {
            const gOverlap = useFrameMask
              ? shapeFrameOverlapSize(rawCover!, coverBox, gbox)
              : boxOverlapSize(gbox, coverBox);
            const minW = Math.min(coverMinimumPx, gbox.width * 0.5);
            const minH = Math.min(coverMinimumPx, gbox.height * 0.5);
            if (gOverlap.width < minW || gOverlap.height < minH) continue;
            // Conserva el glifo con mayor área solapada para que `overlapPx` describa el cruce real y no el hueco interior.
            const area = gOverlap.width * gOverlap.height;
            if (area > bestArea) {
              bestArea = area;
              bestOverlap = gOverlap;
            }
          }
          if (!bestOverlap) continue;
          reportedOverlap = bestOverlap;
        }
        const connector = connectors.get(cover.index);
        if (connector && !connectorCoversWord(connector, box, coverMinimumPx)) continue;
        warnings.push({
          layer: textLayer.name,
          index: textLayer.index,
          code: "TEXT_COVERED",
          word: word.index,
          ...(word.text !== undefined && { text: word.text }),
          overlapPx: {
            width: roundOverlapPx(reportedOverlap.width),
            height: roundOverlapPx(reportedOverlap.height),
          },
          cover: cover.name,
          coverIndex: cover.index,
        });
      }
    }
  }
  return warnings;
}
