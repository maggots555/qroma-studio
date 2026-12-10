import { BrandColorChoices } from "./BrandColorChoices";
import type { PaletteAgreement } from "./model";
import { shapeShadowLimits } from "./shapeShadow";

/**
 * Muestra la fuerza de la sombra corta como un porcentaje y el color que se va a pintar.
 * La fuerza se guarda de 0 a 1, la misma escala que usa la receta. El color es hexadecimal.
 */
export function ShapeShadowField({
  value, color, onChange, onColor, palette,
}: {
  value: number;
  color: string;
  onChange: (strength: number) => void;
  onColor: (color: string) => void;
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
