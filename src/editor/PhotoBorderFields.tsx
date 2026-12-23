import {
  badgeBorderDashes,
  badgeBorderDashLabels,
  badgeBorderLimits,
  type BadgeBorderDash,
} from "./badgeBorder";
import { BorderGradientField } from "./BorderGradientField";
import { BrandColorChoices } from "./BrandColorChoices";
import { DesignRange } from "./DesignFields";
import type { LayerData, PaletteAgreement } from "./model";

/**
 * Controles del inspector para el borde de tarjeta directo sobre una capa de foto (`photo`).
 * Usa los mismos campos `design.badgeBorderWidth`, `design.badgeBorderColor` y `design.badgeBorderDash`
 * que las tarjetas gráficas, distintivos, recetas y el agente IA.
 */
export function PhotoBorderFields({
  item,
  change,
  palette,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
}) {
  if (item.kind !== "photo") return null;
  const design = item.design;
  const borderWidth = design?.badgeBorderWidth ?? 0;
  const borderColor = design?.badgeBorderColor ?? item.ink;
  const borderDash: BadgeBorderDash = design?.badgeBorderDash ?? "solid";

  return (
    <>
      <DesignRange
        label="Borde de la foto"
        min={badgeBorderLimits.min}
        max={badgeBorderLimits.max}
        step={0.5}
        value={borderWidth}
        unit=" px"
        onChange={(badgeBorderWidth) => {
          const base = { ...design, badgeBorderWidth };
          if (badgeBorderWidth > 0 && !design?.badgeBorderColor) {
            // Al activar el borde por primera vez guarda el color inicial explícito para que no cambie si luego cambia la tinta.
            base.badgeBorderColor = borderColor;
          }
          change({ design: base });
        }}
      />
      {borderWidth > 0 && (
        <>
          <label>
            Estilo de borde de foto
            <select
              value={borderDash}
              onChange={(event) => {
                const next = badgeBorderDashes.find((option) => option === event.target.value);
                if (next) change({ design: { ...design, badgeBorderDash: next } });
              }}
            >
              {badgeBorderDashes.map((option) => (
                <option key={option} value={option}>{badgeBorderDashLabels[option]}</option>
              ))}
            </select>
          </label>
          <label className="color-line">
            Color del borde de foto
            <input
              type="color"
              aria-label="Color del borde de foto"
              value={borderColor}
              onChange={(event) => change({ design: { ...design, badgeBorderColor: event.target.value } })}
            />
          </label>
          <BrandColorChoices
            value={borderColor}
            palette={palette}
            onPick={(badgeBorderColor) => change({ design: { ...design, badgeBorderColor } })}
          />
          <BorderGradientField item={item} change={change} palette={palette} />
        </>
      )}
    </>
  );
}
