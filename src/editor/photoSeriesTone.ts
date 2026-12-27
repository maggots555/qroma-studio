import type { TemplateDocument } from "./model";
import { frameColorLuminance } from "./photoFrameTint";

/**
 * Análisis ligero de coherencia tonal y cromática entre fotografías reales dentro de una serie.
 *
 * Cuando un carrusel mezcla fotos de celular tomadas con distinta luz o balance de blancos
 * (por ejemplo una muy brillante/oscura, una azulada de centro comercial o una demasiado saturada),
 * emite un aviso informativo `PHOTO_TONE_OUTLIER` sugiriendo el acabado unificador más adecuado
 * (`warmFilm`, `pastelInstant` o `editorialMatte`).
 *
 * Excluye recortes transparentes (stickers y garabatos), láminas con fondo oscuro intencional y
 * fotos que ya tienen un acabado `photoFilter` activo para evitar falsos positivos.
 */

/** Diferencia mínima de luminosidad perceptual (`0..1`, gamma `1/2.2`) respecto a la mediana de la serie. */
const minLuminanceDelta = 0.22;
/** Diferencia mínima de calidez `(R - B) / 255` respecto a la mediana de la serie. */
const minWarmthDelta = 0.24;
/** Diferencia mínima de saturación HSV (`0..1`) respecto a la mediana de la serie. */
const minSaturationDelta = 0.34;

/** Aviso informativo cuando una foto real resalta mucho por brillo, calidez o saturación respecto a la serie. */
export type PhotoToneOutlierWarning = {
  code: "PHOTO_TONE_OUTLIER";
  severity: "info";
  layer: string;
  slideIndex: number;
  luminance: number;
  seriesMedianLuminance: number;
  dimension?: "luminance" | "warmth" | "saturation";
  direction: "darker" | "brighter" | "cooler" | "warmer" | "vivid" | "muted";
  recommendedFilter?: "warmFilm" | "pastelInstant" | "editorialMatte";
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

/** Convierte un hex `#rrggbb` a canales RGB normalizados `0..1`. */
function hexToUnitRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.replace("#", "").trim();
  if (!/^[0-9a-f]{6}$/i.test(clean)) return null;
  return {
    r: Number.parseInt(clean.slice(0, 2), 16) / 255,
    g: Number.parseInt(clean.slice(2, 4), 16) / 255,
    b: Number.parseInt(clean.slice(4, 6), 16) / 255,
  };
}

/**
 * Calcula brillo perceptual (`0..1`), calidez `(R - B)` (`-1..1`) y saturación HSV (`0..1`)
 * promedio a partir de los colores dominantes de una foto.
 */
function photoColorStats(hexColors: readonly string[]): { luminance: number; warmth: number; saturation: number } | null {
  if (!hexColors.length) return null;
  let lumSum = 0;
  let warmSum = 0;
  let satSum = 0;
  let count = 0;
  for (const hex of hexColors) {
    const rgb = hexToUnitRgb(hex);
    if (!rgb) continue;
    lumSum += Math.max(0, frameColorLuminance(hex)) ** (1 / 2.2);
    warmSum += rgb.r - rgb.b;
    const max = Math.max(rgb.r, rgb.g, rgb.b);
    const min = Math.min(rgb.r, rgb.g, rgb.b);
    satSum += max > 0 ? (max - min) / max : 0;
    count += 1;
  }
  if (count === 0) return null;
  return {
    luminance: lumSum / count,
    warmth: warmSum / count,
    saturation: satSum / count,
  };
}

/** Determina si la lámina tiene un fondo oscuro intencional (ej. un interludio nocturno). */
function slideHasDarkBackground(doc: Pick<TemplateDocument, "layers">): boolean {
  const bg = doc.layers.find((layer) => layer.visible && layer.kind === "background");
  if (!bg) return false;
  return frameColorLuminance(bg.color) < 0.32;
}

/**
 * Compara brillo perceptual, temperatura (calidez) y saturación de las fotos reales a lo largo
 * de una serie de al menos 3 fotos. Emite a lo sumo un aviso `[info]` por foto con el filtro
 * unificador más conveniente (`warmFilm`, `pastelInstant` o `editorialMatte`).
 */
