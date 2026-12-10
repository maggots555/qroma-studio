import type { PaletteAgreement } from "./model";
import { useBrandKit } from "./useBrandKit";
import "./BrandColorChoices.css";

/**
 * Muestra muestras rápidas de color junto al selector libre:
 * primero los colores del acuerdo visual del documento (si existe) y debajo
 * la paleta del Kit de diseño local. Al elegir una muestra escribe su #rrggbb en la capa.
 */
export function BrandColorChoices({
  value, onPick, palette,
}: {
  value: string;
  onPick: (hex: string) => void;
  palette?: PaletteAgreement;
}) {
  const kit = useBrandKit();
  const agreementColors = palette?.colors ?? [];
  if (!agreementColors.length && !kit.colors.length) return null;
  const current = value.toLowerCase();
  return (
    <div className="color-choices">
      {agreementColors.length > 0 && (
        <div className="brand-colors" role="group" aria-label="Colores del acuerdo visual">
          {agreementColors.map((hex, index) => (
            <button
              key={`agreement-${hex}-${index}`}
              type="button"
              title={`Acuerdo ${index + 1} (${hex.toUpperCase()})`}
              aria-label={`Color ${index + 1} del acuerdo`}
              aria-pressed={current === hex.toLowerCase()}
              style={{ background: hex }}
              onClick={() => onPick(hex.toLowerCase())}
            />
          ))}
        </div>
      )}
      {kit.colors.length > 0 && (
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
      )}
    </div>
  );
}
