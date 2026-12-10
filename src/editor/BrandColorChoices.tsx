import { useBrandKit } from "./useBrandKit";
import "./BrandColorChoices.css";

/**
 * Muestra la paleta de colores del Brand Kit local junto al selector libre.
 * Al elegir una muestra escribe su valor #rrggbb directamente en la capa.
 */
export function BrandColorChoices({
  value, onPick,
}: {
  value: string;
  onPick: (hex: string) => void;
}) {
  const kit = useBrandKit();
  if (!kit.colors.length) return null;
  const current = value.toLowerCase();
  return (
    <div className="brand-colors" role="group" aria-label="Colores del kit de diseño">
      {kit.colors.map((color) => (
        <button
          key={color.id}
          type="button"
          title={`${color.label} (${color.hex.toUpperCase()})`}
          aria-label={color.label}
          aria-pressed={current === color.hex.toLowerCase()}
          style={{ background: color.hex }}
          onClick={() => onPick(color.hex)}
        />
      ))}
    </div>
  );
}
