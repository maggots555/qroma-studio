import type { LayerMotionFrame } from "./layerMotion";
import type { LayerClipReveal } from "./layerMotionMath";

/**
 * Utilidades geométricas puras para animaciones en Konva (`drawStroke`, `dataReveal`,
 * pivote centrado para escala/giro y composición de recortes `wipeLeft`/`wipeRight`).
 *
 * No dependen del navegador ni de React para poder validarse directamente en `pnpm test:rapido`.
 */

/** Punto 2D en coordenadas locales de la capa, medido en píxeles del anuncio. */
export type MotionPoint = { x: number; y: number };

/** Acota un número al rango cerrado `[0, 1]`. */
function clamp01(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/**
 * Recorta una polilínea abierta hasta una fracción `fraction` (`0..1`) de su longitud total
 * de arco real, permitiendo que cualquier conector o línea se trace a velocidad visual constante.
 *
 * - Con `fraction >= 1` devuelve una copia completa de `points`.
 * - Con `fraction <= 0` devuelve un arreglo vacío.
 */
export function slicePolylineByFraction(
  points: readonly MotionPoint[],
  fraction: number,
): MotionPoint[] {
  if (points.length < 2) return fraction >= 1 ? points.map((p) => ({ ...p })) : [];
  const f = clamp01(fraction);
  if (f <= 0) return [];
  if (f >= 1) return points.map((p) => ({ ...p }));

  // Calcula la longitud total acumulada de todos los segmentos de la polilínea.
  const segLengths: number[] = [];
  let totalLength = 0;
  for (let i = 1; i < points.length; i += 1) {
    const len = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    segLengths.push(len);
    totalLength += len;
  }
  if (totalLength <= 1e-6) return [{ ...points[0] }];

  const targetLength = totalLength * f;
  const result: MotionPoint[] = [{ ...points[0] }];
  let covered = 0;

  for (let i = 0; i < segLengths.length; i += 1) {
    const segLen = segLengths[i];
    const start = points[i];
    const end = points[i + 1];
    if (covered + segLen < targetLength) {
      result.push({ ...end });
      covered += segLen;
      continue;
    }
    const localT = segLen > 1e-6 ? (targetLength - covered) / segLen : 1;
    result.push({
      x: start.x + (end.x - start.x) * localT,
      y: start.y + (end.y - start.y) * localT,
    });
    break;
  }

  return result;
}

/**
 * Calcula el progreso individual (`0..1`) del elemento `index` dentro de una serie de `total`
 * elementos (barras, etapas de embudo, celdas de matriz o filas) a partir del progreso global `reveal`.
 *
 * `staggerSpan` (defecto `0.35`) indica qué fracción del recorrido reparte los inicios en cascada
 * y el resto (`1 - staggerSpan`) se dedica al crecimiento de cada elemento, garantizando que en
 * `reveal = 1` todos los elementos valgan exactamente 1.
 */
export function staggeredItemReveal(reveal: number, index: number, total: number, staggerSpan = 0.35): number {
  const r = clamp01(reveal);
  if (r <= 0) return 0;
  if (r >= 1 || total <= 1) return r;
  const safeIndex = Math.max(0, Math.min(total - 1, index));
  const safeSpan = Math.max(0.05, Math.min(0.9, Number.isFinite(staggerSpan) ? staggerSpan : 0.35));
  const itemSpan = 1 - safeSpan;
  const start = (safeIndex / (total - 1)) * safeSpan;
  return clamp01((r - start) / itemSpan);
}

/**
 * Calcula las propiedades espaciales de un `<Group>` de Konva para aplicar desplazamiento, escala
 * uniforme y giro temporal alrededor del centro visual real de la capa, incluso si la capa está rotada.
 *
 * Cuando `isAnimated` es `false` (modo edición/estático), conserva `x`, `y`, `rotation` y `offset = 0` exactos
 * para no interferir con `Transformer`, arrastre ni mediciones de Konva.
 */
export function motionGroupTransform(
  layer: { x: number; y: number; width: number; height: number; rotation: number; opacity: number },
  frame: { opacityFactor: number; offsetX: number; offsetY: number; scale: number; rotationOffset?: number },
  isAnimated: boolean,
  hasGlass: boolean,
): {
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  opacity: number;
} {
  const baseOpacity = hasGlass ? 1 : layer.opacity;
  if (!isAnimated) {
    return {
      x: layer.x,
      y: layer.y,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: layer.rotation,
      opacity: baseOpacity,
    };
  }

  const opacity = baseOpacity * clamp01(frame.opacityFactor);
  const rotationDelta = frame.rotationOffset ?? 0;
  const needsCenterPivot = Math.abs(frame.scale - 1) >= 1e-6 || Math.abs(rotationDelta) >= 1e-6;
  // Si no hay escala ni giro temporal, basta desplazar directamente x e y sin cambiar el pivote.
  if (!needsCenterPivot) {
    return {
      x: layer.x + frame.offsetX,
      y: layer.y + frame.offsetY,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: layer.rotation,
      opacity,
    };
  }

  // Proyecta el centro local `(width/2, height/2)` a coordenadas del lienzo respetando `layer.rotation`.
  const halfW = layer.width / 2;
  const halfH = layer.height / 2;
  const rad = (layer.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const centerX = layer.x + halfW * cos - halfH * sin;
  const centerY = layer.y + halfW * sin + halfH * cos;

  return {
    x: centerX + frame.offsetX,
    y: centerY + frame.offsetY,
    offsetX: halfW,
    offsetY: halfH,
    scaleX: frame.scale,
    scaleY: frame.scale,
    rotation: layer.rotation + rotationDelta,
    opacity,
  };
}

/** Contexto mínimo de recorte Canvas 2D/Konva compatible tanto con el navegador como con pruebas puras en Node. */
export type ClipCanvasContext = {
  beginPath(): void;
  rect(x: number, y: number, width: number, height: number): void;
  clip(path?: Path2D): void;
};

/**
 * Compone un recorte direccional de cortina (`wipeLeft`/`wipeRight`) con cualquier `clipFunc`
 * previo de la capa (como `clipTo`), intersectando ambos recortes sin pisar el marco existente.
 * Devuelve un `clipFunc` compatible con `ClipFuncOutput` de Konva 10 (`[Path2D] | void`).
 */
export function composeLayerClipFunc<TCtx extends ClipCanvasContext, TNode>(
  baseClip: ((ctx: TCtx, node: TNode) => [Path2D] | void) | undefined,
  width: number,
  height: number,
  clipReveal: LayerClipReveal,
): ((ctx: TCtx, node: TNode) => [Path2D] | void) | undefined {
  if (!clipReveal || clipReveal.progress >= 0.999) return baseClip;
  const frac = clamp01(clipReveal.progress);
  // Margen pequeño para no cortar bordes o trazos ligeros en los ejes que no recorre la cortina.
  const pad = 24;
  let rectX = -pad;
  let rectY = -pad;
  let rectW = width + pad * 2;
  let rectH = height + pad * 2;
  if (clipReveal.direction === "left") {
    rectW = Math.max(0, width * frac + pad);
  } else if (clipReveal.direction === "right") {
    const revealW = Math.max(0, width * frac);
    rectX = width - revealW;
    rectW = Math.max(0, revealW + pad);
  } else if (clipReveal.direction === "up") {
    const revealH = Math.max(0, height * frac);
    rectY = height - revealH;
    rectH = Math.max(0, revealH + pad);
  } else {
    rectH = Math.max(0, height * frac + pad);
  }
  return (ctx: TCtx, node: TNode): void => {
    if (baseClip) {
      const baseResult = baseClip(ctx, node);
      if (Array.isArray(baseResult) && baseResult[0]) {
        ctx.clip(baseResult[0]);
      } else {
        ctx.clip();
      }
    }
    ctx.beginPath();
    ctx.rect(rectX, rectY, rectW, rectH);
  };
}

/**
 * Construye una clave estable de caché para `BlurredGroup` en capas de texto o distintivos
 * mientras `blurIn` o `blurOut` está activo, evitando servir texto congelado cuando además
 * corren `countUp`, `textReveal` o `marquee`.
 */
export function buildTextBlurCacheKey(
  extraBlurPx: number,
  countUp: number,
  textReveal: { mode: string; progress: number } | undefined,
  marqueeProgress: number,
): string | undefined {
  if (!(extraBlurPx > 0.05)) return undefined;
  return `${countUp.toFixed(3)}:${textReveal ? `${textReveal.mode}:${textReveal.progress.toFixed(3)}` : ""}:${marqueeProgress.toFixed(3)}`;
}

/**
 * Construye la clave de animación para `TextMaskedGroup` (`clipTo` a texto) de modo que
 * efectos internos (`blurIn`/`blurOut`, `dataReveal`, `drawStroke`, `countUp`, `textReveal`,
 * `marquee`) y transformaciones animadas refresquen el caché en cada cuadro en lugar de congelarse.
 */
export function buildTextMaskMotionKey(
  motionFrame: Pick<
    LayerMotionFrame,
    "blurPx" | "dataRevealProgress" | "strokeRevealProgress" | "countUpProgress" | "textRevealProgress" | "marqueeProgress"
  >,
  groupTransform: { x: number; y: number; scaleX: number; rotation: number },
  motionTimeMs: number | undefined,
): string | undefined {
  if (motionTimeMs === undefined) return undefined;
  return [
    motionFrame.blurPx.toFixed(2),
    motionFrame.dataRevealProgress.toFixed(3),
    motionFrame.strokeRevealProgress.toFixed(3),
    motionFrame.countUpProgress.toFixed(3),
    motionFrame.textRevealProgress.toFixed(3),
    motionFrame.marqueeProgress.toFixed(3),
    groupTransform.x.toFixed(2),
    groupTransform.y.toFixed(2),
    groupTransform.scaleX.toFixed(4),
    groupTransform.rotation.toFixed(2),
    motionTimeMs.toFixed(1),
  ].join("|");
}