export function photoSeriesToneWarnings(slides: readonly MeasuredToneSlide[]): PhotoToneOutlierWarning[] {
  const candidates: Array<{
    slideIndex: number;
    layer: string;
    luminance: number;
    warmth: number;
    saturation: number;
    hasFilter: boolean;
    darkSlide: boolean;
  }> = [];

  for (const slide of slides) {
    const darkSlide = slideHasDarkBackground(slide.doc);
    for (const measured of slide.layers) {
      if (measured.kind !== "photo" || measured.opaqueBounds) continue;
      const dominant = measured.photo?.dominantColors;
      if (!dominant?.length) continue;
      const stats = photoColorStats(dominant);
      if (!stats) continue;
      const raw = slide.doc.layers[measured.index];
      const hasFilter = Boolean(raw?.design?.photoFilter && raw.design.photoFilter !== "none");
      candidates.push({
        slideIndex: slide.index,
        layer: measured.name,
        ...stats,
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
  const seriesWarmth = median(referencePool.map((entry) => entry.warmth));
  const seriesSaturation = median(referencePool.map((entry) => entry.saturation));

  const warnings: PhotoToneOutlierWarning[] = [];
  for (const entry of candidates) {
    if (entry.darkSlide || entry.hasFilter) continue;
    const lumDelta = entry.luminance - seriesMedian;
    const warmDelta = entry.warmth - seriesWarmth;
    const satDelta = entry.saturation - seriesSaturation;

    // Evalúa las tres dimensiones normalizadas por su umbral y reporta la desviación más marcada.
    const ranked = [
      { dim: "luminance" as const, ratio: Math.abs(lumDelta) / minLuminanceDelta, delta: lumDelta },
      { dim: "warmth" as const, ratio: Math.abs(warmDelta) / minWarmthDelta, delta: warmDelta },
      { dim: "saturation" as const, ratio: Math.abs(satDelta) / minSaturationDelta, delta: satDelta },
    ]
      .filter((item) => item.ratio >= 1)
      .sort((a, b) => b.ratio - a.ratio);
    const top = ranked[0];
    if (!top) continue;

    if (top.dim === "luminance") {
      const direction = top.delta < 0 ? "darker" : "brighter";
      const recommendedFilter = direction === "darker" ? "pastelInstant" : "editorialMatte";
      warnings.push({
        code: "PHOTO_TONE_OUTLIER",
        severity: "info",
        layer: entry.layer,
        slideIndex: entry.slideIndex,
        luminance: Number(entry.luminance.toFixed(2)),
        seriesMedianLuminance: Number(seriesMedian.toFixed(2)),
        dimension: "luminance",
        direction,
        recommendedFilter,
        hint: `La foto «${entry.layer}» (lámina ${entry.slideIndex}) se ve bastante más ${direction === "darker" ? "oscura" : "brillante"} que el promedio de la serie; prueba el acabado ${recommendedFilter} o ajusta photoBrightness.`,
      });
    } else if (top.dim === "warmth") {
      const direction = top.delta < 0 ? "cooler" : "warmer";
      const recommendedFilter = direction === "cooler" ? "warmFilm" : "pastelInstant";
      warnings.push({
        code: "PHOTO_TONE_OUTLIER",
        severity: "info",
        layer: entry.layer,
        slideIndex: entry.slideIndex,
        luminance: Number(entry.luminance.toFixed(2)),
        seriesMedianLuminance: Number(seriesMedian.toFixed(2)),
        dimension: "warmth",
        direction,
        recommendedFilter,
        hint: `La foto «${entry.layer}» (lámina ${entry.slideIndex}) tiene un balance bastante más ${direction === "cooler" ? "frío/azulado" : "cálido"} que el resto de la serie; prueba ${recommendedFilter} para unificar el álbum.`,
      });
    } else {
      const direction = top.delta > 0 ? "vivid" : "muted";
      const recommendedFilter = direction === "vivid" ? "editorialMatte" : "warmFilm";
      warnings.push({
        code: "PHOTO_TONE_OUTLIER",
        severity: "info",
        layer: entry.layer,
        slideIndex: entry.slideIndex,
        luminance: Number(entry.luminance.toFixed(2)),
        seriesMedianLuminance: Number(seriesMedian.toFixed(2)),
        dimension: "saturation",
        direction,
        recommendedFilter,
        hint: `La foto «${entry.layer}» (lámina ${entry.slideIndex}) se ve bastante más ${direction === "vivid" ? "saturada" : "apagada"} que el resto de la serie; prueba ${recommendedFilter} para armonizarla.`,
      });
    }
  }
  return warnings;
}
