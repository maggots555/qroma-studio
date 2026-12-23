import type { Bounds } from "./layerLayout";
import type { LayerData, TemplateDocument } from "./model";
import { boxOverlapSize, type TextCoveredWarning } from "./textCoverageWarning";

/**
 * Detector puro de solapes y roces sutiles que escapan a `TEXT_COVERED`:
 *
 * 1. `CUTOUT_TEXT_PROXIMITY`: cuando la silueta opaca real (`opaqueBounds`) de un recorte transparente
 *    (como un garabato o sticker) roza o queda a `<= 4 px` de un bloque de texto que no fue colocado
 *    intencionalmente encima de él (notas adhesivas, cintas o papeles).
 * 2. `DECORATION_OVERLAP`: cuando una flecha o adorno direccional compacto queda parcialmente montado
 *    sobre el borde de una tarjeta o distintivo vecino.
 *
 * Ambos se emiten como avisos informativos (`severity: "info"`) para guiar el pulido visual sin
 * bloquear ni generar ruido en diseños válidos.
 */

// Distancia máxima en píxeles entre recorte y texto para considerar que están demasiado pegados.
const cutoutTextMaxGapPx = 4;
// Separación recomendada en píxeles para el desplazamiento sugerido al despejar un roce recorte-texto.
const cutoutTextClearancePx = 10;
// Solape transversal mínimo (en px) para confirmar que el texto y el recorte están frente a frente.
const minAlignedOverlapPx = 12;
// Fracción mínima del área de un texto contenida en un recorte para tratarlo como etiqueta intencional (ej. nota adhesiva).
const intentionalInnerTextAreaRatio = 0.6;
// Descarta recortes o tarjetas gigantes (> 50 % del lienzo) que actúan como fondos o marcos generales.
const maxElementCanvasAreaRatio = 0.5;
// Cruce mínimo en px en ambos ejes para reportar una flecha montada sobre el borde de una tarjeta.
const decorationMinOverlapPx = 2;
// Si la flecha vive >= 90 % dentro de una tarjeta, se interpreta como ícono interior intencional.
const intentionalInnerDecorationRatio = 0.9;
// Estilos vectoriales direccionales susceptibles de montarse accidentalmente en los bordes de tarjetas vecinas.
const directionalDecorationStyles = new Set(["arrow", "curvedArrow", "arrowThin", "handArrow", "chevrons"]);

/** Vista mínima de una capa medida usada para evaluar proximidad y adornos montados. */
export type MeasuredProximityLayer = {
  index: number;
  name: string;
  kind: LayerData["kind"];
  bounds: Bounds;
  opaqueBounds?: Bounds;
  clipToIndex?: number;
  decorative?: boolean;
  text?: { bounds: Bounds | null };
};

/** Aviso informativo cuando un recorte transparente roza o queda muy pegado a un texto vecino. */
export type CutoutTextProximityWarning = {
  layer: string;
  index: number;
  code: "CUTOUT_TEXT_PROXIMITY";
  severity: "info";
  target: string;
  targetIndex: number;
  gapPx: number;
  axis: "vertical" | "horizontal";
  suggestedShift: { dx: number; dy: number };
};

/** Aviso informativo cuando una flecha o adorno direccional cruza parcialmente el borde de una tarjeta. */
export type DecorationOverlapWarning = {
  layer: string;
  index: number;
  code: "DECORATION_OVERLAP";
  severity: "info";
  target: string;
  targetIndex: number;
  side: "left" | "right" | "top" | "bottom";
  overlapPx: { width: number; height: number };
  suggestedShift: { dx: number; dy: number };
};

export type SubtleProximityWarning = CutoutTextProximityWarning | DecorationOverlapWarning;

