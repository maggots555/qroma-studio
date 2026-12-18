/**
 * Detecta tarjetas rectangulares y globos de cómic cuya altura útil excede ampliamente el bloque real
 * de contenido que envuelven (renglones dibujados + íconos, distintivos o fotos interiores).
 *
 * Es un cálculo puro sin DOM que funciona igual en MCP, CLI y chat BYOK, incluso cuando se usa `soloAvisos: true`.
 */

import { acceptsBubbleTail, bubbleContentBounds, isBubbleStyle } from "./bubbleGeometry";
import { bubbleSizeForContent } from "./bubbleFit";
import { isConnector } from "./connectors";
import { isFullBleedBackdropBand } from "./containerFit";
import type { Bounds } from "./layerLayout";
import type { LayerData, TemplateDocument } from "./model";
import { isPlainGraphicRect, rectBorderGeometry } from "./rectDesign";

// Descarta rectángulos que cubren más del 70 % del anuncio porque actúan como fondo o marco general, no como tarjeta.
const maxCardCanvasAreaRatio = 0.7;
// Dimensiones mínimas (en píxeles del anuncio) para considerar un rectángulo como tarjeta evaluable.
const minCardWidthPx = 60;
const minCardHeightPx = 100;
// Doble umbral contra falsos positivos: poca ocupación vertical (< 45 %) Y al menos 90 px vacíos reales.
const maxOccupancyRatio = 0.45;
const minEmptyHeightPx = 90;
// Margen vertical por lado (en píxeles) para sugerir una altura cómoda sin apretar el contenido.
const defaultCardPaddingY = 24;
const minRecommendedPaddingY = 16;
const maxRecommendedPaddingY = 36;
const defaultBubblePaddingY = 14;
// Tolerancia en píxeles para reconocer dos tarjetas rectangulares gemelas alineadas en la misma fila y con igual altura.
const twinCardTolerancePx = 2;

/** Vista mínima de una capa ya medida necesaria para detectar espacio vertical sobrante. */
export type MeasuredContainerLayer = {
  index: number;
  name: string;
  kind: LayerData["kind"];
  bounds: Bounds;
  contentBox?: Bounds;
  opaqueBounds?: Bounds;
  text?: {
    bounds: Bounds | null;
    clipped?: boolean;
    fontSize?: number;
    requestedFontSize?: number | null;
  };
};

/** Aviso informativo cuando una tarjeta o globo tiene mucha más altura que el contenido que envuelve. */
export type EmptySpaceWarning = {
  layer: string;
  index: number;
  code: "CONTAINER_EMPTY_SPACE";
  severity: "info";
  containerHeight: number;
  contentHeight: number;
  emptyHeightPx: number;
  occupancyPercent: number;
  topMarginPx: number;
  bottomMarginPx: number;
  recommendedHeight: number;
};

/** Comprueba si el punto `(px, py)` cae dentro de `box`. */
function pointInBox(px: number, py: number, box: Bounds): boolean {
  return px >= box.x && px <= box.x + box.width && py >= box.y && py <= box.y + box.height;
}

/** Indica si una capa tiene un giro apreciable (> 1°) donde su AABB ya no refleja su alto local real. */
function isNoticeablyRotated(rotation: number): boolean {
  const normalized = ((rotation % 360) + 360) % 360;
  return normalized > 1 && normalized < 359;
}

/** Indica si un texto interior está encogido o recortado y necesita espacio en lugar de achicar su contenedor. */
function hasCompressedInnerText(child: MeasuredContainerLayer): boolean {
  if (child.kind !== "text" || !child.text) return false;
  if (child.text.clipped) return true;
  return (
    typeof child.text.requestedFontSize === "number" &&
    typeof child.text.fontSize === "number" &&
    child.text.fontSize < child.text.requestedFontSize
  );
}

/**
 * Calcula la zona de detección de hijos de un globo (en píxeles del anuncio),
 * agregando una tolerancia del 15 % alrededor de su `contentBox` acotada a `bounds`
 * para incluir textos levemente descentrados sin atrapar elementos bajo la cola.
 */
function bubbleHitBox(outer: Bounds, content: Bounds): Bounds {
  const padX = content.width * 0.15;
  const padY = content.height * 0.15;
  const x = Math.max(outer.x, content.x - padX);
  const y = Math.max(outer.y, content.y - padY);
  const right = Math.min(outer.x + outer.width, content.x + content.width + padX);
  const bottom = Math.min(outer.y + outer.height, content.y + content.height + padY);
  return { x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) };
}

