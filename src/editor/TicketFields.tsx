import { BrandColorChoices } from "./BrandColorChoices";
import { DesignRange } from "./DesignFields";
import { designLimits } from "./designs";
import type { LayerData, PaletteAgreement } from "./model";
import { ruleLineDashes, ruleLineDashLabels } from "./ruleLineGeometry";
import { isTicketStyle, ticketPerforationGeometry } from "./ticketGeometry";

/**
 * Controles del inspector para personalizar la línea de perforación vertical de un boleto (`style: "ticket"`).
 * Reutiliza los campos `symbolColor`, `stroke` y `lineDash` del documento v1 para no duplicar propiedades.
 */
export function TicketFields({
  item,
  change,
  palette,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
}) {
  if (!isTicketStyle(item.style)) return null;
  const design = item.design;
  const perf = ticketPerforationGeometry(item);

  return (
    <>
      <DesignRange
        label="Grosor de perforación"
        {...designLimits.stroke}
        value={design?.stroke ?? 100}
        unit={` % (${Number(perf.strokeWidth.toFixed(1))} px)`}
        onChange={(stroke) => change({ design: { ...design, stroke } })}
      />
      <label>
        Estilo de perforación
        <select
          aria-label="Estilo de perforación"
          value={design?.lineDash ?? "dashed"}
          onChange={(event) => {
            const next = ruleLineDashes.find((option) => option === event.target.value);
            if (next) change({ design: { ...design, lineDash: next } });
          }}
        >
          {ruleLineDashes.map((option) => (
            <option key={option} value={option}>{ruleLineDashLabels[option]}</option>
          ))}
        </select>
      </label>
      <label className="color-line">
        Color de perforación
        <input
          type="color"
          aria-label="Color de perforación"
          value={perf.color}
          onChange={(event) => change({ design: { ...design, symbolColor: event.target.value } })}
        />
      </label>
      <BrandColorChoices
        value={perf.color}
        palette={palette}
        onPick={(symbolColor) => change({ design: { ...design, symbolColor } })}
      />
    </>
  );
}
