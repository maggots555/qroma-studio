import { BrandColorChoices } from "./BrandColorChoices";
import { DesignRange } from "./DesignFields";
import type { LayerData, PaletteAgreement } from "./model";
import { progressBarLimits } from "./progressBarGeometry";
import {
  defaultRatingProgress,
  defaultRatingSegments,
  defaultRatingTrackColor,
  isRatingStarsStyle,
  progressFromRatingValue,
  ratingValueFromProgress,
} from "./ratingStarsGeometry";

/**
 * Controles del inspector para la fila paramétrica de estrellas de calificación (`style: "ratingStars"`).
 * Permite ajustar la calificación con medias estrellas (`0.5`), la cantidad total de estrellas
 * (`1..12`) y el color de las estrellas vacías (`design.trackColor`).
 */
export function RatingStarsFields({
  item,
  change,
  palette,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
}) {
  if (!isRatingStarsStyle(item.style)) return null;
  const design = item.design;
  const segments = design?.segments ?? defaultRatingSegments;
  const progress = design?.progress ?? defaultRatingProgress;
  const rating = ratingValueFromProgress(progress, segments);
  const trackColor = design?.trackColor ?? defaultRatingTrackColor;

  return (
    <>
      <DesignRange
        label="Calificación"
        min={0}
        max={segments}
        step={0.5}
        value={rating}
        unit={` / ${segments}`}
        onChange={(stars) => change({ design: { ...design, progress: progressFromRatingValue(stars, segments) } })}
      />
      <DesignRange
        label="Cantidad de estrellas"
        {...progressBarLimits.segments}
        step={1}
        value={segments}
        onChange={(nextSegments) => {
          // Conserva la calificación en estrellas acotada al nuevo total al agregar o quitar estrellas.
          const clampedStars = Math.min(nextSegments, rating);
          change({
            design: {
              ...design,
              segments: nextSegments,
              progress: progressFromRatingValue(clampedStars, nextSegments),
            },
          });
        }}
      />
      <label className="color-line">
        Color de estrellas vacías
        <input
          type="color"
          aria-label="Color de estrellas vacías"
          value={trackColor}
          onChange={(event) => change({ design: { ...design, trackColor: event.target.value } })}
        />
      </label>
      <BrandColorChoices
        value={trackColor}
        palette={palette}
        onPick={(nextTrack) => change({ design: { ...design, trackColor: nextTrack } })}
      />
    </>
  );
}
