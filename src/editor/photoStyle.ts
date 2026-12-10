import type { LayerData } from "./model";

/**
 * Acabados de color que una foto puede guardar en `design.photoFilter`.
 * "none" (o ausente) conserva los colores originales de la imagen.
 */
export const photoFilters = ["none", "bw", "warm", "cool", "contrast"] as const;
export type PhotoFilter = (typeof photoFilters)[number];

/** Etiquetas visibles para el selector de acabado fotográfico en el inspector. */
export const photoFilterLabels: Record<PhotoFilter, string> = {
  none: "Original",
  bw: "Blanco y negro",
  warm: "Cálido",
  cool: "Frío",
  contrast: "Alto contraste",
};

/** Rango de opacidad del velo de color sobre la foto, de 0 (apagado) a 1 (opaco). */
export const photoOverlayLimits = { min: 0, max: 1 } as const;

/** Color inicial del velo cuando la persona sube la opacidad por primera vez. */
export const defaultPhotoOverlayColor = "#0f172a";

/** Indica si la capa acepta ajustes de velo de color y acabado fotográfico. */
export function acceptsPhotoStyle(item: Pick<LayerData, "kind">) {
  return item.kind === "photo";
}

/**
 * Arma la cadena CSS `ctx.filter` combinando la mejora rápida (`enhanced`) y el acabado elegido.
 * Devuelve cadena vacía cuando no hay ningún ajuste activo para evitar crear un lienzo auxiliar innecesario.
 */
export function photoCanvasFilter(enhanced: boolean, filter?: PhotoFilter): string {
  const parts: string[] = [];
  if (enhanced) parts.push("contrast(1.12) saturate(1.12)");
  if (filter === "bw") parts.push("grayscale(1) contrast(1.08)");
  else if (filter === "warm") parts.push("sepia(0.28) saturate(1.22) brightness(1.03)");
  else if (filter === "cool") parts.push("saturate(0.88) hue-rotate(12deg) brightness(1.02)");
  else if (filter === "contrast") parts.push("contrast(1.32) saturate(1.16)");
  return parts.join(" ");
}

/**
 * Devuelve el color y la opacidad del velo sobre la foto cuando está activo, o null si está apagado.
 * El velo se pinta dentro del mismo marco recortado de la foto para dar contraste al texto que va encima.
 */
export function photoOverlayProps(item: Pick<LayerData, "kind" | "design">) {
  const opacity = item.design?.photoOverlayOpacity ?? 0;
  if (!acceptsPhotoStyle(item) || !(opacity > 0)) return null;
  return {
    fill: item.design?.photoOverlayColor ?? defaultPhotoOverlayColor,
    opacity,
  };
}
