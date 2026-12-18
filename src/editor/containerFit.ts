import { z } from "zod";
import { containerPaddingLimits } from "./badgeLayout";
import { bubbleSizeForContent, defaultBubbleTextGap } from "./bubbleFit";
import {
  acceptsBubbleTail,
  bubbleBorderInset,
  bubbleContentBounds,
  bubbleContentBox,
  isBubbleStyle,
  type BubbleStyle,
} from "./bubbleGeometry";
import { isConnector } from "./connectors";
import { layerBounds, unionBounds, type Bounds } from "./layerLayout";
import type { LayerData, TemplateDocument } from "./model";
import { isPlainGraphicRect, rectBorderGeometry } from "./rectDesign";

/**
 * Motor puro para medir márgenes reales y ajustar contenedores (`plain` y globos) alrededor de su contenido interior.
 *
 * Comparte una sola lógica entre el Inspector («Ajustar tarjeta al contenido»), `qroma_medir` (`innerMargins`),
 * `CONTAINER_EMPTY_SPACE` y la operación `fit-container` en recetas, MCP y chat BYOK.
 */

export const fitContainerAxes = ["height", "both"] as const;
export type FitContainerAxis = (typeof fitContainerAxes)[number];

/** Márgenes internos reales (en píxeles del anuncio) respecto al interior visible del borde de una tarjeta. */
export type ContainerInnerMargins = {
  top: number;
  bottom: number;
  left: number;
  right: number;
  recommendedHeight: number;
};

/** Resultado del cálculo de contenido y márgenes de un contenedor rectangular o globo. */
export type ContainerContentAnalysis = {
  children: LayerData[];
  contentBounds: Bounds;
  innerBounds: Bounds;
  margins: ContainerInnerMargins;
};

/** Opciones para ajustar un contenedor alrededor de sus capas interiores o de una lista explícita. */
export type FitContainerOptions = {
  /** Margen deseado en píxeles (0 a 400). Si se omite, respeta `design.padding` o iguala el margen superior actual. */
  padding?: number;
  /** `"height"` conserva ancho/X e iguala margen superior e inferior; `"both"` envuelve también ancho y X. */
  axis?: FitContainerAxis;
  /** Lista explícita de capas a envolver; si se omite, detecta automáticamente las capas visibles interiores. */
  explicitLayers?: readonly LayerData[];
  /** Función opcional para obtener la caja visual real de cada capa hija (ej. renglones medidos o `opaqueBounds`). */
  measureChild?: (layer: LayerData) => Bounds | null;
};

// Límites y márgenes de respaldo compartidos para no apretar ni inflar tarjetas al inferir su relleno vertical.
const maxCardCanvasAreaRatio = 0.7;
const minCardWidthPx = 60;
const minCardHeightPx = 48;
const defaultCardPaddingPx = 24;
const minInferredPaddingPx = 12;
const maxInferredPaddingPx = 80;
const maxLayerSide = 8192;

