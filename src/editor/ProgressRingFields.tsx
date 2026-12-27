import { BrandColorChoices } from "./BrandColorChoices";
import { donutCenterSubtextMaxLength, donutCenterTextMaxLength } from "./chartExtras";
import { DesignRange } from "./DesignFields";
import { defaultGradientEnd, designLimits } from "./designs";
import type { LayerData, PaletteAgreement } from "./model";
import {
  defaultProgressRingPercent,
  defaultProgressRingThickness,
  defaultProgressRingTrackColor,
} from "./progressRingGeometry";

/**
 * Controles del inspector para el anillo KPI compacto (`progressRing`):
 * porcentaje de avance, grosor, ángulo inicial, texto/subtítulo central, decimales, pista y degradado.
 */
export function ProgressRingFields({
  item,
  change,
  palette,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
}) {
  const design = item.design;
  const progress = design?.progress ?? defaultProgressRingPercent;
  const thickness = design?.arcThickness ?? defaultProgressRingThickness;
  const angle = design?.angle ?? 0;
  const trackColor = design?.trackColor ?? defaultProgressRingTrackColor;

  return (
    <>
      <DesignRange
        label="Porcentaje"
        value={progress}
        min={0}
        max={100}
        unit="%"
        onChange={(next) => change({ design: { ...design, progress: next } })}
      />
      <DesignRange
        label="Grosor del anillo"
        value={thickness}
        min={8}
        max={60}
        unit="%"
        onChange={(next) => change({ design: { ...design, arcThickness: next } })}
      />
      <DesignRange
        label="Ángulo inicial"
        value={angle}
        min={designLimits.angle.min}
        max={designLimits.angle.max}
        unit="°"
        onChange={(next) => change({ design: { ...design, angle: next } })}
      />
      <label className="color-line">
        Color de pista
        <input
          type="color"
          aria-label="Color de pista del anillo"
          value={trackColor}
          onChange={(event) => change({ design: { ...design, trackColor: event.target.value } })}
        />
      </label>
      <BrandColorChoices
        value={trackColor}
        palette={palette}
        onPick={(color) => change({ design: { ...design, trackColor: color } })}
      />
      <label className="check">
        <input
          type="checkbox"
          checked={Boolean(design?.gradientFill)}
          onChange={(event) => {
            if (event.target.checked) {
              change({ design: { ...design, gradientFill: true, endColor: design?.endColor ?? defaultGradientEnd } });
            } else {
              const { gradientFill: _g, ...rest } = design ?? {};
              change({ design: Object.keys(rest).length ? rest : undefined });
            }
          }}
        />
        Relleno degradado
      </label>
      {design?.gradientFill && (
        <label className="color-line">
          Color final
          <input
            type="color"
            aria-label="Color final del anillo"
            value={design.endColor ?? defaultGradientEnd}
            onChange={(event) => change({ design: { ...design, endColor: event.target.value } })}
          />
        </label>
      )}
      <label>
        Texto central (opcional)
        <input
          type="text"
          aria-label="Texto central del anillo KPI"
          maxLength={donutCenterTextMaxLength}
          placeholder="Automático (%)"
          value={design?.chartCenterText ?? ""}
          onChange={(event) => {
            const next = event.target.value;
            const { chartCenterText: _drop, ...rest } = design ?? {};
            change({ design: next ? { ...rest, chartCenterText: next } : (Object.keys(rest).length ? rest : undefined) });
          }}
        />
      </label>
      <label>
        Subtítulo central (opcional)
        <input
          type="text"
          aria-label="Subtítulo central del anillo KPI"
          maxLength={donutCenterSubtextMaxLength}
          placeholder="brecha cerrada"
          value={design?.chartCenterSubtext ?? ""}
          onChange={(event) => {
            const next = event.target.value;
            const { chartCenterSubtext: _drop, ...rest } = design ?? {};
            change({ design: next ? { ...rest, chartCenterSubtext: next } : (Object.keys(rest).length ? rest : undefined) });
          }}
        />
      </label>
      <DesignRange
        label="Decimales"
        value={design?.chartDecimals ?? 1}
        min={0}
        max={2}
        unit=" dec."
        onChange={(next) => change({ design: { ...design, chartDecimals: Math.round(next) } })}
      />
      <label className="check">
        <input
          type="checkbox"
          checked={Boolean(design?.chartPercentSpace)}
          onChange={(event) => change({ design: { ...design, chartPercentSpace: event.target.checked } })}
        />
        Espacio antes de %
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={Boolean(design?.chartShowValues)}
          onChange={(event) => {
            const { chartShowValues: _drop, ...rest } = design ?? {};
            change({
              design: event.target.checked
                ? { ...rest, chartShowValues: true }
                : (Object.keys(rest).length ? rest : undefined),
            });
          }}
        />
        Mostrar porcentaje restante
      </label>
      <label className="color-line">
        Color de texto
        <input
          type="color"
          aria-label="Color de texto del anillo KPI"
          value={design?.chartLabelColor ?? "#0f172a"}
          onChange={(event) => change({ design: { ...design, chartLabelColor: event.target.value } })}
        />
      </label>
      <BrandColorChoices
        value={design?.chartLabelColor ?? "#0f172a"}
        palette={palette}
        onPick={(color) => change({ design: { ...design, chartLabelColor: color } })}
      />
    </>
  );
}
