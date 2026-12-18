import { findTextInsideBubble } from "./bubbleFit";
import {
  acceptsBubbleTail,
  bubbleBorderInset,
  bubbleContentBounds,
  clampBubbleOffset,
  defaultBubbleTailSide,
  isBubbleStyle,
  shoutBubbleMetrics,
  speechBubbleMetrics,
  thoughtBubbleMetrics,
  type BubbleStyle,
  type BubbleTailSide,
} from "./bubbleGeometry";
import { layerFlipState } from "./layerFlip";
import { localBoxOnLayer, type Bounds } from "./layerLayout";
import type { LayerData, TemplateDocument } from "./model";
import { boxOverlapSize } from "./textCoverageWarning";

/**
 * Motor puro para detectar colisiones visuales entre globos (`speechBubble`, `thoughtBubble`, `shoutBubble`)
 * y la silueta opaca real (`opaqueBounds`) de recortes transparentes (como garabatos, memes o collage).
 *
 * Separa la geometría del cuerpo (`body`) y de la cola (`tail`) para atrapar roces sutiles de punta
 * sin disparar falsos positivos en el espacio vacío junto a la cola ni en stickers dentro del globo.
 */

// Umbrales mínimos de cruce (en píxeles en ambos ejes) para distinguir un roce real de ruido subpíxel.
const tailMinOverlapPx = 2;
const bodyMinOverlapPx = 6;
// Separación libre deseada en píxeles al calcular el desplazamiento sugerido (`suggestedShift`).
const defaultClearancePx = 8;
// Descarta fotos transparentes gigantes que cubren más del 50 % del lienzo (marcos o velos de fondo).
const maxCutoutCanvasAreaRatio = 0.5;

/** Vista mínima de una capa medida necesaria para auditar colisiones globo-silueta. */
export type MeasuredBubbleOverlapLayer = {
  index: number;
  name: string;
  kind: LayerData["kind"];
  bounds: Bounds;
  contentBox?: Bounds;
  opaqueBounds?: Bounds;
};

/** Aviso informativo cuando la cola o el cuerpo de un globo invade la silueta visible de un recorte transparente. */
export type BubbleOverlapWarning = {
  layer: string;
  index: number;
  code: "BUBBLE_OVERLAP";
  severity: "info";
  target: string;
  targetIndex: number;
  part: "tail" | "body";
  overlapPx: { width: number; height: number };
  suggestedShift: { dx: number; dy: number };
};

/** Plan de estado para el botón «Separar globo» en el Inspector (probado en `planes.test.ts`). */
export type BubbleSeparatePlan = {
  disabled: boolean;
  reason?: string;
  includesInnerText: boolean;
  updates: Array<{ id: string; patch: Partial<LayerData> }>;
};

/** Refleja una caja local dentro de `width × height` si la capa tiene espejo horizontal o vertical. */
function flipLocalBox(local: Bounds, width: number, height: number, flipX: boolean, flipY: boolean): Bounds {
  return {
    x: flipX ? width - local.x - local.width : local.x,
    y: flipY ? height - local.y - local.height : local.y,
    width: local.width,
    height: local.height,
  };
}

/**
 * Calcula en píxeles del anuncio las cajas separadas del cuerpo (`body`) y de la cola (`tail`)
 * de un globo paramétrico, respetando borde exterior, espejo (`flip`/`flipY`) y rotación.
 * Devuelve `tail: null` cuando `bubbleTailSide` es `"none"`.
 */
