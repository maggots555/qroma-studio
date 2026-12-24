import { DesignRange } from "./DesignFields";
import { BorderGradientField } from "./BorderGradientField";
import { BrandColorChoices } from "./BrandColorChoices";
import { defaultGradientEnd, designLimits, gradientAngleOf } from "./designs";
import { acceptsBadgeGradient } from "./gradientFill";
import { acceptsHandDrawn } from "./handDrawnBorder";
import { acceptsBadgeBorder, badgeBorderDashes, badgeBorderDashLabels, badgeBorderLimits, type BadgeBorderDash } from "./badgeBorder";
import { containerPaddingLimits } from "./badgeLayout";
import type { LayerData, PaletteAgreement } from "./model";

/** Edita el borde, el relleno interior, las esquinas y el color sólido o degradado del distintivo seleccionado. */
export function BadgeFillFields({ item, change, palette }: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
}) {
  const { design } = item;
  const available = acceptsBadgeGradient(item);
  const gradient = available && design?.gradientFill === true;
  const endColor = design?.endColor ?? defaultGradientEnd;
  const colorLabel = item.style === "badgeOutline" ? "Borde" : gradient ? "Color inicial" : "Fondo";
  const borderAvailable = acceptsBadgeBorder(item);
  const borderWidth = design?.badgeBorderWidth ?? 0;
  const borderColor = design?.badgeBorderColor ?? item.ink;
  const padding = design?.padding ?? 0;
  // Muestra en porcentaje la curvatura actual de la cápsula cuando frameCut todavía no se fijó a mano.
  const defaultCut = Math.min(
    designLimits.frameCut.max,
    Math.max(designLimits.frameCut.min, Math.round((Math.min(item.height / 2, 35) / Math.max(1, Math.min(item.width, item.height))) * 100)),
  );
  return <>
    {available && <label>
      Relleno del distintivo
      <select value={gradient ? "gradient" : "solid"}
        onChange={(event) => change({ design: { ...design, gradientFill: event.target.value === "gradient" } })}>
        <option value="solid">Sólido</option>
        <option value="gradient">Degradado</option>
      </select>
    </label>}
    <DesignRange
      label="Relleno interior"
      {...containerPaddingLimits}
      step={1}
      value={padding}
      unit=" px"
      onChange={(value) => {
        const { padding: _removed, ...rest } = design ?? {};
        change({ design: value > 0 ? { ...rest, padding: value } : Object.keys(rest).length ? rest : undefined });
      }}
    />
    {item.style === "plain" && (
      <DesignRange
        label="Esquinas redondeadas"
        {...designLimits.frameCut}
        value={design?.frameCut ?? defaultCut}
        unit=" %"
        onChange={(frameCut) => change({ design: { ...design, frameCut } })}
      />
    )}
    <label className="color-line">
      {colorLabel}
      <input type="color" value={item.color} onChange={(event) => change({ color: event.target.value })} />
    </label>
    <BrandColorChoices value={item.color} palette={palette} onPick={(color) => change({ color })} />
    {gradient && <>
      <label className="color-line">
        Color final
        <input type="color" value={endColor} onChange={(event) => change({ design: { ...design, endColor: event.target.value } })} />
      </label>
      <BrandColorChoices value={endColor} palette={palette} onPick={(endColor) => change({ design: { ...design, endColor } })} />
      <DesignRange label="Ángulo del degradado" {...designLimits.angle} value={Math.round(gradientAngleOf(item))} unit="°"
        onChange={(angle) => change({ design: { ...design, angle } })} />
    </>}
    {acceptsHandDrawn(item) && (
      <label className="check">
        <input
          type="checkbox"
          checked={Boolean(design?.handDrawn)}
          onChange={(event) => {
            const { handDrawn: _drop, ...rest } = design ?? {};
            change({
              design: event.target.checked
                ? { ...rest, handDrawn: true }
                : (Object.keys(rest).length ? rest : undefined),
            });
          }}
        />
        Borde hecho a mano
      </label>
    )}
    {borderAvailable && <>
      <DesignRange label="Grosor del borde" {...badgeBorderLimits} step={0.5} value={borderWidth} unit=" px"
        onChange={(badgeBorderWidth) => change({ design: { ...design, badgeBorderWidth } })} />
      {borderWidth > 0 && <>
        <label className="color-line">
          Color del borde
          <input type="color" value={borderColor}
            onChange={(event) => change({ design: { ...design, badgeBorderColor: event.target.value } })} />
        </label>
        <BrandColorChoices value={borderColor} palette={palette} onPick={(badgeBorderColor) => change({ design: { ...design, badgeBorderColor } })} />
        <BorderGradientField item={item} change={change} palette={palette} showAngle={!gradient} />
        <label>
          Estilo del borde
          <select aria-label="Estilo del borde" value={design?.badgeBorderDash ?? "solid"}
            onChange={(event) => change({ design: { ...design, badgeBorderDash: event.target.value as BadgeBorderDash } })}>
            {badgeBorderDashes.map((dash) => <option key={dash} value={dash}>{badgeBorderDashLabels[dash]}</option>)}
          </select>
        </label>
      </>}
    </>}
  </>;
}
