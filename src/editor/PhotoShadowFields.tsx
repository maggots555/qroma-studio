import { BrandColorChoices } from "./BrandColorChoices";
import { DesignRange } from "./DesignFields";
import type { LayerData, PaletteAgreement } from "./model";
import { acceptsPhotoShadow, photoShadowDefaults, photoShadowLimits } from "./photoShadow";

/**
 * Controles del inspector para la sombra proyectada de silueta en capas de foto (`photo`).
 * Permite ajustar opacidad (mostrada en %), color, difuminado y desplazamiento en píxeles del anuncio,
 * usando los mismos campos `design.photoShadow*` que las recetas y el agente IA.
 */
export function PhotoShadowFields({
  item,
  patch,
  palette,
}: {
  item: LayerData;
  patch: (change: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
}) {
  if (!acceptsPhotoShadow(item)) return null;
  const design = item.design;
  const opacity = design?.photoShadowOpacity ?? 0;
  const color = design?.photoShadowColor ?? photoShadowDefaults.color;
  const blur = design?.photoShadowBlur ?? photoShadowDefaults.blur;
  const offsetX = design?.photoShadowOffsetX ?? photoShadowDefaults.offsetX;
  const offsetY = design?.photoShadowOffsetY ?? photoShadowDefaults.offsetY;

  return (
    <>
      <DesignRange
        label="Sombra de silueta"
        value={Math.round(opacity * 100)}
        min={photoShadowLimits.opacity.min * 100}
        max={photoShadowLimits.opacity.max * 100}
        unit=" %"
        onChange={(percent) => patch({
          design: {
            ...design,
            photoShadowOpacity: percent / 100,
          },
        })}
      />
      {opacity > 0 && (
        <>
          <label className="color-line">
            Color de sombra de silueta
            <input
              type="color"
              aria-label="Color de sombra de silueta"
              value={color}
              onChange={(event) => patch({ design: { ...design, photoShadowColor: event.target.value } })}
            />
          </label>
          <BrandColorChoices
            value={color}
            palette={palette}
            onPick={(photoShadowColor) => patch({ design: { ...design, photoShadowColor } })}
          />
          <DesignRange
            label="Difuminado de sombra"
            min={photoShadowLimits.blur.min}
            max={photoShadowLimits.blur.max}
            step={1}
            value={Math.round(blur)}
            unit=" px"
            onChange={(photoShadowBlur) => patch({ design: { ...design, photoShadowBlur } })}
          />
          <DesignRange
            label="Desplazamiento horizontal"
            min={photoShadowLimits.offset.min}
            max={photoShadowLimits.offset.max}
            step={1}
            value={Math.round(offsetX)}
            unit=" px"
            onChange={(photoShadowOffsetX) => patch({ design: { ...design, photoShadowOffsetX } })}
          />
          <DesignRange
            label="Desplazamiento vertical"
            min={photoShadowLimits.offset.min}
            max={photoShadowLimits.offset.max}
            step={1}
            value={Math.round(offsetY)}
            unit=" px"
            onChange={(photoShadowOffsetY) => patch({ design: { ...design, photoShadowOffsetY } })}
          />
        </>
      )}
    </>
  );
}