export function bubblePartBounds(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "x" | "y" | "width" | "height" | "rotation" | "design">,
): { body: Bounds; tail: Bounds | null; tailSide: BubbleTailSide } {
  const style: BubbleStyle = isBubbleStyle(item.style) ? item.style : "speechBubble";
  const side = item.design?.bubbleTailSide ?? defaultBubbleTailSide;
  const t = clampBubbleOffset(item.design?.bubbleTailOffset);
  const borderWidth = item.design?.badgeBorderWidth ?? 0;
  const inset = bubbleBorderInset(item.width, item.height, borderWidth);
  const { flipX, flipY } = layerFlipState(item);
  const project = (local: Bounds) => localBoxOnLayer(item, flipLocalBox(local, item.width, item.height, flipX, flipY));

  // Refleja el lado efectivo de la cola si el globo fue volteado con flip/flipY para elegir bien la dirección de escape.
  const effectiveSide: BubbleTailSide = side === "left" && flipX ? "right"
    : side === "right" && flipX ? "left"
      : side === "top" && flipY ? "bottom"
        : side === "bottom" && flipY ? "top" : side;

  if (style === "speechBubble") {
    const { tail, x0, y0, x1, y1, bw, bh, r } = speechBubbleMetrics(item.width, item.height, side, inset);
    const bodyLocal: Bounds = {
      x: Math.max(0, x0 - inset),
      y: Math.max(0, y0 - inset),
      width: Math.max(1, bw + inset * 2),
      height: Math.max(1, bh + inset * 2),
    };
    if (side === "none" || tail <= 0) return { body: project(bodyLocal), tail: null, tailSide: effectiveSide };
    const lean = (t - 0.5) * 0.45;
    let tailLocal: Bounds;
    if (side === "top" || side === "bottom") {
      const span = Math.max(4, bw - r * 2);
      const half = Math.min(span * 0.26, tail * 0.72);
      const center = x0 + r + span * t;
      const left = Math.max(x0 + r, center - half);
      const right = Math.min(x1 - r, center + half);
      const tipX = Math.max(inset, Math.min(item.width - inset, center + tail * lean));
      const minX = Math.min(left, tipX) - inset;
      const maxX = Math.max(right, tipX) + inset;
      tailLocal = side === "top"
        ? { x: Math.max(0, minX), y: 0, width: Math.max(1, maxX - minX), height: Math.max(1, y0) }
        : { x: Math.max(0, minX), y: y1, width: Math.max(1, maxX - minX), height: Math.max(1, item.height - y1) };
    } else {
      const span = Math.max(4, bh - r * 2);
      const half = Math.min(span * 0.26, tail * 0.72);
      const center = y0 + r + span * t;
      const top = Math.max(y0 + r, center - half);
      const bottom = Math.min(y1 - r, center + half);
      const tipY = Math.max(inset, Math.min(item.height - inset, center + tail * lean));
      const minY = Math.min(top, tipY) - inset;
      const maxY = Math.max(bottom, tipY) + inset;
      tailLocal = side === "left"
        ? { x: 0, y: Math.max(0, minY), width: Math.max(1, x0), height: Math.max(1, maxY - minY) }
        : { x: x1, y: Math.max(0, minY), width: Math.max(1, item.width - x1), height: Math.max(1, maxY - minY) };
    }
    return { body: project(bodyLocal), tail: project(tailLocal), tailSide: effectiveSide };
  }

  if (style === "thoughtBubble") {
    const { tail, x0, y0, x1, y1, cx, cy } = thoughtBubbleMetrics(item.width, item.height, side, inset);
    const bodyLocal: Bounds = {
      x: Math.max(0, x0 - inset),
      y: Math.max(0, y0 - inset),
      width: Math.max(1, x1 - x0 + inset * 2),
      height: Math.max(1, y1 - y0 + inset * 2),
    };
    if (side === "none" || tail <= 0) return { body: project(bodyLocal), tail: null, tailSide: effectiveSide };
    const rBigRaw = Math.max(2, tail * 0.23);
    const rSmallRaw = Math.max(1.5, tail * 0.14);
    const rBig = rBigRaw + inset;
    const rSmall = rSmallRaw + inset;
    const lean = (t - 0.5) * 0.35;
    let xBig = cx;
    let yBig = cy;
    let xSmall = cx;
    let ySmall = cy;
    if (side === "bottom") {
      const anchorX = x0 + (x1 - x0) * t;
      xBig = anchorX;
      yBig = y1 + tail * 0.38;
      xSmall = Math.max(inset + rSmallRaw, Math.min(item.width - inset - rSmallRaw, anchorX + tail * lean));
      ySmall = item.height - inset - rSmallRaw;
    } else if (side === "top") {
      const anchorX = x0 + (x1 - x0) * t;
      xBig = anchorX;
      yBig = y0 - tail * 0.38;
      xSmall = Math.max(inset + rSmallRaw, Math.min(item.width - inset - rSmallRaw, anchorX + tail * lean));
      ySmall = inset + rSmallRaw;
    } else if (side === "left") {
      const anchorY = y0 + (y1 - y0) * t;
      xBig = x0 - tail * 0.38;
      yBig = anchorY;
      xSmall = inset + rSmallRaw;
      ySmall = Math.max(inset + rSmallRaw, Math.min(item.height - inset - rSmallRaw, anchorY + tail * lean));
    } else {
      const anchorY = y0 + (y1 - y0) * t;
      xBig = x1 + tail * 0.38;
      yBig = anchorY;
      xSmall = item.width - inset - rSmallRaw;
      ySmall = Math.max(inset + rSmallRaw, Math.min(item.height - inset - rSmallRaw, anchorY + tail * lean));
    }
    const minX = Math.min(xBig - rBig, xSmall - rSmall);
    const maxX = Math.max(xBig + rBig, xSmall + rSmall);
    const minY = Math.min(yBig - rBig, ySmall - rSmall);
    const maxY = Math.max(yBig + rBig, ySmall + rSmall);
    return {
      body: project(bodyLocal),
      tail: project({
        x: Math.max(0, minX),
        y: Math.max(0, minY),
        width: Math.max(1, maxX - minX),
        height: Math.max(1, maxY - minY),
      }),
      tailSide: effectiveSide,
    };
  }

  // shoutBubble: cuerpo dentado central y franja del pico direccional en el borde elegido.
  const { tail, x0, y0, x1, y1, bw, bh } = shoutBubbleMetrics(item.width, item.height, side, inset);
  const bodyLocal: Bounds = {
    x: Math.max(0, x0 - inset),
    y: Math.max(0, y0 - inset),
    width: Math.max(1, bw + inset * 2),
    height: Math.max(1, bh + inset * 2),
  };
  if (side === "none" || tail <= 0) return { body: project(bodyLocal), tail: null, tailSide: effectiveSide };
  const halfSpan = Math.max(10, tail * 0.9);
  const tailLocal: Bounds = side === "bottom"
    ? { x: Math.max(0, x0 + bw * t - halfSpan), y: y1, width: Math.min(item.width, halfSpan * 2), height: Math.max(1, item.height - y1) }
    : side === "top"
      ? { x: Math.max(0, x0 + bw * t - halfSpan), y: 0, width: Math.min(item.width, halfSpan * 2), height: Math.max(1, y0) }
      : side === "left"
        ? { x: 0, y: Math.max(0, y0 + bh * t - halfSpan), width: Math.max(1, x0), height: Math.min(item.height, halfSpan * 2) }
        : { x: x1, y: Math.max(0, y0 + bh * t - halfSpan), width: Math.max(1, item.width - x1), height: Math.min(item.height, halfSpan * 2) };
  return { body: project(bodyLocal), tail: project(tailLocal), tailSide: effectiveSide };
}

