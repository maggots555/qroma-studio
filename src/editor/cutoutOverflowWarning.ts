import { estimateFitFontSize } from "./bubbleTextEdgeWarning";
import { cutoutContentSpecOf } from "./cutoutContentBox";
import type { Bounds } from "./layerLayout";
import type { LayerData, TemplateDocument } from "./model";
import { hasShapeContentBox, layerContentZones } from "./shapeContentBox";
import { boxOverlapSize } from "./textCoverageWarning";

/**
 * Detector puro de desbordamiento sobre superficies escribibles con `contentBox`
 * (`CUTOUT_CONTENT_OVERFLOW`, `severity: "info"`).
 *
 * Reutiliza las cajas seguras medidas en `cutoutContentBox.ts` (recortes de collage como
 * `studio-nota-adhesiva`, `studio-hoja-papel-cuadriculado`, `studio-papel-rasgado`, etc.) y en
 * `shapeContentBox.ts` (formas vectoriales contenedor como `waxSeal`, `washiTape`, `ticket`,
 * `ribbon`, `circle`, `handCircle`, `arch`, `blobSoft`, etc.) para avisar cuando un texto,
 * distintivo o gráfico compacto colocado *encima* rebasa su borde útil.
 */

// Mínimo desbordamiento en píxeles para reportar un roce real (evita ruido por redondeos de 1–2 px).
const minOverflowPx = 3;
// Fracción mínima del área de la capa contenida dentro del contenedor para considerarla puesta intencionalmente encima.
const minInsideCutoutAreaRatio = 0.5;
// Opacidad mínima de una forma vectorial para tratarla como contenedor sólido (evita marcas de agua tenues).
const minGraphicContainerOpacity = 0.25;
// Difuminado máximo (en píxeles) para considerar una forma como contenedor rígido; arriba de eso es un halo ambiental.
const maxGraphicContainerBlurPx = 16;
// Descarta formas gigantes (>= 75 % del lienzo) que actúan como fondo general y no como sello o etiqueta.
const maxGraphicContainerCanvasRatio = 0.75;
// Excluye marcos cuya contentBox es una ventana transparente para fotos en lugar de una superficie de papel/sello.
const excludedCutoutIds = new Set(["studio-marco-instantaneo"]);
const excludedGraphicContainerStyles = new Set(["polaroidFrame"]);
// Estilos gráficos que por diseño cruzan o abrazan bordes (flechas, cintas adhesivas, destellos y manchas orgánicas)
// y no representan contenido que deba encerrarse dentro del `contentBox` de un círculo, blob o nota.
const borderCrossingGraphicStyles = new Set([
  "arrow", "arrowThin", "curvedArrow", "handArrow", "connector", "chevrons",
  "washiTape", "tapeStrip",
  "sparkle", "handSparkles", "star", "star4", "blobSoft", "blobPebble", "blobWave",
  "sweatDrop", "boltComic",
]);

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
 * Determina si una capa actúa como contenedor escribible auditable (recorte de collage o forma vectorial
 * con `contentBox`), excluyendo ventanas de fotos, marcas de agua casi transparentes y fondos gigantes.
 */
function isAuditableContainer(
  layerDoc: LayerData,
  measured: MeasuredCutoutLayer,
  canvasArea: number | null,
): boolean {
  if (!layerDoc.visible || layerDoc.opacity <= 0 || !measured.contentBox) return false;
  if (layerDoc.kind === "photo") {
    return Boolean(layerDoc.assetId && !excludedCutoutIds.has(layerDoc.assetId) && cutoutContentSpecOf(layerDoc.assetId));
  }
  if (layerDoc.kind === "graphic") {
    if (!hasShapeContentBox(layerDoc) || excludedGraphicContainerStyles.has(layerDoc.style)) return false;
    if (layerDoc.opacity < minGraphicContainerOpacity) return false;
    // Un halo o nube fuertemente difuminada (`design.blur >= 16`) funciona como atmósfera de fondo, no como borde de texto.
    if ((layerDoc.design?.blur ?? 0) >= maxGraphicContainerBlurPx) return false;
    if (canvasArea !== null && measured.bounds.width * measured.bounds.height >= canvasArea * maxGraphicContainerCanvasRatio) {
      return false;
    }
    return true;
  }
  return false;
}

/**
 * Detecta capas de texto, distintivo o gráfico compacto dibujadas delante de un recorte de collage
 * o una forma vectorial contenedor con `contentBox` cuyo bloque visible se sale más de `3 px` de la superficie útil.
 */
export function cutoutContentOverflowWarnings(
  doc: Pick<TemplateDocument, "layers"> & Partial<Pick<TemplateDocument, "width" | "height">>,
  measuredLayers: readonly MeasuredCutoutLayer[],
): CutoutContentOverflowWarning[] {
  const warnings: CutoutContentOverflowWarning[] = [];
  const canvasArea = doc.width && doc.height ? Math.max(1, doc.width * doc.height) : null;

  for (const cutout of measuredLayers) {
    const cutoutDoc = doc.layers[cutout.index];
    if (!cutoutDoc || !isAuditableContainer(cutoutDoc, cutout, canvasArea) || !cutout.contentBox) continue;

    const defaultSafeBox = cutout.contentBox;
    const contentZones = layerContentZones(cutoutDoc);
    const zoneList = contentZones
      ? Object.values(contentZones).filter((zone): zone is Bounds => Boolean(zone))
      : [];
    const outerBox = cutout.opaqueBounds ?? cutout.bounds;

    for (const candidate of measuredLayers) {
      // Solo revisa capas dibujadas *delante* del recorte (no fondos ni la misma capa).
      if (candidate.index <= cutout.index) continue;
      if (candidate.decorative) continue;
      if (candidate.clipToIndex === cutout.index) continue;
      if (candidate.kind !== "text" && candidate.kind !== "badge" && candidate.kind !== "graphic") continue;

      const candidateDoc = doc.layers[candidate.index];
      if (!candidateDoc || !candidateDoc.visible || candidateDoc.opacity <= 0) continue;
      // Omite capas de texto o gráfico marcadas explícitamente como decorativas (cruce intencional).
      if (candidateDoc.design?.decorative && !candidateDoc.assetId) continue;
      // Flechas, cintas adhesivas, destellos y manchas orgánicas suelen cruzar bordes a propósito.
      if (candidateDoc.kind === "graphic" && borderCrossingGraphicStyles.has(candidateDoc.style)) continue;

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

      // En formas compuestas (ej. ticket con main y stub), audita contra la zona interior que contiene al centro.
      const safeBox = zoneList.find((zone) =>
        cx >= zone.x && cx <= zone.x + zone.width && cy >= zone.y && cy <= zone.y + zone.height,
      ) ?? defaultSafeBox;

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
        hint: candidate.kind === "graphic"
          ? `«${candidate.name}» sobresale hasta ${maxEdge} px del área segura de «${cutout.name}». Redúcelo, usa anchor con place: "inside" o marca design.decorative: true si el cruce es intencional.`
          : `«${candidate.name}» sobresale hasta ${maxEdge} px del área segura de «${cutout.name}». Redúcelo o usa anchor con place: "inside"${recommendedFontSize !== undefined ? ` (fontSize sugerido: ~${recommendedFontSize} px)` : ""}.`,
      });
    }
  }

  return warnings;
}
