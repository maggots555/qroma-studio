import { acceptsBubbleTail, bubbleContentBounds } from "./bubbleGeometry";
import type { Bounds } from "./layerLayout";
import type { LayerData, TemplateDocument } from "./model";
import { boxOverlapSize } from "./textCoverageWarning";

/**
 * Detector puro de texto que roza o rebasa el borde interior seguro (`contentBox`) de un globo
 * (`speechBubble`, `thoughtBubble` o `shoutBubble`), emitiendo `BUBBLE_TEXT_EDGE` (`severity: "info"`).
 *
 * A diferencia de `TEXT_SHRUNK`, este aviso actúa cuando el texto fue colocado manualmente sobre el globo
 * (sin `anchor` + `place: "inside", fit: true`) y sus renglones se acercan a la cola, a los picos o al trazo.
 */

// Tolerancia mínima en píxeles para evitar falsos positivos por redondeos de 1–2 px.
const minEdgeOverflowPx = 2;
// Fracción mínima del área visible del texto dentro de la caja del globo para considerarlo su diálogo.
const minInsideBubbleAreaRatio = 0.5;

/** Vista mínima de una capa medida para comprobar si un texto se sale del `contentBox` de un globo. */
export type MeasuredBubbleTextLayer = {
  index: number;
  name: string;
  kind: LayerData["kind"];
  bounds: Bounds;
  contentBox?: Bounds;
  clipToIndex?: number;
  decorative?: boolean;
  text?: { bounds: Bounds | null; fontSize?: number };
};

/** Aviso informativo cuando el texto interior de un globo rebasa su zona útil `contentBox`. */
export type BubbleTextEdgeWarning = {
  layer: string;
  index: number;
  code: "BUBBLE_TEXT_EDGE";
  severity: "info";
  target: string;
  targetIndex: number;
  overflowPx: { left: number; top: number; right: number; bottom: number };
  contentBox: Bounds;
  suggestedBox: Bounds;
  recommendedFontSize?: number;
  hint: string;
};

/** Redondea una medida en píxeles a una décima para mantener reportes legibles. */
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Redondea las coordenadas y dimensiones de una caja de píxeles. */
function roundBox(box: Bounds): Bounds {
  return {
    x: round1(box.x),
    y: round1(box.y),
    width: round1(box.width),
    height: round1(box.height),
  };
}

/**
 * Estima el tamaño de fuente entero (mínimo `8 px`) que permitiría encajar `textBox` dentro de `safeBox`
 * cuando el texto rebasa uno o ambos ejes. Devuelve `undefined` si el texto ya cabe o los datos no son válidos.
 */
export function estimateFitFontSize(
  textBox: Bounds,
  currentFontSize: number | undefined,
  safeBox: Bounds,
): number | undefined {
  if (!currentFontSize || currentFontSize <= 0) return undefined;
  if (textBox.width <= 0 || textBox.height <= 0 || safeBox.width <= 0 || safeBox.height <= 0) return undefined;
  // Toma el eje más apretado para garantizar que el bloque completo quepa sin recortar ningún lado.
  const ratio = Math.min(safeBox.width / textBox.width, safeBox.height / textBox.height);
  if (ratio >= 1) return undefined;
  return Math.max(8, Math.floor(currentFontSize * ratio));
}

/**
 * Revisa todos los globos visibles del documento frente a las capas `text` dibujadas delante de ellos
 * y devuelve avisos `BUBBLE_TEXT_EDGE` cuando el texto visible sobresale más de `2 px` del `contentBox`.
 */
export function bubbleTextEdgeWarnings(
  doc: Pick<TemplateDocument, "layers">,
  measuredLayers: readonly MeasuredBubbleTextLayer[],
): BubbleTextEdgeWarning[] {
  const warnings: BubbleTextEdgeWarning[] = [];

  for (const measuredBubble of measuredLayers) {
    const bubbleDoc = doc.layers[measuredBubble.index];
    if (!bubbleDoc || !bubbleDoc.visible || bubbleDoc.opacity <= 0 || !acceptsBubbleTail(bubbleDoc)) continue;

    const safeBox = measuredBubble.contentBox ?? bubbleContentBounds(bubbleDoc);
    const outerBox = measuredBubble.bounds;

    for (const candidate of measuredLayers) {
      // Solo evalúa capas de texto dibujadas delante del globo que no sean decorativas ni estén recortadas a él.
      if (candidate.index <= measuredBubble.index) continue;
      if (candidate.kind !== "text" || candidate.decorative) continue;
      if (candidate.clipToIndex === measuredBubble.index) continue;

      const candidateDoc = doc.layers[candidate.index];
      if (!candidateDoc || !candidateDoc.visible || candidateDoc.opacity <= 0) continue;

      const box = candidate.text?.bounds;
      if (!box || box.width <= 0 || box.height <= 0) continue;

      // Confirma que el texto realmente pertenece al globo (centro dentro y >= 50 % del área superpuesta).
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      const centerInside = cx >= outerBox.x && cx <= outerBox.x + outerBox.width
        && cy >= outerBox.y && cy <= outerBox.y + outerBox.height;
      if (!centerInside) continue;

      const overlap = boxOverlapSize(box, outerBox);
      const overlapRatio = (overlap.width * overlap.height) / Math.max(1, box.width * box.height);
      if (overlapRatio < minInsideBubbleAreaRatio) continue;

      const left = Math.max(0, safeBox.x - box.x);
      const top = Math.max(0, safeBox.y - box.y);
      const right = Math.max(0, (box.x + box.width) - (safeBox.x + safeBox.width));
      const bottom = Math.max(0, (box.y + box.height) - (safeBox.y + safeBox.height));
      if (left <= minEdgeOverflowPx && top <= minEdgeOverflowPx && right <= minEdgeOverflowPx && bottom <= minEdgeOverflowPx) {
        continue;
      }

      const maxEdge = Math.round(Math.max(left, top, right, bottom));
      const fontSize = candidate.text?.fontSize ?? candidateDoc.fontSize;
      const recommendedFontSize = estimateFitFontSize(box, fontSize, safeBox);
      const roundedSafe = roundBox(safeBox);

      warnings.push({
        layer: candidate.name,
        index: candidate.index,
        code: "BUBBLE_TEXT_EDGE",
        severity: "info",
        target: measuredBubble.name,
        targetIndex: measuredBubble.index,
        overflowPx: {
          left: round1(left),
          top: round1(top),
          right: round1(right),
          bottom: round1(bottom),
        },
        contentBox: roundedSafe,
        suggestedBox: roundedSafe,
        ...(recommendedFontSize !== undefined && { recommendedFontSize }),
        hint: `«${candidate.name}» sobresale hasta ${maxEdge} px del área interior segura de «${measuredBubble.name}». Usa anchor con place: "inside", fit: true${recommendedFontSize !== undefined ? ` o reduce fontSize a ~${recommendedFontSize} px` : ""}.`,
      });
    }
  }

  return warnings;
}
