import type { z } from "zod";
import { photoFrames } from "./designs";
import type { LayerData } from "./model";
import { isDecorativePhotoFrame } from "./photoDecorativeFrames";

/**
 * Fondo de papel o color de soporte (`design.trackColor`) para marcos fotográficos recortados y decorativos.
 *
 * Permite que un recorte PNG transparente (como flores, comida o productos) muestre claramente
 * la silueta del marco —estampilla postal `photoStamp`, papel rasgado `photoTorn`, mancha
 * `photoBlob`, arco `photoArch`, círculo, óvalo o esquinas— y también permite teñir el papel de
 * `photoPolaroid` o el celuloide de `photoFilm` con degradado táctil automático.
 */

/** Color de papel sugerido al activar el fondo en marcos geométricos (crema cálido editorial). */
export const defaultPhotoFramePaperColor = "#f6f1e7";

/** Color inicial coherente al activar el tintado de `photoPolaroid` o `photoFilm`. */
export function defaultColorForPhotoFrame(style: LayerData["style"]): string {
  if (style === "photoFilm") return "#18181d";
  if (style === "photoPolaroid") return "#f7f3ea";
  return defaultPhotoFramePaperColor;
}

/** Comprueba si una capa fotográfica usa un marco compatible con color de papel o soporte (`design.trackColor`). */
export function acceptsPhotoFramePaper(item: Pick<LayerData, "kind" | "style">): boolean {
  if (item.kind !== "photo" || item.style === "plain") return false;
  return isDecorativePhotoFrame(item.style) || photoFrames.some(({ id }) => id === item.style);
}

/** Devuelve el color hex de fondo de papel efectivo cuando la capa lo tiene configurado, o `null`. */
export function photoFramePaperColor(item: Pick<LayerData, "kind" | "style" | "design">): string | null {
  if (!acceptsPhotoFramePaper(item)) return null;
  return item.design?.trackColor ?? null;
}

/** Color de fondo de ventana sugerido para contrastar recortes transparentes dentro de `photoPolaroid` o `photoFilm`. */
export const defaultPhotoWindowColor = "#f6f1e7";

/** Comprueba si una capa fotográfica admite color independiente para la ventana interior (`design.photoWindowColor`). */
export function acceptsPhotoWindowColor(item: Pick<LayerData, "kind" | "style">): boolean {
  return item.kind === "photo" && isDecorativePhotoFrame(item.style);
}

/** Devuelve el color hex de ventana interior configurado en `photoPolaroid`/`photoFilm`, o `null`. */
export function photoWindowColor(item: Pick<LayerData, "kind" | "style" | "design">): string | null {
  if (!acceptsPhotoWindowColor(item)) return null;
  return item.design?.photoWindowColor ?? null;
}

/**
 * Valida dentro de `documentSchema` que `design.trackColor` en una capa `photo` solo se guarde
 * sobre un marco recortado o decorativo compatible (excluye `plain`), y que `design.photoWindowColor`
 * solo se use en marcos decorativos con ventana interior (`photoPolaroid` o `photoFilm`).
 */
export function validatePhotoFramePaper(
  item: LayerData,
  index: number,
  ctx: z.RefinementCtx,
) {
  if (item.design?.photoWindowColor !== undefined && !acceptsPhotoWindowColor(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "photoWindowColor"],
      message: "Usa photoWindowColor solo en fotos con marco photoPolaroid o photoFilm",
    });
  }
  if (item.kind !== "photo" || item.design?.trackColor === undefined) return;
  if (!acceptsPhotoFramePaper(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "trackColor"],
      message: "Usa trackColor como color de papel o marco solo en marcos fotográficos (no en plain)",
    });
  }
}