/** Devuelve la caja visual real de una capa interior (renglones en texto, silueta opaca en recortes). */
function measuredChildBox(child: MeasuredContainerLayer): Bounds | null {
  if (child.kind === "text") {
    const box = child.text?.bounds;
    return box && box.width > 0 && box.height > 0 ? box : null;
  }
  if (child.kind === "photo") {
    const box = child.opaqueBounds ?? child.bounds;
    return box.width > 0 && box.height > 0 ? box : null;
  }
  return child.bounds.width > 0 && child.bounds.height > 0 ? child.bounds : null;
}

/** Calcula una altura recomendada en píxeles enteros del anuncio para el contenedor. */
function recommendedContainerHeight(
  item: LayerData,
  innerBox: Bounds,
  contentTop: number,
  contentHeight: number,
): number {
  const topGap = contentTop - innerBox.y;
  if (isBubbleStyle(item.style)) {
    const padY = topGap >= 8 && topGap <= maxRecommendedPaddingY
      ? Math.round(topGap)
      : defaultBubblePaddingY;
    const borderWidth = item.design?.badgeBorderWidth ?? 0;
    const targetInnerHeight = Math.ceil(contentHeight + padY * 2);
    return bubbleSizeForContent(item.style, innerBox.width, targetInnerHeight, item.design, borderWidth).height;
  }
  // Para tarjetas rectangulares respeta design.padding si está definido; si no, usa un margen cómodo.
  const explicitPadding = item.design?.padding;
  const padY = explicitPadding !== undefined && explicitPadding > 0
    ? Math.round(explicitPadding)
    : topGap >= minRecommendedPaddingY && topGap <= maxRecommendedPaddingY
      ? Math.round(topGap)
      : defaultCardPaddingY;
  const { strokeWidth } = rectBorderGeometry(item);
  return Math.ceil(contentHeight + padY * 2 + strokeWidth * 2);
}

/**
 * Revisa globos y tarjetas rectangulares visibles del documento y emite un aviso informativo
 * (`CONTAINER_EMPTY_SPACE`) cuando el bloque real de contenido interior ocupa menos del 45 %
 * de su altura útil y deja al menos 90 px verticales vacíos.
 */
