import { BrandColorChoices } from "./BrandColorChoices";
import { DesignRange } from "./DesignFields";
import { designLimits } from "./designs";
import { isDimensionLine } from "./dimensionLineGeometry";
import type { LayerData, PaletteAgreement } from "./model";

/**
 * Controles del inspector para la línea de cota / medida arquitectónica (`style: "dimensionLine"`):
 * texto opcional de medida (`item.text`, ej. `"145 mm"`), grosor relativo del trazo (`design.stroke`)
 * y color de la etiqueta (`item.ink`).
 */
export function DimensionLineFields({
  item,
  change,
  palette,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
}) {
  if (!isDimensionLine(item)) return null;
  const labelColor = item.ink || item.color;

  return (
    <>
      <label>
        Medida o etiqueta
        <input
          type="text"
          aria-label="Medida o etiqueta"
          value={item.text}
          placeholder="Ej. 145 mm"
          onChange={(event) => change({ text: event.target.value })}
        />
      </label>
      <DesignRange
        label="Grosor de la cota"
        {...designLimits.stroke}
        value={item.design?.stroke ?? 100}
        unit=" %"
        onChange={(stroke) => change({ design: { ...item.design, stroke } })}
      />
      {item.text.trim() && (
        <>
          <label className="color-line">
            Color de la medida
            <input
              type="color"
              aria-label="Color de la medida"
              value={labelColor}
              onChange={(event) => change({ ink: event.target.value })}
            />
          </label>
          <BrandColorChoices
            value={labelColor}
            palette={palette}
            onPick={(ink) => change({ ink })}
          />
        </>
      )}
    </>
  );
}
