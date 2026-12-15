import {
  acceptsBubbleTail,
  bubbleBorderInset,
  bubbleContentBounds,
  bubbleContentBox,
  isBubbleStyle,
  type BubbleDesign,
  type BubbleStyle,
} from "./bubbleGeometry";
import { layerBounds, type Bounds } from "./layerLayout";
import type { LayerData } from "./model";

/** Sugerencia de tamaño exterior (en píxeles) para un globo que contiene un texto encogido. */
export type BubbleBoxRecommendation = {
  layer: string;
  index: number;
  width: number;
  height: number;
};

/** Parche de posición y tamaño para ajustar el globo y, cuando haga falta, descomprimir su texto interior. */
export type BubbleAndTextFit = {
  bubble: { x: number; y: number; width: number; height: number };
  text?: { id: string; patch: { x: number; y: number; width: number; height: number } };
};

// Límite superior de caja permitido por model.ts para ancho y alto de cualquier capa.
const maxBubbleSide = 8192;
// Margen interior por lado (en píxeles del anuncio) reservado al ajustar un globo alrededor de un texto.
export const defaultBubbleTextGap = 8;
// Tope máximo al inferir el margen real de un texto ya anclado dentro del globo, para evitar inflarlo si el texto era muy pequeño.
const maxInferredBubbleGap = 64;

/** Redondea una coordenada a dos decimales para mantener parches limpios en el documento. */
function round2(value: number) {
  return Math.round(value * 100) / 100;
}

/** Comprueba si el punto `(px, py)` cae dentro de la caja `box`. */
function pointInBox(px: number, py: number, box: Bounds) {
  return px >= box.x && px <= box.x + box.width && py >= box.y && py <= box.y + box.height;
}

/**
 * Calcula la zona de detección del cuerpo de un globo (en coordenadas del anuncio).
 * Parte de `bubbleContentBounds` con una tolerancia del 20 % acotada a `layerBounds`,
 * para atrapar textos colocados a mano dentro del cuerpo pero ignorar textos fuera o bajo la cola.
 */
function bubbleBodyHitBox(bubble: LayerData): Bounds {
  const outer = layerBounds(bubble);
  const content = bubbleContentBounds(bubble);
  const padX = content.width * 0.2;
  const padY = content.height * 0.2;
  const x = Math.max(outer.x, content.x - padX);
  const y = Math.max(outer.y, content.y - padY);
  const right = Math.min(outer.x + outer.width, content.x + content.width + padX);
  const bottom = Math.min(outer.y + outer.height, content.y + content.height + padY);
  return { x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) };
}

/**
 * Calcula el ancho y alto exteriores (en píxeles enteros del anuncio) que necesita un globo
 * (`speechBubble`, `thoughtBubble` o `shoutBubble`) para que su zona segura `contentBox`
 * mida al menos `contentWidth × contentHeight`, respetando la cola y el borde cómic activos.
 */
export function bubbleSizeForContent(
  style: BubbleStyle,
  contentWidth: number,
  contentHeight: number,
  design?: BubbleDesign,
  borderWidth = 0,
): { width: number; height: number } {
  const targetW = Math.max(1, contentWidth);
  const targetH = Math.max(1, contentHeight);

  // Parte de una estimación proporcional y refina iterativamente porque cola y borde dependen de min(width, height).
  let width = Math.min(maxBubbleSide, Math.max(16, Math.ceil(targetW * 1.4)));
  let height = Math.min(maxBubbleSide, Math.max(16, Math.ceil(targetH * 1.5)));

  for (let step = 0; step < 10; step += 1) {
    const inset = bubbleBorderInset(width, height, borderWidth);
    const box = bubbleContentBox(style, width, height, design, inset);
    const ratioW = targetW / Math.max(1, box.width);
    const ratioH = targetH / Math.max(1, box.height);
    if (box.width >= targetW && box.height >= targetH && ratioW > 0.985 && ratioH > 0.985) break;
    const nextW = Math.min(maxBubbleSide, Math.max(1, Math.ceil(width * ratioW)));
    const nextH = Math.min(maxBubbleSide, Math.max(1, Math.ceil(height * ratioH)));
    if (nextW === width && nextH === height) break;
    width = nextW;
    height = nextH;
  }

  // Garantiza que ningún redondeo a entero deje el contentBox 1 o 2 px por debajo del objetivo.
  for (let guard = 0; guard < 12; guard += 1) {
    const inset = bubbleBorderInset(width, height, borderWidth);
    const box = bubbleContentBox(style, width, height, design, inset);
    const missW = targetW - box.width;
    const missH = targetH - box.height;
    if (missW <= 0 && missH <= 0) break;
    if (missW > 0 && width < maxBubbleSide) width = Math.min(maxBubbleSide, width + Math.max(1, Math.ceil(missW)));
    if (missH > 0 && height < maxBubbleSide) height = Math.min(maxBubbleSide, height + Math.max(1, Math.ceil(missH)));
    if (width === maxBubbleSide && height === maxBubbleSide) break;
  }

  return { width, height };
}

