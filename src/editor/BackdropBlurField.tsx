import { DesignRange } from "./DesignFields";
import { acceptsBackdropBlur, backdropBlurLimits, defaultGlassOpacity } from "./backdropBlur";
import type { LayerData } from "./model";

/**
 * Control deslizador del inspector para el vidrio esmerilado (`design.backdropBlur`).
 * Al activarlo por primera vez sobre una capa completamente opaca (`opacity === 1`),
 * baja suavemente la opacidad del tinte a `defaultGlassOpacity` (28 %) para que el efecto
 * sea visible de inmediato en el lienzo; al volver a 0 elimina `backdropBlur` de `design`.
 */
export function BackdropBlurField({
  item,
  change,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
}) {
  if (!acceptsBackdropBlur(item)) return null;
  const design = item.design;
  const current = design?.backdropBlur ?? 0;

  return (
    <DesignRange
      label="Desenfoque de fondo"
      min={backdropBlurLimits.min}
      max={backdropBlurLimits.max}
      step={1}
      value={Math.round(current)}
      unit=" px"
      onChange={(value) => {
        const { backdropBlur: _removed, ...rest } = design ?? {};
        const nextDesign = value > 0 ? { ...rest, backdropBlur: value } : Object.keys(rest).length ? rest : undefined;
        // Si la capa estaba opaca al 100 % al encender vidrio esmerilado, sugiere un tinte translúcido editable.
        const autoTint = current === 0 && value > 0 && item.opacity >= 0.99 ? { opacity: defaultGlassOpacity } : {};
        change({ ...autoTint, design: nextDesign });
      }}
    />
  );
}
