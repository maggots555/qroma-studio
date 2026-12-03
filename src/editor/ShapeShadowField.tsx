import { shapeShadowLimits } from "./shapeShadow";

/**
 * Muestra la fuerza de la sombra corta como un porcentaje.
 * El documento guarda de 0 a 1, la misma escala que usa la receta.
 */
export function ShapeShadowField({
  value, onChange,
}: {
  value: number;
  onChange: (strength: number) => void;
}) {
  const percent = Math.round(value * 100);
  return (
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
  );
}
