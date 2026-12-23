import { DesignRange } from "./DesignFields";
import type { LayerData } from "./model";
import { defaultTextShadowOffset, textShadowOffsetLimits } from "./textEffects";

/**
 * Controles del inspector para la extrusión 3D (`design.textExtrude`) y el desplazamiento horizontal
 * y vertical de la sombra del texto (`design.textShadowOffsetX` y `design.textShadowOffsetY`, en píxeles).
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
  const extrude = Boolean(design?.textExtrude);

  return (
    <>
      <label className="check">
        <input
          type="checkbox"
          aria-label="Extrusión 3D"
          checked={extrude}
          onChange={(event) => {
            if (event.target.checked) {
              change({ design: { ...design, textExtrude: true } });
            } else {
              const { textExtrude: _removed, ...rest } = design ?? {};
              change({ design: Object.keys(rest).length ? rest : undefined });
            }
          }}
        />
        Extrusión 3D (sombra larga)
      </label>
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
