import { DesignRange } from "./DesignFields";
import type { LayerData } from "./model";
import { defaultTextShadowOffset, textShadowOffsetLimits } from "./textEffects";

/**
 * Controles del inspector para el desplazamiento horizontal y vertical de la sombra del texto
 * (`design.textShadowOffsetX` y `design.textShadowOffsetY`, en píxeles del anuncio).
 * Aparecen únicamente cuando la sombra del texto está activa (`textShadowOpacity > 0`).
 */
export function TextShadowOffsetFields({
  item,
  change,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
}) {
  const design = item.design;
  if (!((design?.textShadowOpacity ?? 0) > 0)) return null;
  const defaults = defaultTextShadowOffset(design, item.fontSize);
  const offsetX = design?.textShadowOffsetX ?? Math.round(defaults.x);
  const offsetY = design?.textShadowOffsetY ?? Math.round(defaults.y);

  return (
    <>
      <DesignRange
        label="Desplazamiento X de sombra"
        {...textShadowOffsetLimits}
        step={1}
        value={Math.round(offsetX)}
        unit=" px"
        onChange={(textShadowOffsetX) => change({ design: { ...design, textShadowOffsetX } })}
      />
      <DesignRange
        label="Desplazamiento Y de sombra"
        {...textShadowOffsetLimits}
        step={1}
        value={Math.round(offsetY)}
        unit=" px"
        onChange={(textShadowOffsetY) => change({ design: { ...design, textShadowOffsetY } })}
      />
    </>
  );
}
