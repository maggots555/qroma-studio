import { BrandColorChoices } from "./BrandColorChoices";
import type { PaletteAgreement } from "./model";
import { shadowStyleLabels, shadowStyles, shapeShadowLimits, type ShadowStyle } from "./shapeShadow";

/**
 * Muestra la fuerza de la sombra corta como porcentaje, su color y si se dibuja suave o dura (cómic).
 * La fuerza se guarda de 0 a 1, la misma escala que usa la receta. El color es hexadecimal.
 */
export function ShapeShadowField({
  value, color, style = "soft", onChange, onColor, onStyle, palette,
}: {
  value: number;
  color: string;
  style?: ShadowStyle;
  onChange: (strength: number) => void;
  onColor: (color: string) => void;
  onStyle: (style: ShadowStyle) => void;
  palette?: PaletteAgreement;
}) {
  const percent = Math.round(value * 100);
  return (
    <>
      <label>
        <span className="range-title">
          <span>Sombra corta</span>
          <span aria-hidden="true">{percent} %</span>
        </span>
        <input
          type="range"
          aria-label="Sombra corta"
          aria-valuetext={`${percent} %`}
          min={shapeShadowLimits.min * 100}
          max={shapeShadowLimits.max * 100}
          step={1}
          value={percent}
          onChange={(event) => onChange(event.target.valueAsNumber / 100)}
        />
      </label>
      <label>
        Estilo de sombra corta
        <select
          value={style}
          onChange={(event) => {
            const next = shadowStyles.find((option) => option === event.target.value);
            if (next) onStyle(next);
          }}
        >
          {shadowStyles.map((option) => (
            <option key={option} value={option}>{shadowStyleLabels[option]}</option>
          ))}
        </select>
      </label>
      <label className="color-line">
        Color de la sombra corta
        <input
          type="color"
          aria-label="Color de la sombra corta"
          value={color}
          onChange={(event) => onColor(event.target.value)}
        />
      </label>
      <BrandColorChoices value={color} palette={palette} onPick={onColor} />
    </>
  );
}
