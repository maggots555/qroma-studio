import type { LayerData } from "./model";

/**
 * Reasigna todas las referencias a imágenes de una capa (`assetId`, `maskId` y `design.qrLogoAssetId`)
 * según un mapa de claves nuevas al importar, preparar o abrir archivos `.qroma`.
 */
export function remapLayerAssetRefs(
  item: LayerData,
  mapping: ReadonlyMap<string, string>,
): LayerData {
  const nextAsset = item.assetId ? mapping.get(item.assetId) ?? item.assetId : null;
  const nextMask = item.maskId ? mapping.get(item.maskId) ?? item.maskId : null;
  const qrLogo = item.design?.qrLogoAssetId;
  const nextQrLogo = qrLogo ? mapping.get(qrLogo) ?? qrLogo : undefined;
  const designChanged = nextQrLogo !== qrLogo;
  return {
    ...item,
    assetId: nextAsset,
    maskId: nextMask,
    ...(designChanged && item.design ? { design: { ...item.design, qrLogoAssetId: nextQrLogo } } : {}),
  };
}