/** Comprueba si dos cajas se traslapan en el eje indicado (con un margen de aire opcional). */
function overlapsAxis(aStart: number, aSize: number, bStart: number, bSize: number, pad = 0): boolean {
  return aStart + aSize > bStart - pad && aStart < bStart + bSize + pad;
}

/**
 * Calcula el desplazamiento mínimo en píxeles enteros `{ dx, dy }` para separar todas las partes del globo
 * (`body` y `tail`) respecto a `targetBox` dejando `defaultClearancePx` de aire libre, prefiriendo
 * mantenerse dentro del lienzo y retroceder en el sentido opuesto a `tailSide` cuando chocó la cola.
 */
function computeSuggestedShift(
  parts: readonly Bounds[],
  bubbleOuter: Bounds,
  targetBox: Bounds,
  part: "tail" | "body",
  tailSide: BubbleTailSide,
  canvasWidth: number,
  canvasHeight: number,
): { dx: number; dy: number } {
  const xParts = parts.filter((box) => overlapsAxis(box.x, box.width, targetBox.x, targetBox.width));
  const yParts = parts.filter((box) => overlapsAxis(box.y, box.height, targetBox.y, targetBox.height));
  const candidates: Array<{ dir: "up" | "down" | "left" | "right"; dx: number; dy: number }> = [];

  if (xParts.length) {
    const up = Math.floor(Math.min(...xParts.map((box) => targetBox.y - defaultClearancePx - (box.y + box.height))));
    const down = Math.ceil(Math.max(...xParts.map((box) => targetBox.y + targetBox.height + defaultClearancePx - box.y)));
    if (up < 0) candidates.push({ dir: "up", dx: 0, dy: up });
    if (down > 0) candidates.push({ dir: "down", dx: 0, dy: down });
  }
  if (yParts.length) {
    const left = Math.floor(Math.min(...yParts.map((box) => targetBox.x - defaultClearancePx - (box.x + box.width))));
    const right = Math.ceil(Math.max(...yParts.map((box) => targetBox.x + targetBox.width + defaultClearancePx - box.x)));
    if (left < 0) candidates.push({ dir: "left", dx: left, dy: 0 });
    if (right > 0) candidates.push({ dir: "right", dx: right, dy: 0 });
  }
  if (!candidates.length) return { dx: 0, dy: -defaultClearancePx };

  const preferredDir = part === "tail"
    ? (tailSide === "bottom" ? "up" : tailSide === "top" ? "down" : tailSide === "right" ? "left" : tailSide === "left" ? "right" : null)
    : null;

  const fitsCanvas = (shift: { dx: number; dy: number }) =>
    bubbleOuter.x + shift.dx >= 0 &&
    bubbleOuter.y + shift.dy >= 0 &&
    bubbleOuter.x + bubbleOuter.width + shift.dx <= canvasWidth &&
    bubbleOuter.y + bubbleOuter.height + shift.dy <= canvasHeight;

  const inBounds = candidates.filter(fitsCanvas);
  const pool = inBounds.length ? inBounds : candidates;

  // Pondera ligeramente el retroceso natural de la cola para que un globo sobre un personaje suba en vez de deslizarse de lado.
  pool.sort((a, b) => {
    const distA = (Math.abs(a.dx) + Math.abs(a.dy)) * (a.dir === preferredDir ? 0.75 : 1);
    const distB = (Math.abs(b.dx) + Math.abs(b.dy)) * (b.dir === preferredDir ? 0.75 : 1);
    return distA - distB;
  });
  return { dx: pool[0].dx, dy: pool[0].dy };
}