/**
 * Calcula la sugerencia `recommendedBubble` para un texto encogido dentro de un globo.
 * Respeta el margen real actual (`gap`) que ya separa al texto del `contentBox` del globo
 * (por ejemplo, cuando se usó `anchor` con `place: "inside"`, `fit: true` y `gap: 18`),
 * de modo que aplicar el tamaño sugerido resuelva `TEXT_SHRUNK` en una sola iteración.
 */
export function recommendBubbleForText(
  bubble: LayerData,
  index: number,
  textLayer: LayerData,
  recommendedBox: { width: number; height: number },
): BubbleBoxRecommendation | undefined {
  if (!isBubbleStyle(bubble.style)) return undefined;
  const borderWidth = bubble.design?.badgeBorderWidth ?? 0;
  const inset = bubbleBorderInset(bubble.width, bubble.height, borderWidth);
  const currentContent = bubbleContentBox(bubble.style, bubble.width, bubble.height, bubble.design, inset);
  // Infiere el margen por lado actual entre el contentBox del globo y la caja del texto, acotado a un rango razonable.
  const gapX = Math.max(
    defaultBubbleTextGap,
    Math.min(maxInferredBubbleGap, Math.ceil((currentContent.width - textLayer.width) / 2)),
  );
  const gapY = Math.max(
    defaultBubbleTextGap,
    Math.min(maxInferredBubbleGap, Math.ceil((currentContent.height - textLayer.height) / 2)),
  );
  const { width, height } = bubbleSizeForContent(
    bubble.style,
    recommendedBox.width + gapX * 2,
    recommendedBox.height + gapY * 2,
    bubble.design,
    borderWidth,
  );
  return { layer: bubble.name, index, width, height };
}

/**
 * Busca el globo visible dibujado detrás de `textLayer` cuyo cuerpo envuelve el centro del texto.
 * Usa el `id` de la capa (no referencia de objeto) y elige el globo más cercano debajo del texto.
 */
export function findBubbleForText(
  textLayer: LayerData,
  layers: readonly LayerData[],
): { bubble: LayerData; index: number } | null {
  if (textLayer.kind !== "text") return null;
  const textIndex = layers.findIndex((entry) => entry.id === textLayer.id);
  if (textIndex <= 0) return null;
  const textBox = layerBounds(textLayer);
  const centerX = textBox.x + textBox.width / 2;
  const centerY = textBox.y + textBox.height / 2;

  for (let index = textIndex - 1; index >= 0; index -= 1) {
    const candidate = layers[index];
    if (!candidate.visible || candidate.opacity === 0 || !acceptsBubbleTail(candidate)) continue;
    if (pointInBox(centerX, centerY, bubbleBodyHitBox(candidate))) {
      return { bubble: candidate, index };
    }
  }
  return null;
}

/**
 * Busca la capa de texto visible colocada encima del globo cuyo centro cae dentro de su cuerpo.
 * Lo usa el inspector para ofrecer el botón «Ajustar globo al texto».
 */
