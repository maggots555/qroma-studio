import { estimateFitFontSize } from "./bubbleTextEdgeWarning";
import { cutoutContentSpecOf } from "./cutoutContentBox";
import type { Bounds } from "./layerLayout";
import type { LayerData, TemplateDocument } from "./model";
import { boxOverlapSize } from "./textCoverageWarning";

/**
 * Detector puro de desbordamiento sobre recortes de collage con superficie escribible
 * (`CUTOUT_CONTENT_OVERFLOW`, `severity: "info"`).
 *
 * Reutiliza las cajas seguras medidas píxel a píxel en `cutoutContentBox.ts` (`studio-nota-adhesiva`,
 * `studio-hoja-papel-cuadriculado`, `studio-papel-rasgado`, `studio-garabato-alto-letrero`,
 * `studio-garabato-monito-plan` y `studio-sello-lacre`) para avisar cuando un texto, distintivo o
 * gráfico compacto colocado *encima* del recorte invade su borde irregular o rasgado.
 */

// Mínimo desbordamiento en píxeles para reportar un roce real (evita ruido por redondeos de 1–2 px).
const minOverflowPx = 3;
// Fracción mínima del área de la capa contenida dentro del recorte para considerarla puesta intencionalmente encima.
const minInsideCutoutAreaRatio = 0.5;
// Excluye marcos cuya contentBox es una ventana transparente para fotos en lugar de una superficie de papel/sello.
const excludedCutoutIds = new Set(["studio-marco-instantaneo"]);

/** Vista mínima de una capa ya medida para auditar desbordamientos sobre recortes de collage. */
export type MeasuredCutoutLayer = {
  index: number;
  name: string;
  kind: LayerData["kind"];
  bounds: Bounds;
  contentBox?: Bounds;
  opaqueBounds?: Bounds;
  clipToIndex?: number;
  decorative?: boolean;
  text?: { bounds: Bounds | null; fontSize?: number };
};

/** Aviso informativo cuando una capa colocada encima de un recorte de collage rebasa su `contentBox`. */
export type CutoutContentOverflowWarning = {
  layer: string;
  index: number;
  code: "CUTOUT_CONTENT_OVERFLOW";
  severity: "info";
  target: string;
  targetIndex: number;
  overflowPx: { left: number; top: number; right: number; bottom: number };
  contentBox: Bounds;
  recommendedFontSize?: number;
  hint: string;
};

/** Redondea una medida en píxeles a una décima para mantener reportes limpios. */
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Redondea las cuatro coordenadas de una caja para incluirlas en el aviso. */
function roundBox(box: Bounds): Bounds {
  return {
    x: round1(box.x),
    y: round1(box.y),
    width: round1(box.width),
    height: round1(box.height),
  };
}

/**
 * Detecta capas de texto, distintivo o gráfico compacto dibujadas delante de un recorte de collage
 * con `contentBox` definido cuyo bloque visible se sale más de `3 px` de la superficie útil.
 */
export function cutoutContentOverflowWarnings(
  doc: Pick<TemplateDocument, "layers">,
  measuredLayers: readonly MeasuredCutoutLayer[],
): CutoutContentOverflowWarning[] {
  const warnings: CutoutContentOverflowWarning[] = [];

  for (const cutout of measuredLayers) {
    const cutoutDoc = doc.layers[cutout.index];
    if (!cutoutDoc || !cutoutDoc.visible || cutoutDoc.opacity <= 0 || cutoutDoc.kind !== "photo") continue;
    if (!cutoutDoc.assetId || excludedCutoutIds.has(cutoutDoc.assetId)) continue;
    if (!cutoutContentSpecOf(cutoutDoc.assetId) || !cutout.contentBox) continue;

    const safeBox = cutout.contentBox;
    const outerBox = cutout.opaqueBounds ?? cutout.bounds;

    for (const candidate of measuredLayers) {
      // Solo revisa capas dibujadas *delante* del recorte (no fondos ni la misma capa).
      if (candidate.index <= cutout.index) continue;
      if (candidate.decorative) continue;
      if (candidate.clipToIndex === cutout.index) continue;
      if (candidate.kind !== "text" && candidate.kind !== "badge" && candidate.kind !== "graphic") continue;

      const candidateDoc = doc.layers[candidate.index];
      if (!candidateDoc || !candidateDoc.visible || candidateDoc.opacity <= 0) continue;

      const box = candidate.kind === "text" ? candidate.text?.bounds : candidate.bounds;
      if (!box || box.width <= 0 || box.height <= 0) continue;

      // Confirma que la capa fue colocada intencionalmente encima del recorte (centro dentro y >= 50 % del área).
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      const centerInside = cx >= outerBox.x && cx <= outerBox.x + outerBox.width
        && cy >= outerBox.y && cy <= outerBox.y + outerBox.height;
      if (!centerInside) continue;

      const overlap = boxOverlapSize(box, outerBox);
      const overlapRatio = (overlap.width * overlap.height) / Math.max(1, box.width * box.height);
      if (overlapRatio < minInsideCutoutAreaRatio) continue;

      const left = Math.max(0, safeBox.x - box.x);
      const top = Math.max(0, safeBox.y - box.y);
      const right = Math.max(0, (box.x + box.width) - (safeBox.x + safeBox.width));
      const bottom = Math.max(0, (box.y + box.height) - (safeBox.y + safeBox.height));
      if (left <= minOverflowPx && top <= minOverflowPx && right <= minOverflowPx && bottom <= minOverflowPx) {
        continue;
      }

      const maxEdge = Math.round(Math.max(left, top, right, bottom));
      // Cuando la capa es texto, estima el tamaño de letra entero que cabe dentro del recorte sin rebasar sus bordes.
      const recommendedFontSize = candidate.kind === "text"
        ? estimateFitFontSize(box, candidate.text?.fontSize ?? candidateDoc.fontSize, safeBox)
        : undefined;
      warnings.push({
        layer: candidate.name,
        index: candidate.index,
        code: "CUTOUT_CONTENT_OVERFLOW",
        severity: "info",
        target: cutout.name,
        targetIndex: cutout.index,
        overflowPx: {
          left: round1(left),
          top: round1(top),
          right: round1(right),
          bottom: round1(bottom),
        },
        contentBox: roundBox(safeBox),
        ...(recommendedFontSize !== undefined && { recommendedFontSize }),
        hint: `«${candidate.name}» sobresale hasta ${maxEdge} px del área segura de «${cutout.name}». Redúcelo o usa anchor con place: "inside"${recommendedFontSize !== undefined ? ` (fontSize sugerido: ~${recommendedFontSize} px)` : ""}.`,
      });
    }
  }

  return warnings;
}