/** Indica si un recorte pequeño fue colocado intencionalmente dentro del `contentBox` del globo. */
function isIntentionalInnerSticker(photoBox: Bounds, contentBox: Bounds): boolean {
  const cx = photoBox.x + photoBox.width / 2;
  const cy = photoBox.y + photoBox.height / 2;
  const centerInside =
    cx >= contentBox.x && cx <= contentBox.x + contentBox.width &&
    cy >= contentBox.y && cy <= contentBox.y + contentBox.height;
  return centerInside && photoBox.width <= contentBox.width * 1.05 && photoBox.height <= contentBox.height * 1.05;
}

/**
 * Revisa cada globo visible contra las siluetas opacas (`opaqueBounds`) de los recortes transparentes del documento
 * y devuelve avisos `BUBBLE_OVERLAP` con la parte en colisión (`tail` o `body`), los píxeles de invasión y
 * el desplazamiento sugerido (`suggestedShift`) para despegar el globo con 8 px de aire libre.
 */
export function bubbleOverlapWarnings(
  doc: Pick<TemplateDocument, "width" | "height" | "layers">,
  measuredLayers: readonly MeasuredBubbleOverlapLayer[],
): BubbleOverlapWarning[] {
  const canvasArea = Math.max(1, doc.width * doc.height);
  const warnings: BubbleOverlapWarning[] = [];

  for (const measuredBubble of measuredLayers) {
    const bubble = doc.layers[measuredBubble.index];
    if (!bubble || !bubble.visible || bubble.opacity === 0 || !acceptsBubbleTail(bubble)) continue;
    const { body, tail, tailSide } = bubblePartBounds(bubble);
    const contentBox = measuredBubble.contentBox ?? bubbleContentBounds(bubble);
    const parts = tail ? [body, tail] : [body];

    for (const measuredPhoto of measuredLayers) {
      if (measuredPhoto.index === measuredBubble.index) continue;
      if (measuredPhoto.kind !== "photo" || !measuredPhoto.opaqueBounds) continue;
      const photo = doc.layers[measuredPhoto.index];
      if (!photo || !photo.visible || photo.opacity === 0) continue;
      // Si la foto está recortada dentro del globo con clipTo o colocada como sticker interior, no es colisión.
      if (photo.clipTo === bubble.id) continue;
      const targetBox = measuredPhoto.opaqueBounds;
      if (targetBox.width * targetBox.height > canvasArea * maxCutoutCanvasAreaRatio) continue;
      if (isIntentionalInnerSticker(targetBox, contentBox)) continue;

      const tailOverlap = tail ? boxOverlapSize(tail, targetBox) : null;
      const bodyOverlap = boxOverlapSize(body, targetBox);
      const tailHits = Boolean(tailOverlap && tailOverlap.width >= tailMinOverlapPx && tailOverlap.height >= tailMinOverlapPx);
      const bodyHits = bodyOverlap.width >= bodyMinOverlapPx && bodyOverlap.height >= bodyMinOverlapPx;
      if (!tailHits && !bodyHits) continue;

      const part: "tail" | "body" = bodyHits ? "body" : "tail";
      const activeOverlap = part === "body" ? bodyOverlap : tailOverlap!;
      const suggestedShift = computeSuggestedShift(
        parts, measuredBubble.bounds, targetBox, part, tailSide, doc.width, doc.height,
      );

      warnings.push({
        layer: bubble.name,
        index: measuredBubble.index,
        code: "BUBBLE_OVERLAP",
        severity: "info",
        target: photo.name,
        targetIndex: measuredPhoto.index,
        part,
        overlapPx: {
          width: Math.round(activeOverlap.width),
          height: Math.round(activeOverlap.height),
        },
        suggestedShift,
      });
    }
  }
  return warnings;
}

