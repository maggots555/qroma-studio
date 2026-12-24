import type { Bounds } from "./layerLayout";
import type { LayerData } from "./model";
import { photoVisibleBounds, type NormalizedOpaqueBounds } from "./opaqueBounds";

/**
 * Utilidades puras para que `anchor` use la silueta visible real (`opaqueBounds`) de los recortes
 * transparentes al colocar cintas, sellos o adornos con `place: "edge"` o `place: "outside"`.
 *
 * Evita que el aire transparente de un PNG (como una hoja rasgada o una cinta kraft) desplace
 * visualmente el borde de anclaje. Comparte la misma proyección geométrica que `PhotoArtwork`.
 */

/** Datos mínimos cacheados de una foto para proyectar su silueta visible durante `anchor`. */
export type AnchorPhotoOpaqueInfo = {
  width: number;
  height: number;
  opaqueBounds?: NormalizedOpaqueBounds;
};

/** Mapa indexado por clave de foto (`assetId` o `assetId|maskId`) con sus límites opacos. */
export type AnchorOpaqueMap = ReadonlyMap<string, AnchorPhotoOpaqueInfo>;

/** Construye la clave de caché idéntica a `photoOpaqueKey` sin importar módulos de canvas/DOM. */
export function anchorOpaqueKey(assetId: string, maskId: string | null): string {
  return maskId ? `${assetId}|${maskId}` : assetId;
}

/**
 * Devuelve la caja visible real en píxeles del anuncio para una foto transparente presente en `opaqueMap`,
 * o `undefined` cuando la capa no es foto, es opaca o aún no tiene métricas cargadas.
 */
export function anchorPhotoVisibleBox(
  layer: LayerData,
  opaqueMap?: AnchorOpaqueMap,
): Bounds | undefined {
  if (!opaqueMap || layer.kind !== "photo" || !layer.assetId) return undefined;
  const info = opaqueMap.get(anchorOpaqueKey(layer.assetId, layer.maskId));
  if (!info?.opaqueBounds || !(info.width > 0) || !(info.height > 0)) return undefined;
  return photoVisibleBounds(layer, { width: info.width, height: info.height }, info.opaqueBounds) ?? undefined;
}