/** Indica si el texto está colocado de forma intencional sobre una nota, cinta o recorte transparente. */
function isTextInsideCutout(textBox: Bounds, cutoutBox: Bounds): boolean {
  const overlap = boxOverlapSize(textBox, cutoutBox);
  if (overlap.width <= 0 || overlap.height <= 0) return false;
  const textArea = Math.max(1, textBox.width * textBox.height);
  const overlapArea = overlap.width * overlap.height;
  const cx = textBox.x + textBox.width / 2;
  const cy = textBox.y + textBox.height / 2;
  const centerInside =
    cx >= cutoutBox.x && cx <= cutoutBox.x + cutoutBox.width
    && cy >= cutoutBox.y && cy <= cutoutBox.y + cutoutBox.height;
  return centerInside && overlapArea / textArea >= intentionalInnerTextAreaRatio;
}

/** Comprueba si una capa es una tarjeta o distintivo relleno apto para auditar flechas montadas en su borde. */
function isCardContainer(item: LayerData | undefined): boolean {
  if (!item || !item.visible || item.opacity <= 0.2 || item.assetId) return false;
  if (item.kind === "badge") return true;
  return item.kind === "graphic" && item.style === "plain";
}

/** Redondea un valor en píxeles a una décima para mantener mensajes claros en el JSON. */
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Audita los roces sutiles entre recortes transparentes y textos (`CUTOUT_TEXT_PROXIMITY`), así como
 * flechas/adornos direccionales parcialmente montados en bordes de tarjetas (`DECORATION_OVERLAP`).
 * Omite pares ya cubiertos por `TEXT_COVERED` y elementos vinculados por `clipTo`.
 */
