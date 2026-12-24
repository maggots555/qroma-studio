import { anchorOpaqueKey, type AnchorOpaqueMap, type AnchorPhotoOpaqueInfo } from "./anchorBounds";
import { photoOpaqueMetrics } from "./assetCard";
import type { AnchorPlace } from "./layerLayout";
import type { LayerData } from "./model";

/**
 * Carga las dimensiones y límites visibles (`opaqueBounds`) de las fotos involucradas en un anclaje
 * para reutilizar exactamente el mismo motor de medición en el editor (`AnchorFields`), recetas y MCP.
 * Con `place: "inside"` no hace falta porque el anclaje interior usa `contentBox`.
 */
export async function loadAnchorOpaqueMap(
  layers: readonly LayerData[],
  place: AnchorPlace = "outside",
): Promise<AnchorOpaqueMap | undefined> {
  if (place === "inside") return undefined;
  const targets = layers
    .filter((layer): layer is LayerData & { assetId: string } => layer.kind === "photo" && Boolean(layer.assetId))
    .map((layer) => ({ assetId: layer.assetId, maskId: layer.maskId }));
  if (!targets.length) return undefined;
  const metrics = await photoOpaqueMetrics(targets);
  if (!metrics.size) return undefined;
  // Normaliza las claves con la función pura compartida por `anchorBounds.ts`.
  const normalized = new Map<string, AnchorPhotoOpaqueInfo>();
  for (const target of targets) {
    const key = anchorOpaqueKey(target.assetId, target.maskId);
    const info = metrics.get(key);
    if (info?.opaqueBounds) normalized.set(key, info);
  }
  return normalized.size ? normalized : undefined;
}