/**
 * Construye el plan de estado para la acción «Separar globo» del Inspector.
 * Mueve el globo por `suggestedShift` y, si contiene texto interior desbloqueado, lo desplaza en el mismo paso
 * atómico para mantener el diálogo centrado dentro del globo.
 */
export function planBubbleSeparate(
  bubble: LayerData,
  layers: readonly LayerData[],
  warning: Pick<BubbleOverlapWarning, "suggestedShift"> | null,
): BubbleSeparatePlan {
  if (!warning) {
    return { disabled: true, reason: "Sin colisión detectada.", includesInnerText: false, updates: [] };
  }
  if (bubble.locked) {
    return { disabled: true, reason: "Desbloquea el globo para separarlo.", includesInnerText: false, updates: [] };
  }
  const { dx, dy } = warning.suggestedShift;
  if (dx === 0 && dy === 0) {
    return { disabled: true, reason: "No hace falta desplazar el globo.", includesInnerText: false, updates: [] };
  }
  const updates: Array<{ id: string; patch: Partial<LayerData> }> = [
    { id: bubble.id, patch: { x: Math.round((bubble.x + dx) * 100) / 100, y: Math.round((bubble.y + dy) * 100) / 100 } },
  ];
  const innerText = findTextInsideBubble(bubble, layers);
  const includesInnerText = Boolean(innerText && !innerText.locked);
  if (innerText && !innerText.locked) {
    updates.push({
      id: innerText.id,
      patch: { x: Math.round((innerText.x + dx) * 100) / 100, y: Math.round((innerText.y + dy) * 100) / 100 },
    });
  }
  return { disabled: false, includesInnerText, updates };
}
