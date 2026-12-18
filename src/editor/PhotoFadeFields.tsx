import { DesignRange } from "./DesignFields";
import type { LayerData } from "./model";
import {
  acceptsPhotoFade,
  defaultPhotoFadeAmount,
  photoFadeLimits,
  photoFadeSideLabels,
  photoFadeSides,
  type PhotoFadeSide,
} from "./photoFade";

/**
 * Controles del inspector para el desvanecimiento suave de bordes en fotos (`photoFadeSide` y `photoFadeAmount`).
 * Al elegir una dirección por primera vez sugiere 45 % de profundidad; al volver a «Sin desvanecimiento»
 * limpia ambos campos de `design` para mantener limpio el documento v1.
 */
export function PhotoFadeFields({
  item,
  patch,
}: {
  item: LayerData;
  patch: (change: Partial<LayerData>) => void;
}) {
  if (!acceptsPhotoFade(item)) return null;
  const design = item.design;
  const side: PhotoFadeSide = design?.photoFadeSide ?? "none";
  const amount = design?.photoFadeAmount ?? defaultPhotoFadeAmount;

  return (
    <>
      <label>
        Desvanecer bordes
        <select
          aria-label="Desvanecer bordes"
          value={side}
          onChange={(event) => {
            const next = photoFadeSides.find((option) => option === event.target.value);
            if (!next) return;
            const { photoFadeSide: _dropSide, photoFadeAmount: _dropAmount, ...rest } = design ?? {};
            if (next === "none") {
              patch({ design: Object.keys(rest).length ? rest : undefined });
              return;
            }
            patch({
              design: {
                ...rest,
                photoFadeSide: next,
                photoFadeAmount: design?.photoFadeAmount ?? defaultPhotoFadeAmount,
              },
            });
          }}
        >
          {photoFadeSides.map((option) => (
            <option key={option} value={option}>{photoFadeSideLabels[option]}</option>
          ))}
        </select>
      </label>
      {side !== "none" && (
        <DesignRange
          label="Profundidad del desvanecimiento"
          min={photoFadeLimits.min}
          max={photoFadeLimits.max}
          step={1}
          value={Math.round(amount)}
          unit=" %"
          onChange={(photoFadeAmount) => patch({
            design: { ...design, photoFadeSide: side, photoFadeAmount },
          })}
        />
      )}
    </>
  );
}
