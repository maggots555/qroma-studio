import { BrandColorChoices } from "./BrandColorChoices";
import { DesignRange } from "./DesignFields";
import { defaultGradientEnd, designLimits, gradientAngleOf } from "./designs";
import type { LayerData, PaletteAgreement } from "./model";
import { acceptsTextGradient, hasTextGradient } from "./textGradient";
import { isTextRing } from "./textRing";

/**
 * Controles del inspector para elegir relleno sólido o degradado lineal en una capa de texto libre.
 * El color inicial es `item.ink` (editado en el selector principal encima) y aquí se configura
 * el modo, el color final (`design.endColor`) y el ángulo en grados (`design.angle`).
 */
export function TextGradientFields({
  item,
  change,
  palette,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
}) {
  if (!acceptsTextGradient(item)) return null;
  const design = item.design;
  const gradient = hasTextGradient(item);
  const endColor = design?.endColor ?? defaultGradientEnd;

  return (
    <>
      <label>
        Relleno del texto
        <select
          aria-label="Relleno del texto"
          value={gradient ? "gradient" : "solid"}
          onChange={(event) => change({ design: { ...design, gradientFill: event.target.value === "gradient" } })}
        >
          <option value="solid">Sólido</option>
          <option value="gradient">Degradado</option>
        </select>
      </label>
      {gradient && (
        <>
          <label className="color-line">
            Color final
            <input
              type="color"
              aria-label="Color final del texto"
              value={endColor}
              onChange={(event) => change({ design: { ...design, endColor: event.target.value } })}
            />
          </label>
          <BrandColorChoices
            value={endColor}
            palette={palette}
            onPick={(nextEnd) => change({ design: { ...design, endColor: nextEnd } })}
          />
          {/* En sello circular 360°, TextRingFields ya expone `design.angle` ("Ángulo inicial del sello"). */}
          {!isTextRing(item) && (
            <DesignRange
              label="Ángulo del degradado"
              {...designLimits.angle}
              value={Math.round(gradientAngleOf(item))}
              unit="°"
              onChange={(angle) => change({ design: { ...design, angle } })}
            />
          )}
        </>
      )}
    </>
  );
}
