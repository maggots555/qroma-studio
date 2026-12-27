import type { Bounds } from "./layerLayout";
import type { TemplateDocument } from "./model";
import { photoSeriesToneWarnings, type PhotoToneOutlierWarning } from "./photoSeriesTone";

/**
 * Director de arte puro para series y carruseles (`SERIES_LAYOUT_REPEAT`, `severity: "info"`).
 *
 * Vigila el ritmo visual a lo largo de una serie: cuando tres o más láminas consecutivas repiten
 * exactamente el mismo marco fotográfico principal y la misma posición horizontal (`left`, `center`
 * o `right`), avisa de forma informativa sugiriendo alternar con otros marcos compatibles.
 *
 * También centraliza `seriesArtDirectionWarnings(...)` reuniendo coherencia tonal (`PHOTO_TONE_OUTLIER`)
 * y variedad de ritmo (`SERIES_LAYOUT_REPEAT`) para mantener `agentRender.ts` compacto.
 */

/** Posición horizontal simplificada de la foto principal dentro de una lámina. */
export type HorizontalLayoutSlot = "left" | "center" | "right";

/** Mínimo de láminas consecutivas con la misma firma visual antes de sugerir variación. */
const minRepeatedRun = 3;

/** Alternativas de marco sugeridas según la familia para romper la monotonía visual. */
const alternativeFrames: Record<string, string[]> = {
  photoPolaroid: ["photoArch", "photoOval", "photoFilm", "photoRounded"],
  photoFilm: ["photoPolaroid", "photoRounded", "photoStamp", "photoArch"],
  photoArch: ["photoPolaroid", "photoOval", "photoRounded", "photoStamp"],
  photoOval: ["photoArch", "photoPolaroid", "photoRounded", "photoFilm"],
  photoRounded: ["photoPolaroid", "photoArch", "photoOval", "photoFilm"],
  photoStamp: ["photoPolaroid", "photoArch", "photoOval", "photoRounded"],
  plain: ["photoPolaroid", "photoRounded", "photoArch", "photoFilm"],
};

/** Aviso informativo cuando varias láminas seguidas repiten exactamente el mismo marco y alineación. */
export type SeriesLayoutRepeatWarning = {
  code: "SERIES_LAYOUT_REPEAT";
  severity: "info";
  slides: number[];
  style: string;
  slot: HorizontalLayoutSlot;
  suggestedStyles: string[];
  hint: string;
};

/** Vista mínima de una lámina ya medida que consumen los detectores de dirección de arte. */
export type MeasuredArtDirectionSlide = {
  index: number;
  doc: Pick<TemplateDocument, "width" | "height" | "layers">;
  layers: readonly {
    index: number;
    name: string;
    kind: string;
    bounds: Bounds;
    opaqueBounds?: unknown;
    photo?: { dominantColors?: string[] };
  }[];
};

/** Clasifica el centro horizontal de la foto principal respecto al ancho del lienzo. */
function horizontalSlot(box: Bounds, canvasWidth: number): HorizontalLayoutSlot {
  const safeW = Math.max(1, canvasWidth);
  const ratio = (box.x + box.width / 2) / safeW;
  if (ratio < 0.4) return "left";
  if (ratio > 0.6) return "right";
  return "center";
}

/** Obtiene la firma visual de la fotografía real más grande de una lámina (ignora recortes transparentes). */
function primaryPhotoSignature(slide: MeasuredArtDirectionSlide): { style: string; slot: HorizontalLayoutSlot } | null {
  let bestArea = 0;
  let bestStyle: string | null = null;
  let bestBounds: Bounds | null = null;

  for (const measured of slide.layers) {
    if (measured.kind !== "photo" || measured.opaqueBounds) continue;
    const raw = slide.doc.layers[measured.index];
    if (!raw || !raw.visible) continue;
    const area = measured.bounds.width * measured.bounds.height;
    if (area > bestArea) {
      bestArea = area;
      bestStyle = raw.style;
      bestBounds = measured.bounds;
    }
  }
  if (!bestStyle || !bestBounds) return null;
  return { style: bestStyle, slot: horizontalSlot(bestBounds, slide.doc.width) };
}

/**
 * Detecta rachas de 3 o más láminas consecutivas que repiten el mismo marco fotográfico principal
 * y la misma posición horizontal (`left`, `center`, `right`).
 */
export function seriesLayoutRhythmWarnings(
  slides: readonly MeasuredArtDirectionSlide[],
): SeriesLayoutRepeatWarning[] {
  if (slides.length < minRepeatedRun) return [];
  const warnings: SeriesLayoutRepeatWarning[] = [];

  let runKey: string | null = null;
  let runStyle = "";
  let runSlot: HorizontalLayoutSlot = "center";
  let runSlides: number[] = [];

  /** Cierra la racha actual y emite aviso si alcanzó el mínimo de repeticiones. */
  const flush = () => {
    if (runSlides.length >= minRepeatedRun && runKey !== null) {
      const suggestedStyles = alternativeFrames[runStyle] ?? ["photoPolaroid", "photoArch", "photoOval", "photoFilm"];
      const slotLabel = runSlot === "left" ? "a la izquierda" : runSlot === "right" ? "a la derecha" : "al centro";
      warnings.push({
        code: "SERIES_LAYOUT_REPEAT",
        severity: "info",
        slides: [...runSlides],
        style: runStyle,
        slot: runSlot,
        suggestedStyles,
        hint: `Las láminas ${runSlides.join(", ")} repiten «${runStyle}» ${slotLabel}; alterna con ${suggestedStyles.slice(0, 2).join(" o ")} o cambia de lado para darle mejor ritmo al carrusel.`,
      });
    }
  };

  for (const slide of slides) {
    const sig = primaryPhotoSignature(slide);
    if (!sig) {
      flush();
      runKey = null;
      runSlides = [];
      continue;
    }
    const key = `${sig.style}:${sig.slot}`;
    if (key === runKey) {
      runSlides.push(slide.index);
    } else {
      flush();
      runKey = key;
      runStyle = sig.style;
      runSlot = sig.slot;
      runSlides = [slide.index];
    }
  }
  flush();
  return warnings;
}

/**
 * Ejecuta ambos detectores de dirección de arte de serie (`PHOTO_TONE_OUTLIER` y `SERIES_LAYOUT_REPEAT`)
 * en una sola llamada para mantener compacta la medición de series en `agentRender.ts`.
 */
export function seriesArtDirectionWarnings(
  slides: readonly MeasuredArtDirectionSlide[],
): Array<PhotoToneOutlierWarning | SeriesLayoutRepeatWarning> {
  return [
    ...photoSeriesToneWarnings(slides),
    ...seriesLayoutRhythmWarnings(slides),
  ];
}