/** Redondea una medida en píxeles a dos decimales para parches e informes limpios. */
function roundPx(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Comprueba si el punto `(px, py)` cae dentro de la caja `box`. */
function pointInBox(px: number, py: number, box: Bounds): boolean {
  return px >= box.x && px <= box.x + box.width && py >= box.y && py <= box.y + box.height;
}

/** Indica si una capa tiene un giro apreciable (> 1°) donde su AABB ya no refleja su alto local. */
export function isContainerRotated(rotation: number): boolean {
  const normalized = ((rotation % 360) + 360) % 360;
  return normalized > 1 && normalized < 359;
}

/** Indica si una capa puede ajustarse como contenedor de otras capas (tarjeta rectangular `plain` o globo). */
export function isFittableContainer(item: Pick<LayerData, "kind" | "style" | "assetId">): boolean {
  return isPlainGraphicRect(item) || acceptsBubbleTail(item);
}

/**
 * Calcula la caja interior descontando solo el borde exterior del rectángulo (sin descontar `design.padding`),
 * para medir los márgenes visuales reales entre el borde visible de la tarjeta y su contenido.
 */
export function cardBorderInnerBounds(item: LayerData): Bounds {
  const { strokeWidth } = rectBorderGeometry(item);
  const insetX = Math.min(strokeWidth, Math.max(0, (item.width - 1) / 2));
  const insetY = Math.min(strokeWidth, Math.max(0, (item.height - 1) / 2));
  return {
    x: item.x + insetX,
    y: item.y + insetY,
    width: Math.max(1, item.width - insetX * 2),
    height: Math.max(1, item.height - insetY * 2),
  };
}

/** Zona de detección de hijos de un globo (con 15 % de holgura alrededor de su `contentBox` acotada a `bounds`). */
function bubbleDetectionBox(bubble: LayerData, outer: Bounds): Bounds {
  const content = bubbleContentBounds(bubble);
  const padX = content.width * 0.15;
  const padY = content.height * 0.15;
  const x = Math.max(outer.x, content.x - padX);
  const y = Math.max(outer.y, content.y - padY);
  const right = Math.min(outer.x + outer.width, content.x + content.width + padX);
  const bottom = Math.min(outer.y + outer.height, content.y + content.height + padY);
  return { x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) };
}

/**
 * Busca las capas visibles dibujadas encima de `container` cuyo centro visual cae dentro de él,
 * descartando fondos, conectores y superposiciones más grandes que la propia tarjeta (como tramas de página completa).
 */
export function findContainerChildren(
  container: LayerData,
  layers: readonly LayerData[],
  measureChild: (layer: LayerData) => Bounds | null = (entry) => layerBounds(entry),
): Array<{ layer: LayerData; box: Bounds }> {
  const containerIndex = layers.findIndex((entry) => entry.id === container.id);
  if (containerIndex < 0) return [];
  const outer = layerBounds(container);
  const hitBox = acceptsBubbleTail(container) ? bubbleDetectionBox(container, outer) : outer;
  const found: Array<{ layer: LayerData; box: Bounds }> = [];

  for (let index = containerIndex + 1; index < layers.length; index += 1) {
    const candidate = layers[index];
    if (!candidate.visible || candidate.opacity === 0) continue;
    if (candidate.kind === "background" || isConnector(candidate)) continue;
    const box = measureChild(candidate) ?? layerBounds(candidate);
    if (!(box.width > 0 && box.height > 0)) continue;
    // Ignora tramas, marcos o velos más grandes que la tarjeta para no confundirlos con contenido interno.
    if (box.width > outer.width * 1.1 || box.height > outer.height * 1.1) continue;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    if (!pointInBox(cx, cy, hitBox)) continue;
    found.push({ layer: candidate, box });
  }
  return found;
}

/**
 * Determina el margen vertical objetivo (en píxeles) para una tarjeta rectangular `plain`:
 * 1) `explicitPadding` si fue indicado, 2) `design.padding` si está definido (> 0),
 * 3) el margen superior real si cae en un rango editorial cómodo (12..80 px), o 4) 24 px por defecto.
 */
function resolveCardPadding(card: LayerData, topMargin: number, explicitPadding?: number): number {
  if (explicitPadding !== undefined) return Math.max(0, explicitPadding);
  const designPad = card.design?.padding;
  if (designPad !== undefined && designPad > 0) return designPad;
  if (topMargin >= minInferredPaddingPx && topMargin <= maxInferredPaddingPx) {
    return Math.round(topMargin);
  }
  return defaultCardPaddingPx;
}

/**
 * Indica si un rectángulo `plain` sin borde ni esquinas redondeadas cubre de lado a lado un borde
 * del lienzo como zócalo o banda estructural de fondo (en lugar de actuar como tarjeta flotante).
 */
