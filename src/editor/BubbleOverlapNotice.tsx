import { useEffect, useState } from "react";
import { photoOpaqueKey, photoOpaqueMetrics } from "./assetCard";
import { bubbleOverlapWarnings, planBubbleSeparate, type BubbleOverlapWarning, type MeasuredBubbleOverlapLayer } from "./bubbleOverlapWarning";
import { effectiveLayerBounds } from "./layerClip";
import { layerBounds } from "./layerLayout";
import type { LayerData } from "./model";
import { photoVisibleBounds } from "./opaqueBounds";
import { layerContentBounds } from "./shapeContentBox";

/**
 * Muestra un aviso en el inspector cuando la cola o el cuerpo del globo seleccionado invade la silueta
 * visible (`opaqueBounds`) de un garabato o recorte transparente, y ofrece un botón para separarlo
 * junto con su texto interior en un solo paso del historial.
 */
export function BubbleOverlapNotice({
  item,
  layers,
  change,
  patchLayers,
}: {
  item: LayerData;
  layers?: readonly LayerData[];
  change: (patch: Partial<LayerData>) => void;
  patchLayers?: (updates: ReadonlyArray<{ id: string; patch: Partial<LayerData> }>) => void;
}) {
  const [warning, setWarning] = useState<BubbleOverlapWarning | null>(null);
  const bg = layers?.find((entry) => entry.kind === "background");
  const canvasWidth = bg?.width ?? 1080;
  const canvasHeight = bg?.height ?? 1080;

  useEffect(() => {
    if (!layers?.length) {
      setWarning(null);
      return;
    }
    const photoTargets = layers.flatMap((entry) =>
      entry.visible && entry.opacity > 0 && entry.kind === "photo" && entry.assetId
        ? [{ assetId: entry.assetId, maskId: entry.maskId }]
        : [],
    );
    if (!photoTargets.length) {
      setWarning(null);
      return;
    }
    let active = true;
    // Reutiliza la caché de photoOpaqueMetrics para leer las siluetas recortadas sin volver a decodificar en cada clic.
    void photoOpaqueMetrics(photoTargets).then((metrics) => {
      if (!active) return;
      const frames = new Map(layers.map((entry) => [entry.id, entry]));
      const measured: MeasuredBubbleOverlapLayer[] = [];
      for (const [index, entry] of layers.entries()) {
        if (!entry.visible || entry.opacity === 0) continue;
        const bounds = entry.clipTo ? effectiveLayerBounds(entry, frames) : layerBounds(entry);
        const contentBox = layerContentBounds(entry) ?? undefined;
        const info = entry.kind === "photo" && entry.assetId
          ? metrics.get(photoOpaqueKey(entry.assetId, entry.maskId))
          : undefined;
        const opaqueBounds = info?.opaqueBounds
          ? (photoVisibleBounds(entry, info, info.opaqueBounds, entry.clipTo ? bounds : null) ?? undefined)
          : undefined;
        measured.push({ index, name: entry.name, kind: entry.kind, bounds, contentBox, opaqueBounds });
      }
      const bubbleIndex = layers.findIndex((entry) => entry.id === item.id);
      const found = bubbleOverlapWarnings({ width: canvasWidth, height: canvasHeight, layers: [...layers] }, measured)
        .find((entry) => entry.index === bubbleIndex) ?? null;
      setWarning(found);
    }).catch(() => {
      if (active) setWarning(null);
    });
    return () => { active = false; };
  }, [item, layers, canvasWidth, canvasHeight]);

  if (!warning || !layers) return null;
  const plan = planBubbleSeparate(item, layers, warning);
  const partLabel = warning.part === "tail" ? "La cola" : "El cuerpo del globo";
  const depthPx = Math.min(warning.overlapPx.width, warning.overlapPx.height);

  /** Aplica el desplazamiento sugerido al globo y a su texto interior en una sola edición atómica. */
  function separateBubble() {
    if (plan.disabled || !plan.updates.length) return;
    if (patchLayers && plan.updates.length > 1) {
      patchLayers(plan.updates);
      return;
    }
    change(plan.updates[0].patch);
  }

  return (
    <>
      <button type="button" className="full" disabled={plan.disabled} onClick={separateBubble}>
        Separar globo
      </button>
      <small>
        {partLabel} roza «{warning.target}» ({depthPx} px).{" "}
        {plan.includesInnerText
          ? "Mueve el globo junto con su texto interior para dejar aire libre."
          : "Desplaza el globo para despegarlo de la silueta."}
      </small>
    </>
  );
}
