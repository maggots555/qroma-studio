import type { z } from "zod";
import { isBorderedGraphicStyle, shapeBorderGeometry } from "./badgeBorder";
import { acceptsBubbleTail, bubbleBorderInset } from "./bubbleGeometry";
import { isChartStyle } from "./chartGeometry";
import { layerBounds, type Bounds } from "./layerLayout";
import type { LayerData } from "./model";
import { isPlainGraphicRect, rectBorderGeometry } from "./rectDesign";

/** Indica si una capa de texto libre sin imagen puede actuar como máscara tipográfica (`clipTo`). */
export function acceptsTextClipFrame(item: Pick<LayerData, "kind" | "assetId">): boolean {
  return item.kind === "text" && !item.assetId;
}

/**
 * Indica si una capa puede actuar como marco de recorte (`clipTo`) para otras capas.
 * Incluye capas de texto sin imagen (máscara tipográfica), rectángulos gráficos `plain`,
 * globos de cómic y formas vectoriales rellenas sin imagen.
 */
export function acceptsClipFrame(item: Pick<LayerData, "kind" | "style" | "assetId">) {
  return acceptsTextClipFrame(item)
    || (item.kind === "graphic"
      && !item.assetId
      && !isChartStyle(item.style)
      && (isPlainGraphicRect(item) || acceptsBubbleTail(item) || isBorderedGraphicStyle(item.style)));
}

/** Indica si una capa puede recortarse dentro de un marco. El fondo siempre llena el lienzo completo. */
export function canClipLayer(item: Pick<LayerData, "kind">) {
  return item.kind !== "background";
}

/**
 * Calcula el margen interior en píxeles que se descuenta del marco de recorte cuando lleva borde cómic
 * (`badgeBorderWidth`), para que las capas recortadas vivan exactamente dentro del borde sin pisarlo.
 */
export function clipFrameInset(
  frame: Pick<LayerData, "kind" | "style" | "assetId" | "width" | "height" | "ink" | "design">,
): number {
  if (isPlainGraphicRect(frame)) return rectBorderGeometry(frame).strokeWidth;
  if (acceptsBubbleTail(frame)) return bubbleBorderInset(frame.width, frame.height, frame.design?.badgeBorderWidth ?? 0) * 2;
  if (isBorderedGraphicStyle(frame.style)) return shapeBorderGeometry(frame).strokeWidth;
  return 0;
}

/** Detecta si seguir `clipTo` desde `startId` termina volviendo a `startId` o a una capa ya visitada. */
function createsClipCycle(
  startId: string,
  targetId: string,
  layers: ReadonlyMap<string, LayerData>,
): boolean {
  const visited = new Set<string>([startId]);
  let cursor: string | null | undefined = targetId;
  while (cursor) {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    cursor = layers.get(cursor)?.clipTo;
  }
  return false;
}

/**
 * Valida la referencia `clipTo` de una capa dentro de `documentSchema`.
 * Exige que la capa no sea fondo, que el marco exista, sea una forma de recorte compatible y no cree ciclos.
 */
export function validateLayerClip(
  item: LayerData,
  index: number,
  layers: ReadonlyMap<string, LayerData>,
  ctx: z.RefinementCtx,
) {
  if (!item.clipTo) return;
  if (!canClipLayer(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "clipTo"],
      message: "Un fondo no puede recortarse dentro de otra capa",
    });
    return;
  }
  const target = layers.get(item.clipTo);
  if (!target || target.id === item.id || !acceptsClipFrame(target)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "clipTo"],
      message: "Elige una capa marco existente (texto, rectángulo, círculo, globo o forma rellena sin imagen)",
    });
    return;
  }
  if (createsClipCycle(item.id, target.id, layers)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "clipTo"],
      message: "El recorte no puede formar un ciclo entre capas",
    });
  }
}

/** Suelta `clipTo` cuando la capa marco ya no está en el conjunto de capas conservadas. */
export function detachClipTargets(item: LayerData, keep: ReadonlySet<string>): LayerData {
  if (!item.clipTo || keep.has(item.clipTo)) return item;
  const { clipTo: _removed, ...rest } = item;
  return rest;
}

/** Remapea `clipTo` al duplicar una plantilla o un grupo para que el bloque conserve sus recortes internos. */
export function remapClipTarget(item: LayerData, ids: ReadonlyMap<string, string>): LayerData {
  if (!item.clipTo) return item;
  const mapped = ids.get(item.clipTo);
  if (mapped) return { ...item, clipTo: mapped };
  const { clipTo: _removed, ...rest } = item;
  return rest;
}

/**
 * Actualiza las capas cuando cambia el tipo o estilo de una capa:
 * si `previous` servía de marco y `next` dejó de admitir recorte, libera el `clipTo` de sus hijas;
 * si `next` pasó a ser fondo, limpia su propio `clipTo`.
 */
export function updateClipReferences(layers: LayerData[], previous: LayerData, next: LayerData): LayerData[] {
  const cleanedNext = canClipLayer(next) ? next : detachClipTargets(next, new Set());
  const lostFrame = acceptsClipFrame(previous) && !acceptsClipFrame(cleanedNext);
  return layers.map((entry) => {
    if (entry.id === previous.id) return cleanedNext;
    if (lostFrame && entry.clipTo === previous.id) {
      const { clipTo: _removed, ...rest } = entry;
      return rest;
    }
    return entry;
  });
}

/** Lista los marcos disponibles en el documento donde `item` puede recortarse sin crear ciclos. */
export function clipFrameCandidates(item: LayerData, layers: readonly LayerData[]): LayerData[] {
  if (!canClipLayer(item)) return [];
  const map = new Map(layers.map((entry) => [entry.id, entry]));
  return layers.filter((candidate) =>
    candidate.id !== item.id
    && acceptsClipFrame(candidate)
    && !createsClipCycle(item.id, candidate.id, map),
  );
}

/**
 * Calcula la caja visible efectiva de una capa en el anuncio, recortándola a la caja de su marco `clipTo`
 * (y de marcos encadenados si existieran) para evitar falsos avisos de cobertura fuera de la viñeta.
 */
export function effectiveLayerBounds(item: LayerData, layers: ReadonlyMap<string, LayerData>): Bounds {
  let box = layerBounds(item);
  const visited = new Set<string>([item.id]);
  let cursor = item.clipTo;
  while (cursor && !visited.has(cursor)) {
    visited.add(cursor);
    const frame = layers.get(cursor);
    if (!frame || !acceptsClipFrame(frame)) break;
    const frameBox = layerBounds(frame);
    const left = Math.max(box.x, frameBox.x);
    const top = Math.max(box.y, frameBox.y);
    const right = Math.min(box.x + box.width, frameBox.x + frameBox.width);
    const bottom = Math.min(box.y + box.height, frameBox.y + frameBox.height);
    box = {
      x: left,
      y: top,
      width: Math.max(0, right - left),
      height: Math.max(0, bottom - top),
    };
    cursor = frame.clipTo;
  }
  return box;
}
