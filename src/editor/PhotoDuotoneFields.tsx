import { BrandColorChoices } from "./BrandColorChoices";
import { DesignRange } from "./DesignFields";
import { designLimits } from "./designs";
import type { LayerData, PaletteAgreement } from "./model";
import { defaultDuotoneDark, defaultDuotoneLight } from "./photoDuotone";
import { defaultRisographAngle, defaultRisographDensity } from "./photoRisograph";

/**
 * Selectores de color (y trama en modo risografía) para `photoFilter: "duotone"` y `"risograph"`.
 * Reutiliza `design.photoOverlayColor` (sombras/tinta), `design.endColor` (luces/papel),
 * `design.density` y `design.angle` integrándose con el Brand Kit.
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
  const filter = item.design?.photoFilter;
  if (item.kind !== "photo" || (filter !== "duotone" && filter !== "risograph")) return null;
  const design = item.design;
  const isRiso = filter === "risograph";
  const darkColor = design?.photoOverlayColor ?? defaultDuotoneDark;
  const lightColor = design?.endColor ?? defaultDuotoneLight;
  const darkLabel = isRiso ? "Tinta de risografía" : "Sombras del duotono";
  const lightLabel = isRiso ? "Papel / luces" : "Luces del duotono";

  return (
    <>
      <label className="color-line">
        {darkLabel}
        <input
          type="color"
          aria-label={darkLabel}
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
        {lightLabel}
        <input
          type="color"
          aria-label={lightLabel}
          value={lightColor}
          onChange={(event) => patch({ design: { ...design, endColor: event.target.value } })}
        />
      </label>
      <BrandColorChoices
        value={lightColor}
        palette={palette}
        onPick={(endColor) => patch({ design: { ...design, endColor } })}
      />
      {isRiso && (
        <>
          <DesignRange
            label="Densidad de puntos"
            {...designLimits.density}
            value={design?.density ?? defaultRisographDensity}
            onChange={(density) => patch({ design: { ...design, density } })}
          />
          <DesignRange
            label="Ángulo de semitono"
            {...designLimits.angle}
            value={Math.round(design?.angle ?? defaultRisographAngle)}
            unit="°"
            onChange={(angle) => patch({ design: { ...design, angle } })}
          />
        </>
      )}
    </>
  );
}
