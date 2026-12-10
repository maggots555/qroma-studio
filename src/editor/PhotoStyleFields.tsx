import { BrandColorChoices } from "./BrandColorChoices";
import { DesignRange } from "./DesignFields";
import type { LayerData, PaletteAgreement } from "./model";
import {
  defaultPhotoOverlayColor,
  photoFilterLabels,
  photoFilters,
  photoOverlayLimits,
  type PhotoFilter,
} from "./photoStyle";

/**
 * Controles de acabado fotográfico y velo de color para capas `photo`.
 * Permite aplicar blanco y negro, cálido, frío o alto contraste, y oscurecer o teñir la foto dentro
 * de su marco para mejorar la lectura del texto colocado encima.
 */
export function PhotoStyleFields({
  item,
  patch,
  palette,
}: {
  item: LayerData;
  patch: (change: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
}) {
  if (item.kind !== "photo") return null;
  const design = item.design;
  const filter: PhotoFilter = design?.photoFilter ?? "none";
  const overlayOpacity = design?.photoOverlayOpacity ?? 0;
  const overlayColor = design?.photoOverlayColor ?? defaultPhotoOverlayColor;
  return (
    <>
      <label>
        Acabado de color
        <select
          value={filter}
          onChange={(event) => {
            const next = photoFilters.find((value) => value === event.target.value);
            if (!next) return;
            patch({ design: { ...design, photoFilter: next } });
          }}
        >
          {photoFilters.map((value) => (
            <option key={value} value={value}>{photoFilterLabels[value]}</option>
          ))}
        </select>
      </label>
      <DesignRange
        label="Velo de color"
        value={Math.round(overlayOpacity * 100)}
        min={photoOverlayLimits.min * 100}
        max={photoOverlayLimits.max * 100}
        unit=" %"
        onChange={(percent) => patch({
          design: {
            ...design,
            photoOverlayOpacity: percent / 100,
            ...(percent > 0 && !design?.photoOverlayColor && { photoOverlayColor: defaultPhotoOverlayColor }),
          },
        })}
      />
      {overlayOpacity > 0 && (
        <>
          <label className="color-line">
            Color del velo
            <input
              type="color"
              aria-label="Color del velo"
              value={overlayColor}
              onChange={(event) => patch({ design: { ...design, photoOverlayColor: event.target.value } })}
            />
          </label>
          <BrandColorChoices
            value={overlayColor}
            palette={palette}
            onPick={(photoOverlayColor) => patch({ design: { ...design, photoOverlayColor } })}
          />
        </>
      )}
    </>
  );
}