export function isFullBleedBackdropBand(
  item: LayerData,
  box: Bounds,
  canvasWidth: number,
  canvasHeight: number,
): boolean {
  if ((item.design?.badgeBorderWidth ?? 0) > 0 || (item.design?.frameCut ?? 0) > 0) return false;
  const spansFullWidth = box.width >= canvasWidth * 0.98 && box.x <= 2 && box.x + box.width >= canvasWidth - 2;
  const touchesTopOrBottom = box.y <= 2 || box.y + box.height >= canvasHeight - 2;
  if (spansFullWidth && touchesTopOrBottom) return true;
  const spansFullHeight = box.height >= canvasHeight * 0.98 && box.y <= 2 && box.y + box.height >= canvasHeight - 2;
  const touchesLeftOrRight = box.x <= 2 || box.x + box.width >= canvasWidth - 2;
  return spansFullHeight && touchesLeftOrRight;
}

/**
 * Mide los márgenes internos reales (`top`, `bottom`, `left`, `right`) de una tarjeta rectangular `plain`
 * respecto al bloque unido de sus capas interiores visibles, junto con la altura recomendada (`recommendedHeight`)
 * que igualaría el margen inferior al superior (o a `design.padding`).
 *
 * Devuelve `null` si la capa no es una tarjeta evaluable, está rotada, ocupa más del 70 % del lienzo
 * (actúa como fondo) o no contiene ninguna capa visible.
 */
export function analyzeCardContainer(
  card: LayerData,
  layers: readonly LayerData[],
  options: {
    canvasWidth?: number;
    canvasHeight?: number;
    measureChild?: (layer: LayerData) => Bounds | null;
  } = {},
): ContainerContentAnalysis | null {
  if (!isPlainGraphicRect(card) || !card.visible || card.opacity === 0) return null;
  if (isContainerRotated(card.rotation)) return null;
  if (card.width < minCardWidthPx || card.height < minCardHeightPx) return null;
  if (options.canvasWidth && options.canvasHeight) {
    const canvasArea = Math.max(1, options.canvasWidth * options.canvasHeight);
    if (card.width * card.height > canvasArea * maxCardCanvasAreaRatio) return null;
    if (isFullBleedBackdropBand(card, layerBounds(card), options.canvasWidth, options.canvasHeight)) return null;
  }

  const entries = findContainerChildren(card, layers, options.measureChild);
  if (!entries.length) return null;
  const contentBounds = unionBounds(entries.map((entry) => entry.box));
  if (!contentBounds) return null;

  const innerBounds = cardBorderInnerBounds(card);
  const top = roundPx(contentBounds.y - innerBounds.y);
  const bottom = roundPx((innerBounds.y + innerBounds.height) - (contentBounds.y + contentBounds.height));
  const left = roundPx(contentBounds.x - innerBounds.x);
  const right = roundPx((innerBounds.x + innerBounds.width) - (contentBounds.x + contentBounds.width));
  const targetPad = resolveCardPadding(card, top);
  const { strokeWidth } = rectBorderGeometry(card);
  const recommendedHeight = Math.min(
    maxLayerSide,
    Math.max(1, Math.ceil(contentBounds.height + targetPad * 2 + strokeWidth * 2)),
  );

  return {
    children: entries.map((entry) => entry.layer),
    contentBounds,
    innerBounds,
    margins: { top, bottom, left, right, recommendedHeight },
  };
}

/**
 * Calcula el parche `{ x?, y, width?, height }` para que un contenedor (tarjeta rectangular `plain` o globo)
 * envuelva exactamente su bloque real de contenido interior con márgenes simétricos.
 *
 * - En `axis: "height"` (defecto): conserva `x` y `width` de la tarjeta y ajusta `y` y `height` para que los
 *   márgenes superior e inferior sean iguales al relleno elegido (respetando `design.padding` si existe).
 * - En `axis: "both"`: ajusta además `x` y `width` alrededor del contenido con el mismo margen en los cuatro lados.
 * - En globos (`speechBubble`, `thoughtBubble`, `shoutBubble`): usa `bubbleSizeForContent` para que su zona
 *   segura `contentBox` envuelva el bloque interior sin que la cola ni los picos invadan el contenido.
 */
