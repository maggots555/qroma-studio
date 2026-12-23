import { withRenderer } from "./qroma-render.mjs";

/**
 * Analiza una o más imágenes locales en el mismo dibujante de Chromium sin crear recetas ni carpetas de salida.
 * Devuelve dimensiones naturales, relación de aspecto, orientación, fondo, encuadre sugerido, silueta opaca
 * (si hay transparencia), colores dominantes y, con `includePreview: true`, una hoja de contacto PNG etiquetada.
 */
export async function inspectLocalImages(images, { includePreview = false } = {}) {
  if (!Array.isArray(images) || images.length === 0) {
    throw Error("Indica al menos una imagen local para inspeccionar.");
  }
  return withRenderer((page, entry, { imageSources }) => page.evaluate(
    async ({ entry, imageSources, includePreview }) =>
      (await import(entry)).inspectAgentImages(imageSources, includePreview),
    { entry, imageSources, includePreview },
  ), { images });
}
