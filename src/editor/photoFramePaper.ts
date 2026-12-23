import type { z } from "zod";
import { photoFrames } from "./designs";
import type { LayerData } from "./model";
import { isDecorativePhotoFrame } from "./photoDecorativeFrames";

/**
 * Fondo de papel opcional (`design.trackColor`) para marcos fotográficos recortados.
 *
 * Permite que un recorte PNG transparente (como flores, comida o productos) muestre claramente
 * la silueta del marco —estampilla postal `photoStamp`, papel rasgado `photoTorn`, mancha
 * `photoBlob`, arco `photoArch`, círculo, óvalo o esquinas— sin necesidad de crear una capa
 * de relleno extra detrás de la foto.
 *
 * `photoPolaroid` y `photoFilm` se excluyen porque ya pintan su propio soporte físico.
 */

/** Color de papel sugerido al activar el fondo en el inspector (crema cálido editorial). */
export const defaultPhotoFramePaperColor = "#f6f1e7";

/** Comprueba si una capa fotográfica usa un marco geométrico compatible con fondo de papel. */
export function acceptsPhotoFramePaper(item: Pick<LayerData, "kind" | "style">): boolean {
  if (item.kind !== "photo" || item.style === "plain") return false;
  if (isDecorativePhotoFrame(item.style)) return false;
  return photoFrames.some(({ id }) => id === item.style);
}

/** Devuelve el color hex de fondo de papel efectivo cuando la capa lo tiene configurado, o `null`. */
export function photoFramePaperColor(item: Pick<LayerData, "kind" | "style" | "design">): string | null {
  if (!acceptsPhotoFramePaper(item)) return null;
  return item.design?.trackColor ?? null;
}

/**
 * Valida dentro de `documentSchema` que `design.trackColor` en una capa `photo` solo se guarde
 * sobre un marco recortado compatible (excluye `plain`, `photoPolaroid` y `photoFilm`).
 */
export function validatePhotoFramePaper(
  item: LayerData,
  index: number,
  ctx: z.RefinementCtx,
) {
  if (item.kind !== "photo" || item.design?.trackColor === undefined) return;
  if (!acceptsPhotoFramePaper(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "trackColor"],
      message: "Usa trackColor como fondo de papel solo en marcos fotográficos recortados (no en plain, photoPolaroid ni photoFilm)",
    });
  }
}