export function fitContainerPatch(
  container: LayerData,
  layers: readonly LayerData[],
  options: FitContainerOptions = {},
): { x?: number; y: number; width?: number; height: number } {
  if (container.locked) throw Error("Desbloquea el contenedor antes de ajustarlo al contenido.");
  if (!isFittableContainer(container)) {
    throw Error("Solo se puede ajustar al contenido un rectángulo gráfico plain o un globo.");
  }
  if (isContainerRotated(container.rotation)) {
    throw Error("No se puede ajustar al contenido un contenedor girado.");
  }

  const measure = options.measureChild ?? ((entry: LayerData) => layerBounds(entry));
  const axis: FitContainerAxis = options.axis ?? "height";

  // Si se indicaron capas explícitas, las envuelve directamente; si no, detecta las capas interiores visibles.
  let boxes: Bounds[];
  if (options.explicitLayers) {
    boxes = options.explicitLayers
      .filter((entry) => entry.id !== container.id)
      .map((entry) => measure(entry) ?? layerBounds(entry))
      .filter((box) => box.width > 0 && box.height > 0);
    if (!boxes.length) throw Error("Elige al menos una capa distinta del contenedor para envolver.");
  } else {
    const detected = findContainerChildren(container, layers, measure);
    if (!detected.length) throw Error("No hay capas visibles dentro del contenedor para ajustar.");
    boxes = detected.map((entry) => entry.box);
  }

  const content = unionBounds(boxes);
  if (!content) throw Error("No se pudo medir la caja del contenido interior.");

  if (acceptsBubbleTail(container)) {
    const style: BubbleStyle = isBubbleStyle(container.style) ? container.style : "speechBubble";
    const borderWidth = container.design?.badgeBorderWidth ?? 0;
    const pad = options.padding !== undefined ? Math.max(0, options.padding) : defaultBubbleTextGap;
    const currentContent = bubbleContentBox(
      style, container.width, container.height, container.design, bubbleBorderInset(container.width, container.height, borderWidth),
    );
    const targetInnerW = axis === "both" ? content.width + pad * 2 : currentContent.width;
    const targetInnerH = content.height + pad * 2;
    const sized = bubbleSizeForContent(style, targetInnerW, targetInnerH, container.design, borderWidth);
    const nextWidth = axis === "both" ? sized.width : container.width;
    const nextHeight = sized.height;
    const nextContent = bubbleContentBox(
      style, nextWidth, nextHeight, container.design, bubbleBorderInset(nextWidth, nextHeight, borderWidth),
    );
    const contentCenterY = content.y + content.height / 2;
    const nextY = roundPx(contentCenterY - (nextContent.y + nextContent.height / 2));
    if (axis === "both") {
      const contentCenterX = content.x + content.width / 2;
      const nextX = roundPx(contentCenterX - (nextContent.x + nextContent.width / 2));
      return { x: nextX, y: nextY, width: nextWidth, height: nextHeight };
    }
    return { y: nextY, height: nextHeight };
  }

  // Tarjeta rectangular plain: descuenta el grosor del borde y aplica el mismo margen arriba y abajo (y a los lados en `both`).
  const inner = cardBorderInnerBounds(container);
  const currentTopMargin = content.y - inner.y;
  const pad = resolveCardPadding(container, currentTopMargin, options.padding);
  const { strokeWidth } = rectBorderGeometry(container);
  const nextHeight = Math.min(maxLayerSide, Math.max(1, Math.ceil(content.height + pad * 2 + strokeWidth * 2)));
  const nextY = roundPx(content.y - pad - strokeWidth);

  if (axis === "both") {
    const nextWidth = Math.min(maxLayerSide, Math.max(1, Math.ceil(content.width + pad * 2 + strokeWidth * 2)));
    const nextX = roundPx(content.x - pad - strokeWidth);
    return { x: nextX, y: nextY, width: nextWidth, height: nextHeight };
  }
  return { y: nextY, height: nextHeight };
}

/** Vista mínima de una capa ya medida en Konva para calcular márgenes internos reales en `qroma_medir`. */
export type MeasuredCardSnapshot = {
  index: number;
  kind: LayerData["kind"];
  bounds: Bounds;
  opaqueBounds?: Bounds;
  text?: { bounds: Bounds | null };
};

