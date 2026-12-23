import { BrandColorChoices } from "./BrandColorChoices";
import { borderGradientAngleOf, defaultBorderGradientEnd } from "./borderGradient";
import { DesignRange } from "./DesignFields";
import { designLimits } from "./designs";
import type { LayerData, PaletteAgreement } from "./model";

/**
 * Controles reutilizables del inspector para activar y personalizar un borde exterior con degradado
 * (`design.badgeBorderEndColor` + `design.angle`, 45° por defecto para efecto vidrio iluminado).
 * Lo comparten fotos, tarjetas/formas gráficas y distintivos rellenos.
 */
export function BorderGradientField({
  item,
  change,
  palette,
  showAngle = true,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
  /** Oculta el slider de ángulo cuando el padre ya muestra el control de `design.angle`. */
  showAngle?: boolean;
}) {
  const design = item.design;
  const active = Boolean(design?.badgeBorderEndColor);
  const endColor = design?.badgeBorderEndColor ?? defaultBorderGradientEnd;

  return (
    <>
      <label className="check">
        <input
          type="checkbox"
          checked={active}
          onChange={(event) => {
            const { badgeBorderEndColor: _drop, ...rest } = design ?? {};
            if (!event.target.checked) {
              change({ design: Object.keys(rest).length ? rest : undefined });
              return;
            }
            change({
              design: {
                ...rest,
                badgeBorderEndColor: endColor,
              },
            });
          }}
        />
        Borde degradado
      </label>
      {active && (
        <>
          <label className="color-line">
            Color final del borde
            <input
              type="color"
              aria-label="Color final del borde"
              value={endColor}
              onChange={(event) => change({ design: { ...design, badgeBorderEndColor: event.target.value } })}
            />
          </label>
          <BrandColorChoices
            value={endColor}
            palette={palette}
            onPick={(badgeBorderEndColor) => change({ design: { ...design, badgeBorderEndColor } })}
          />
          {showAngle && (
            <DesignRange
              label="Ángulo del borde"
              {...designLimits.angle}
              step={1}
              value={Math.round(borderGradientAngleOf(item))}
              unit="°"
              onChange={(angle) => change({ design: { ...design, angle } })}
            />
          )}
        </>
      )}
    </>
  );
}