export function containerEmptySpaceWarnings(
  doc: TemplateDocument,
  measuredLayers: readonly MeasuredContainerLayer[],
): EmptySpaceWarning[] {
  const canvasArea = Math.max(1, doc.width * doc.height);
  const warnings: EmptySpaceWarning[] = [];
  // Registra todas las tarjetas rectangulares evaluadas con texto para detectar columnas gemelas en la misma fila.
  const evaluatedCards: Array<{
    index: number;
    y: number;
    height: number;
    borderWidth: number;
    frameCut: number;
    needsHeight: boolean;
    warning?: EmptySpaceWarning;
  }> = [];

  for (const measured of measuredLayers) {
    const item = doc.layers[measured.index];
    if (!item || !item.visible || item.opacity === 0) continue;

    const isBubble = acceptsBubbleTail(item);
    const isCard = isPlainGraphicRect(item);
    if (!isBubble && !isCard) continue;
    // Un contenedor rotado infla su AABB vertical y mezclaría ejes girados con `item.height`.
    if (isNoticeablyRotated(item.rotation)) continue;

    if (isCard) {
      const area = measured.bounds.width * measured.bounds.height;
      // Excluye fondos, velos de página completa, zócalos de borde a borde o franjas demasiado pequeñas para ser tarjetas.
      if (area > canvasArea * maxCardCanvasAreaRatio) continue;
      if (isFullBleedBackdropBand(item, measured.bounds, doc.width, doc.height)) continue;
      if (measured.bounds.width < minCardWidthPx || measured.bounds.height < minCardHeightPx) continue;
    }

    const innerBox = isBubble
      ? (measured.contentBox ?? bubbleContentBounds(item))
      : (measured.contentBox ?? measured.bounds);
    if (innerBox.height < minEmptyHeightPx) continue;

    const hitBox = isBubble ? bubbleHitBox(measured.bounds, innerBox) : measured.bounds;
    let hasTextChild = false;
    let hasCompressedText = false;
    let minY = Infinity;
    let maxY = -Infinity;

    // Junta todas las capas interiores dibujadas encima del contenedor (texto, íconos, badges, fotos)
    // para no disparar falsos avisos cuando una tarjeta combina varios bloques apilados.
    for (const child of measuredLayers) {
      if (child.index <= measured.index) continue;
      const childDoc = doc.layers[child.index];
      if (!childDoc || !childDoc.visible || childDoc.opacity === 0) continue;
      if (child.kind === "background" || isConnector(childDoc)) continue;
      const childBox = measuredChildBox(child);
      if (!childBox) continue;
      // Descarta superposiciones más grandes que la propia tarjeta (como tramas o brillos de pantalla completa).
      if (childBox.width > measured.bounds.width * 1.1 || childBox.height > measured.bounds.height * 1.1) continue;
      const cx = childBox.x + childBox.width / 2;
      const cy = childBox.y + childBox.height / 2;
      if (!pointInBox(cx, cy, hitBox)) continue;

      if (child.kind === "text") {
        hasTextChild = true;
        if (hasCompressedInnerText(child)) hasCompressedText = true;
      }
      minY = Math.min(minY, childBox.y);
      maxY = Math.max(maxY, childBox.y + childBox.height);
    }

    // Solo avisa si envuelve texto sin problemas de ajuste (no recomienda achicar si el texto ya está apretado).
    if (!hasTextChild || hasCompressedText || !Number.isFinite(minY) || !Number.isFinite(maxY)) continue;

    // Acota el bloque ocupado al interior real del contenedor para que un adorno que sobresale no distorsione el cálculo.
    const clampedMinY = Math.max(innerBox.y, minY);
    const clampedMaxY = Math.min(innerBox.y + innerBox.height, maxY);
    const contentHeight = Math.max(1, clampedMaxY - clampedMinY);
    const containerHeight = innerBox.height;
    const occupancy = contentHeight / containerHeight;
    const emptyHeightPx = containerHeight - contentHeight;
    const hasEmptySpace = occupancy < maxOccupancyRatio && emptyHeightPx >= minEmptyHeightPx;
    const recommendedHeight = recommendedContainerHeight(item, innerBox, clampedMinY, contentHeight);
    // Una tarjeta hermana «requiere su altura» cuando su contenido ajustado con márgenes simétricos casi llena su alto real.
    const needsHeight = !hasEmptySpace && recommendedHeight >= Math.round(item.height) - 16;
    const borderWidth = item.design?.badgeBorderWidth ?? 0;
    const frameCut = item.design?.frameCut ?? 0;

    if (!hasEmptySpace || recommendedHeight >= Math.round(item.height)) {
      if (isCard) {
        evaluatedCards.push({ index: measured.index, y: item.y, height: item.height, borderWidth, frameCut, needsHeight });
      }
      continue;
    }

    const warning: EmptySpaceWarning = {
      layer: item.name,
      index: measured.index,
      code: "CONTAINER_EMPTY_SPACE",
      severity: "info",
      containerHeight: Math.round(containerHeight),
      contentHeight: Math.round(contentHeight),
      emptyHeightPx: Math.round(emptyHeightPx),
      occupancyPercent: Math.round(occupancy * 100),
      topMarginPx: Math.round(clampedMinY - innerBox.y),
      bottomMarginPx: Math.round((innerBox.y + innerBox.height) - clampedMaxY),
      recommendedHeight,
    };

    if (isCard) {
      evaluatedCards.push({
        index: measured.index, y: item.y, height: item.height, borderWidth, frameCut, needsHeight: false, warning,
      });
    } else {
      warnings.push(warning);
    }
  }

  // Omite el aviso en una tarjeta rectangular si comparte fila, altura y estilo de marco con una tarjeta hermana
  // cuyo contenido sí necesita realmente esa altura (típico tras igualar columnas comparativas con `fit-container`).
  for (const entry of evaluatedCards) {
    if (!entry.warning) continue;
    const hasFittedTwin = evaluatedCards.some(
      (other) =>
        other.index !== entry.index &&
        other.needsHeight &&
        other.borderWidth === entry.borderWidth &&
        other.frameCut === entry.frameCut &&
        Math.abs(other.y - entry.y) <= twinCardTolerancePx &&
        Math.abs(other.height - entry.height) <= twinCardTolerancePx,
    );
    if (!hasFittedTwin) warnings.push(entry.warning);
  }

  warnings.sort((a, b) => a.index - b.index);
  return warnings;
}