/**
 * Calcula los márgenes internos reales (`innerMargins`) de todas las tarjetas rectangulares `plain` visibles
 * del documento usando las cajas exactas ya medidas en Konva (renglones de texto y siluetas opacas de recortes).
 * Devuelve un mapa indexado por el `index` de cada tarjeta en `doc.layers`.
 */
export function measuredCardInnerMargins(
  doc: TemplateDocument,
  measuredLayers: readonly MeasuredCardSnapshot[],
): Map<number, ContainerInnerMargins> {
  const byId = new Map<string, MeasuredCardSnapshot>();
  for (const entry of measuredLayers) {
    const layer = doc.layers[entry.index];
    if (layer) byId.set(layer.id, entry);
  }
  const measureChild = (layer: LayerData): Bounds | null => {
    const snap = byId.get(layer.id);
    if (!snap) return null;
    if (snap.kind === "text") return snap.text?.bounds && snap.text.bounds.width > 0 ? snap.text.bounds : null;
    if (snap.kind === "photo") return snap.opaqueBounds ?? snap.bounds;
    return snap.bounds;
  };
  const result = new Map<number, ContainerInnerMargins>();
  for (const snap of measuredLayers) {
    const item = doc.layers[snap.index];
    if (!item || !isPlainGraphicRect(item)) continue;
    const analysis = analyzeCardContainer(item, doc.layers, {
      canvasWidth: doc.width,
      canvasHeight: doc.height,
      measureChild,
    });
    if (analysis) result.set(snap.index, analysis.margins);
  }
  return result;
}

/**
 * Ejecuta una operación `fit-container` de una receta resolviendo las referencias de capas opcionales
 * y aplicando `fitContainerPatch` sobre la capa contenedor con medición real de renglones de texto.
 */
export function resolveFitContainerChange<TLayerRef>(
  container: LayerData,
  layers: readonly LayerData[],
  change: { padding?: number; axis?: FitContainerAxis; layers?: readonly TLayerRef[] },
  resolveLayer: (ref: TLayerRef) => LayerData,
  measureChild: (layer: LayerData) => Bounds | null,
) {
  const explicitLayers = change.layers?.map((ref) => resolveLayer(ref));
  return fitContainerPatch(container, layers, {
    padding: change.padding,
    axis: change.axis,
    explicitLayers,
    measureChild,
  });
}

/**
 * Construye el esquema Zod de la operación `fit-container` para recetas y catálogo MCP/BYOK,
 * admitiendo tanto un contenedor individual (`layer`) como dos o más contenedores gemelos (`containers`).
 */
export function fitContainerChangeSchema<TLayerRef extends z.ZodType>(layerRef: TLayerRef) {
  return z.strictObject({
    op: z.literal("fit-container"),
    layer: layerRef.optional().describe("Tarjeta rectangular plain o globo cuya caja se ajustará al contenido."),
    containers: z.array(layerRef).min(2).max(50).optional()
      .describe("Dos o más tarjetas o globos a ajustar a su contenido e igualar entre sí."),
    padding: z.number().min(containerPaddingLimits.min).max(containerPaddingLimits.max).optional()
      .describe("Margen interior en píxeles (0 a 400). Si se omite, respeta design.padding o iguala el margen superior actual."),
    axis: z.enum(fitContainerAxes).optional()
      .describe("height (defecto) conserva X y ancho e iguala los márgenes superior e inferior; both ajusta también X y ancho."),
    match: z.enum(["height", "width", "both"]).optional()
      .describe("Solo con containers: dimensión a igualar entre los contenedores (height por defecto, width o both)."),
    align: z.enum(["top", "center", "bottom"]).optional()
      .describe("Solo con containers: cómo alinear las tarjetas más bajas dentro de la altura común (top por defecto, center o bottom)."),
    layers: z.array(layerRef).min(1).max(200).optional()
      .describe("Capas concretas a envolver en modo individual (layer). Si se omite, detecta las capas visibles dentro del contenedor."),
  }).describe("Ajusta layer o iguala containers al contenido.");
}
