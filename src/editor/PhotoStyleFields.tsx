import { BrandColorChoices } from "./BrandColorChoices";
import { darkBgStickerPreset } from "./cutoutDarkOutline";
import { DesignRange } from "./DesignFields";
import { FlipFields } from "./FlipFields";
import type { LayerData, PaletteAgreement } from "./model";
import { defaultDuotoneDark, defaultDuotoneLight } from "./photoDuotone";
import { PhotoDuotoneFields } from "./PhotoDuotoneFields";
import { PhotoFadeFields } from "./PhotoFadeFields";
import { PhotoShadowFields } from "./PhotoShadowFields";
import { PhotoToneFields } from "./PhotoToneFields";
import { PhotoVignetteFields } from "./PhotoVignetteFields";
import {
  defaultPhotoOverlayColor,
  defaultPhotoStickerColor,
  photoFilterLabels,
  photoFilters,
  photoOverlayLimits,
  photoStickerLimits,
  type PhotoFilter,
} from "./photoStyle";

/**
 * Controles de acabado fotográfico, velo de color, borde sticker y espejo horizontal para capas `photo`.
 * Permite aplicar blanco y negro, cálido, frío o alto contraste, teñir o troquelar la silueta
 * y voltear horizontalmente un personaje o recorte dentro de su marco.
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
  const stickerWidth = design?.photoStickerWidth ?? 0;
  const stickerColor = design?.photoStickerColor ?? defaultPhotoStickerColor;
  return (
    <>
      <FlipFields item={item} change={patch} />
      <label>
        Acabado de color
        <select
          value={filter}
          onChange={(event) => {
            const next = photoFilters.find((value) => value === event.target.value);
            if (!next) return;
            patch({
              design: {
                ...design,
                photoFilter: next,
                ...((next === "duotone" || next === "risograph") && !design?.photoOverlayColor && { photoOverlayColor: defaultDuotoneDark }),
                ...((next === "duotone" || next === "risograph") && !design?.endColor && { endColor: defaultDuotoneLight }),
              },
            });
          }}
        >
          {photoFilters.map((value) => (
            <option key={value} value={value}>{photoFilterLabels[value]}</option>
          ))}
        </select>
      </label>
      <PhotoToneFields item={item} patch={patch} />
      <PhotoDuotoneFields item={item} patch={patch} palette={palette} />
      <PhotoFadeFields item={item} patch={patch} />
      <PhotoVignetteFields item={item} patch={patch} />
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
      <DesignRange
        label="Borde sticker"
        min={photoStickerLimits.min}
        max={photoStickerLimits.max}
        step={0.5}
        value={stickerWidth}
        unit=" px"
        onChange={(photoStickerWidth) => patch({
          design: {
            ...design,
            photoStickerWidth,
            ...(photoStickerWidth > 0 && !design?.photoStickerColor && { photoStickerColor: defaultPhotoStickerColor }),
          },
        })}
      />
      {stickerWidth === 0 && item.fit === "contain" && (
        <button
          type="button"
          className="ghost-btn"
          title="Añade un contorno calcomanía claro (10 px) para que garabatos o recortes con trazo oscuro resalten sobre fondos oscuros."
          onClick={() => patch({ design: { ...design, ...darkBgStickerPreset } })}
        >
          Destacar sobre fondo oscuro (10 px)
        </button>
      )}
      {stickerWidth > 0 && (
        <>
          <label className="color-line">
            Color del sticker
            <input
              type="color"
              aria-label="Color del sticker"
              value={stickerColor}
              onChange={(event) => patch({ design: { ...design, photoStickerColor: event.target.value } })}
            />
          </label>
          <BrandColorChoices
            value={stickerColor}
            palette={palette}
            onPick={(photoStickerColor) => patch({ design: { ...design, photoStickerColor } })}
          />
        </>
      )}
      <PhotoShadowFields item={item} patch={patch} palette={palette} />
    </>
  );
}