export function subtleProximityWarnings(
  doc: Pick<TemplateDocument, "width" | "height" | "layers">,
  measuredLayers: readonly MeasuredProximityLayer[],
  coveredWarnings: readonly Pick<TextCoveredWarning, "index" | "coverIndex">[] = [],
): SubtleProximityWarning[] {
  const canvasArea = Math.max(1, doc.width * doc.height);
  const coveredPairs = new Set(coveredWarnings.map((w) => `${w.index}:${w.coverIndex}`));
  const warnings: SubtleProximityWarning[] = [];

  // 1. Roces sutiles entre la silueta opaca de recortes transparentes y capas de texto no decorativas.
  for (const textLayer of measuredLayers) {
    if (textLayer.kind !== "text" || textLayer.decorative) continue;
    const textBox = textLayer.text?.bounds;
    if (!textBox || textBox.width <= 0 || textBox.height <= 0) continue;

    for (const cutout of measuredLayers) {
      if (cutout.index === textLayer.index) continue;
      if (cutout.kind !== "photo" || !cutout.opaqueBounds) continue;
      if (cutout.clipToIndex === textLayer.index || textLayer.clipToIndex === cutout.index) continue;
      if (coveredPairs.has(`${textLayer.index}:${cutout.index}`)) continue;

      const cutoutBox = cutout.opaqueBounds;
      if (cutoutBox.width * cutoutBox.height > canvasArea * maxElementCanvasAreaRatio) continue;
      if (isTextInsideCutout(textBox, cutoutBox)) continue;

      const overlap = boxOverlapSize(textBox, cutoutBox);
      // Solo evalúa un par si está realmente enfrentado en al menos un eje.
      const vAligned = overlap.width >= Math.min(minAlignedOverlapPx, textBox.width * 0.5, cutoutBox.width * 0.5);
      const hAligned = overlap.height >= Math.min(minAlignedOverlapPx, textBox.height * 0.5, cutoutBox.height * 0.5);
      if (!vAligned && !hAligned) continue;

      const vGap = -overlap.height;
      const hGap = -overlap.width;

      // Elige el eje principal de cercanía: prioriza aquel donde el borde está más cerca/menos solapado.
      let axis: "vertical" | "horizontal";
      let gapPx: number;
      if (vAligned && hAligned) {
        if (Math.abs(vGap) <= Math.abs(hGap)) {
          axis = "vertical";
          gapPx = vGap;
        } else {
          axis = "horizontal";
          gapPx = hGap;
        }
      } else if (vAligned) {
        axis = "vertical";
        gapPx = vGap;
      } else {
        axis = "horizontal";
        gapPx = hGap;
      }

      if (gapPx > cutoutTextMaxGapPx) continue;
      // Si el solape es enorme en ambos ejes, probablemente es una composición intencional o ya avisada por TEXT_COVERED.
      if (overlap.width >= 24 && overlap.height >= 24) continue;

      const textCenterX = textBox.x + textBox.width / 2;
      const textCenterY = textBox.y + textBox.height / 2;
      const cutoutCenterX = cutoutBox.x + cutoutBox.width / 2;
      const cutoutCenterY = cutoutBox.y + cutoutBox.height / 2;
      const moveAmount = Math.ceil(cutoutTextClearancePx - gapPx);
      // Mueve `layer` (el texto) alejándolo de `target` (el recorte).
      const suggestedShift = axis === "vertical"
        ? { dx: 0, dy: cutoutCenterY <= textCenterY ? moveAmount : -moveAmount }
        : { dx: cutoutCenterX <= textCenterX ? moveAmount : -moveAmount, dy: 0 };

      warnings.push({
        layer: textLayer.name,
        index: textLayer.index,
        code: "CUTOUT_TEXT_PROXIMITY",
        severity: "info",
        target: cutout.name,
        targetIndex: cutout.index,
        gapPx: round1(gapPx),
        axis,
        suggestedShift,
      });
    }
  }

  // 2. Flechas y adornos direccionales parcialmente montados sobre el borde de tarjetas o distintivos.
  for (const decoLayer of measuredLayers) {
    const deco = doc.layers[decoLayer.index];
    if (!deco || !deco.visible || deco.opacity <= 0 || deco.kind !== "graphic" || deco.assetId) continue;
    if (!directionalDecorationStyles.has(deco.style)) continue;

    const decoBox = decoLayer.bounds;
    const decoArea = Math.max(1, decoBox.width * decoBox.height);

    for (const cardLayer of measuredLayers) {
      if (cardLayer.index === decoLayer.index) continue;
      if (decoLayer.clipToIndex === cardLayer.index || cardLayer.clipToIndex === decoLayer.index) continue;
      const card = doc.layers[cardLayer.index];
      if (!isCardContainer(card)) continue;

      const cardBox = cardLayer.bounds;
      if (cardBox.width * cardBox.height > canvasArea * maxElementCanvasAreaRatio) continue;

      const overlap = boxOverlapSize(decoBox, cardBox);
      if (overlap.width < decorationMinOverlapPx || overlap.height < decorationMinOverlapPx) continue;
      const areaRatio = (overlap.width * overlap.height) / decoArea;
      // Si casi toda la flecha está dentro de la tarjeta, se considera ícono interior intencional.
      if (areaRatio >= intentionalInnerDecorationRatio) continue;

      // Determina qué borde del contenedor cruza la flecha según la distancia de los extremos del traslape.
      const penLeft = decoBox.x + decoBox.width - cardBox.x;
      const penRight = cardBox.x + cardBox.width - decoBox.x;
      const penTop = decoBox.y + decoBox.height - cardBox.y;
      const penBottom = cardBox.y + cardBox.height - decoBox.y;
      const candidates: Array<{ side: "left" | "right" | "top" | "bottom"; depth: number; dx: number; dy: number }> = [
        { side: "left", depth: penLeft, dx: -Math.ceil(penLeft + 4), dy: 0 },
        { side: "right", depth: penRight, dx: Math.ceil(penRight + 4), dy: 0 },
        { side: "top", depth: penTop, dx: 0, dy: -Math.ceil(penTop + 4) },
        { side: "bottom", depth: penBottom, dx: 0, dy: Math.ceil(penBottom + 4) },
      ];
      candidates.sort((a, b) => a.depth - b.depth);
      const nearest = candidates[0];

      warnings.push({
        layer: decoLayer.name,
        index: decoLayer.index,
        code: "DECORATION_OVERLAP",
        severity: "info",
        target: cardLayer.name,
        targetIndex: cardLayer.index,
        side: nearest.side,
        overlapPx: { width: Math.round(overlap.width), height: Math.round(overlap.height) },
        suggestedShift: { dx: nearest.dx, dy: nearest.dy },
      });
    }
  }

  return warnings;
}
