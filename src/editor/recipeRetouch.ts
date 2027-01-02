import { uid, type LayerData } from "./model";
import {
  clearLightBackground,
  paintMask,
  prepareRetouch,
  removeComplexBackground,
} from "./photoRetouch";
import { retouchActionSchema, type RetouchAction } from "./recipeRetouchSchema";
import { toBlob } from "./Scene";
import { assets } from "./storage";

export { retouchActionSchema };
export type { RetouchAction };

/**
 * Ejecuta una secuencia de acciones de retoque sobre una capa de foto usando exactamente
 * los mismos cálculos que el diálogo interactivo y guarda la máscara PNG resultante.
 * Acepta opcionalmente `signal` (para cancelar `remove-bg` desde BYOK/MCP) y `trackMasks`
 * (para que una medición temporal pueda eliminar sus máscaras de IndexedDB al terminar).
 */
export async function retouchLayerWithActions(
  item: LayerData,
  actions: readonly RetouchAction[],
  verifyAsset: (assetId: string) => void,
  options?: { signal?: AbortSignal; trackMasks?: Set<string> },
): Promise<void> {
  if (item.kind !== "photo" || !item.assetId) {
    throw Error("El retoque requiere una foto con imagen.");
  }
  options?.signal?.throwIfAborted();
  verifyAsset(item.assetId);
  const work = await prepareRetouch(item.assetId, item.maskId);
  const { width, height } = work.mask.canvas;

  for (const action of actions) {
    options?.signal?.throwIfAborted();
    if (action.op === "clear-light") {
      clearLightBackground(work, action.tolerance);
    } else if (action.op === "remove-bg") {
      await removeComplexBackground(work, { quality: action.quality ?? "auto", signal: options?.signal });
    } else {
      // Los puntos de la receta son proporciones (0..1) de la foto original; el pincel trabaja en píxeles de la máscara.
      const points = action.points.map(({ x, y }) => ({ x: x * width, y: y * height }));
      for (const [index, point] of points.entries()) {
        paintMask(work.mask, action.mode, action.diameter, point, points[index - 1]);
      }
    }
  }

  options?.signal?.throwIfAborted();
  const maskId = uid();
  await assets.put(maskId, await toBlob(work.mask.canvas));
  options?.trackMasks?.add(maskId);
  item.maskId = maskId;
}
