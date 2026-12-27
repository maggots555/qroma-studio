import type { TemplateDocument } from "./model";
import { frameColorLuminance } from "./photoFrameTint";

/**
 * Análisis ligero de coherencia tonal entre fotografías reales dentro de una serie.
 *
 * Cuando un carrusel mezcla fotos de celular tomadas con distinta luz (por ejemplo una muy
 * brillante y otra bastante oscura), emite un aviso informativo `PHOTO_TONE_OUTLIER` sugiriendo
 * un acabado unificador suave (`warmFilm`, `pastelInstant` o `editorialMatte`).
 *
 * Excluye recortes transparentes (stickers y garabatos), láminas con fondo oscuro intencional y
 * fotos que ya tienen un acabado `photoFilter` activo para evitar falsos positivos.
 */

/** Diferencia mínima de luminosidad perceptual (`0..1`, gamma `1/2.2`) respecto a la mediana de la serie. */
const minLuminanceDelta = 0.22;

/** Aviso informativo cuando una foto real resalta mucho por brillo/oscuridad respecto al resto de la serie. */
export type PhotoToneOutlierWarning = {
  code: "PHOTO_TONE_OUTLIER";
  severity: "info";
  layer: string;
  slideIndex: number;
  luminance: number;
  seriesMedianLuminance: number;
  direction: "darker" | "brighter";
  hint: string;
};

/** Entrada mínima de una lámina ya medida para evaluar coherencia tonal. */
export type MeasuredToneSlide = {
  index: number;
  doc: Pick<TemplateDocument, "layers">;
  layers: readonly {
    index: number;
    name: string;
    kind: string;
    opaqueBounds?: unknown;
    photo?: { dominantColors?: string[] };
  }[];
};

/** Devuelve la mediana de una lista numérica no vacía. */
function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Calcula la luminosidad perceptual promedio (`0..1`) de los colores dominantes de una foto.
 * Convierte la luminancia lineal a una curva gamma `1/2.2` para acercarse a cómo el ojo humano
 * percibe el brillo de una fotografía real (en lineal, casi todas las fotos se amontonan en `0.12..0.38`).
 */
function averageLuminance(hexColors: readonly string[]): number | null {
  if (!hexColors.length) return null;
  const sum = hexColors.reduce((acc, hex) => acc + Math.max(0, frameColorLuminance(hex)) ** (1 / 2.2), 0);
  return sum / hexColors.length;
}

/** Determina si la lámina tiene un fondo oscuro intencional (ej. un interludio nocturno). */
function slideHasDarkBackground(doc: Pick<TemplateDocument, "layers">): boolean {
  const bg = doc.layers.find((layer) => layer.visible && layer.kind === "background");
  if (!bg) return false;
  return frameColorLuminance(bg.color) < 0.32;
}

/**
 * Compara la luminancia promedio de las fotos reales (no recortes transparentes) a lo largo de
 * una serie de al menos 3 fotos. Devuelve avisos `[info]` cuando alguna foto difiere marcadamente
 * y no tiene aún un filtro unificador ni vive sobre una lámina oscura intencional.
 */
export function photoSeriesToneWarnings(slides: readonly MeasuredToneSlide[]): PhotoToneOutlierWarning[] {
  const candidates: Array<{
    slideIndex: number;
    layer: string;
    luminance: number;
    hasFilter: boolean;
    darkSlide: boolean;
  }> = [];

  for (const slide of slides) {
    const darkSlide = slideHasDarkBackground(slide.doc);
    for (const measured of slide.layers) {
      if (measured.kind !== "photo" || measured.opaqueBounds) continue;
      const dominant = measured.photo?.dominantColors;
      if (!dominant?.length) continue;
      const lum = averageLuminance(dominant);
      if (lum === null) continue;
      const raw = slide.doc.layers[measured.index];
      const hasFilter = Boolean(raw?.design?.photoFilter && raw.design.photoFilter !== "none");
      candidates.push({
        slideIndex: slide.index,
        layer: measured.name,
        luminance: lum,
        hasFilter,
        darkSlide,
      });
    }
  }

  if (candidates.length < 3) return [];
  // Calcula la mediana sobre fotos en láminas claras para que un interludio nocturno no sesgue el álbum.
  const referencePool = candidates.filter((entry) => !entry.darkSlide);
  if (referencePool.length < 3) return [];
  const seriesMedian = median(referencePool.map((entry) => entry.luminance));

  const warnings: PhotoToneOutlierWarning[] = [];
  for (const entry of candidates) {
    if (entry.darkSlide || entry.hasFilter) continue;
    const delta = entry.luminance - seriesMedian;
    if (Math.abs(delta) < minLuminanceDelta) continue;
    const direction = delta < 0 ? "darker" : "brighter";
    warnings.push({
      code: "PHOTO_TONE_OUTLIER",
      severity: "info",
      layer: entry.layer,
      slideIndex: entry.slideIndex,
      luminance: Number(entry.luminance.toFixed(2)),
      seriesMedianLuminance: Number(seriesMedian.toFixed(2)),
      direction,
      hint: `La foto «${entry.layer}» (lámina ${entry.slideIndex}) se ve bastante más ${direction === "darker" ? "oscura" : "brillante"} que el promedio de la serie; considera un acabado unificador (warmFilm, pastelInstant o editorialMatte) o ajustar photoBrightness.`,
    });
  }
  return warnings;
}