export function findTextInsideBubble(
  bubbleLayer: LayerData,
  layers: readonly LayerData[],
): LayerData | null {
  if (!acceptsBubbleTail(bubbleLayer)) return null;
  const bubbleIndex = layers.findIndex((entry) => entry.id === bubbleLayer.id);
  if (bubbleIndex < 0) return null;
  const bodyBox = bubbleBodyHitBox(bubbleLayer);

  for (let index = bubbleIndex + 1; index < layers.length; index += 1) {
    const candidate = layers[index];
    if (!candidate.visible || candidate.opacity === 0 || candidate.kind !== "text" || !candidate.text.trim()) continue;
    const box = layerBounds(candidate);
    if (pointInBox(box.x + box.width / 2, box.y + box.height / 2, bodyBox)) {
      return candidate;
    }
  }
  return null;
}

/**
 * Calcula la nueva posición y tamaño (`x`, `y`, `width`, `height`) de un globo para que su `contentBox`
 * envuelva cómodamente al texto interior (o a su caja recomendada si el texto estaba encogido),
 * manteniendo el cuerpo útil centrado sobre el texto incluso si el globo tiene rotación.
 */
export function fitBubblePatchToText(
  bubble: LayerData,
  textLayer: LayerData,
  recommendedBox?: { width: number; height: number } | null,
  gap = defaultBubbleTextGap,
): { x: number; y: number; width: number; height: number } {
  const style: BubbleStyle = isBubbleStyle(bubble.style) ? bubble.style : "speechBubble";
  const borderWidth = bubble.design?.badgeBorderWidth ?? 0;
  const targetWidth = Math.max(textLayer.width, recommendedBox?.width ?? 0) + gap * 2;
  const targetHeight = Math.max(textLayer.height, recommendedBox?.height ?? 0) + gap * 2;
  const { width, height } = bubbleSizeForContent(style, targetWidth, targetHeight, bubble.design, borderWidth);

  const inset = bubbleBorderInset(width, height, borderWidth);
  const localContent = bubbleContentBox(style, width, height, bubble.design, inset);
  const localCenterX = localContent.x + localContent.width / 2;
  const localCenterY = localContent.y + localContent.height / 2;

  const textBounds = layerBounds(textLayer);
  const targetCenterX = textBounds.x + textBounds.width / 2;
  const targetCenterY = textBounds.y + textBounds.height / 2;

  // El giro de Konva rota alrededor de la esquina superior izquierda (x, y) de la capa.
  const radians = (bubble.rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const rotatedOffsetX = localCenterX * cos - localCenterY * sin;
  const rotatedOffsetY = localCenterX * sin + localCenterY * cos;

  return {
    x: round2(targetCenterX - rotatedOffsetX),
    y: round2(targetCenterY - rotatedOffsetY),
    width,
    height,
  };
}

/**
 * Calcula el ajuste conjunto del globo y, cuando el texto interior está encogido y desbloqueado,
 * también amplía y re-centra la caja del texto para que recupere de inmediato su tamaño de letra real
 * en un solo paso deshacible del editor.
 */
export function fitBubbleAndTextPatches(
  bubble: LayerData,
  textLayer: LayerData,
  recommendedBox?: { width: number; height: number } | null,
  gap = defaultBubbleTextGap,
): BubbleAndTextFit {
  const bubblePatch = fitBubblePatchToText(bubble, textLayer, recommendedBox, gap);
  if (!recommendedBox || textLayer.locked) {
    return { bubble: bubblePatch };
  }
  const nextWidth = Math.min(maxBubbleSide, Math.max(textLayer.width, recommendedBox.width));
  const nextHeight = Math.min(maxBubbleSide, Math.max(textLayer.height, recommendedBox.height));
  if (nextWidth === textLayer.width && nextHeight === textLayer.height) {
    return { bubble: bubblePatch };
  }

  // Conserva el centro visual del texto (incluso si el texto tiene rotación) al agrandar su caja.
  const currentBounds = layerBounds(textLayer);
  const centerX = currentBounds.x + currentBounds.width / 2;
  const centerY = currentBounds.y + currentBounds.height / 2;
  const radians = (textLayer.rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const halfW = nextWidth / 2;
  const halfH = nextHeight / 2;
  const rotatedHalfX = halfW * cos - halfH * sin;
  const rotatedHalfY = halfW * sin + halfH * cos;

  return {
    bubble: bubblePatch,
    text: {
      id: textLayer.id,
      patch: {
        x: round2(centerX - rotatedHalfX),
        y: round2(centerY - rotatedHalfY),
        width: nextWidth,
        height: nextHeight,
      },
    },
  };
}
