import { BrandColorChoices } from "./BrandColorChoices";
import type { LayerData, PaletteAgreement } from "./model";
import { defaultDuotoneDark, defaultDuotoneLight } from "./photoDuotone";

/**
 * Selectores de color de sombras y luces para el acabado fotográfico `photoFilter: "duotone"`.
 * Reutiliza `design.photoOverlayColor` (sombras) y `design.endColor` (luces) integrándose con el Brand Kit.
 */
export function PhotoDuotoneFields({
  item,
  patch,
  palette,
}: {
  item: LayerData;
  patch: (change: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
}) {
  if (item.kind !== "photo" || item.design?.photoFilter !== "duotone") return null;
  const design = item.design;
  const darkColor = design?.photoOverlayColor ?? defaultDuotoneDark;
  const lightColor = design?.endColor ?? defaultDuotoneLight;

  return (
    <>
      <label className="color-line">
        Sombras del duotono
        <input
          type="color"
          aria-label="Sombras del duotono"
          value={darkColor}
          onChange={(event) => patch({ design: { ...design, photoOverlayColor: event.target.value } })}
        />
      </label>
      <BrandColorChoices
        value={darkColor}
        palette={palette}
        onPick={(photoOverlayColor) => patch({ design: { ...design, photoOverlayColor } })}
      />
      <label className="color-line">
        Luces del duotono
        <input
          type="color"
          aria-label="Luces del duotono"
          value={lightColor}
          onChange={(event) => patch({ design: { ...design, endColor: event.target.value } })}
        />
      </label>
      <BrandColorChoices
        value={lightColor}
        palette={palette}
        onPick={(endColor) => patch({ design: { ...design, endColor } })}
      />
    </>
  );
}
