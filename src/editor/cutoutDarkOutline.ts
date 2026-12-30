/**
 * Detección pura de contorno exterior oscuro en recortes transparentes (como garabatos e ilustraciones
 * con trazo negro sobre fondo alfa).
 *
 * Lo usa `describePhoto` en `assetCard.ts` para enriquecer las fichas de `qroma_catalogo` y de
 * `inspectAgentImages` con `darkOutline: true` y el consejo práctico de añadir `photoStickerWidth`
 * claro (8–12 px) al colocar el recorte sobre fondos oscuros.
 */

export type RgbaSample = {
  data: Uint8ClampedArray;
  width: number;
  height: number;
};

// Umbrales sobre píxeles ya submuestreados (hasta 160 px de lado).
const transparentAlphaThreshold = 20;
const solidOutlineAlphaThreshold = 180;
const darkOutlineLumaThreshold = 72;
const minOutlinePixels = 16;
const darkOutlineShareThreshold = 0.45;

/** Consejo práctico agregado a la ficha de recortes transparentes con contorno oscuro. */
export const darkOutlineStickerNote =
  "Trazo exterior oscuro: sobre fondos oscuros añade design.photoStickerWidth (8–12 px) con photoStickerColor claro (p. ej. #f8f4ec) o coloca una tarjeta clara detrás.";

/** Valores recomendados para el atajo de borde sticker claro en el Inspector y en recetas. */
export const darkBgStickerPreset = {
  photoStickerWidth: 10,
  photoStickerColor: "#f8f4ec",
} as const;

/**
 * Comprueba si un recorte transparente tiene un perímetro predominantemente oscuro.
 * Inspecciona píxeles sólidos (`alpha >= 180`) adyacentes al borde transparente (radio 1–2 px)
 * para ignorar el relleno interior (p. ej. cuerpo crema del garabato) y medir solo el contorno real.
 */
export function hasDarkSilhouetteOutline(sample: RgbaSample): boolean {
  const { data, width, height } = sample;
  if (width < 4 || height < 4) return false;

  const alphaAt = (x: number, y: number): number => {
    if (x < 0 || y < 0 || x >= width || y >= height) return 0;
    return data[(y * width + x) * 4 + 3] ?? 0;
  };

  let outlineCount = 0;
  let darkOutlineCount = 0;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const a = data[idx + 3] ?? 0;
      if (a < solidOutlineAlphaThreshold) continue;

      // Comprueba si el píxel toca aire transparente en un radio de 1 a 2 píxeles (perímetro real).
      const touchesTransparency =
        alphaAt(x - 1, y) < transparentAlphaThreshold ||
        alphaAt(x + 1, y) < transparentAlphaThreshold ||
        alphaAt(x, y - 1) < transparentAlphaThreshold ||
        alphaAt(x, y + 1) < transparentAlphaThreshold ||
        alphaAt(x - 2, y) < transparentAlphaThreshold ||
        alphaAt(x + 2, y) < transparentAlphaThreshold ||
        alphaAt(x, y - 2) < transparentAlphaThreshold ||
        alphaAt(x, y + 2) < transparentAlphaThreshold;
      if (!touchesTransparency) continue;

      outlineCount += 1;
      const r = data[idx] ?? 0;
      const g = data[idx + 1] ?? 0;
      const b = data[idx + 2] ?? 0;
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (luma <= darkOutlineLumaThreshold) {
        darkOutlineCount += 1;
      }
    }
  }

  return outlineCount >= minOutlinePixels && darkOutlineCount / outlineCount >= darkOutlineShareThreshold;
}

/**
 * Combina la nota base de la ficha con el consejo de contorno sticker cuando el recorte
 * transparente presenta trazo exterior oscuro, devolviendo la bandera y nota definitivas.
 */
export function applyDarkOutlineCardNote(
  background: "dark" | "light" | "transparent" | "mixed",
  baseNote: string,
  sample: RgbaSample,
): { darkOutline?: true; note: string } {
  if (background !== "transparent" || !hasDarkSilhouetteOutline(sample)) {
    return { note: baseNote };
  }
  return {
    darkOutline: true,
    note: `${baseNote} ${darkOutlineStickerNote}`,
  };
}
