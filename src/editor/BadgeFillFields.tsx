import { DesignRange } from "./DesignFields";
import { BrandColorChoices } from "./BrandColorChoices";
import { defaultGradientEnd, designLimits, gradientAngleOf } from "./designs";
import { acceptsBadgeGradient } from "./gradientFill";
import { acceptsBadgeBorder, badgeBorderDashes, badgeBorderDashLabels, badgeBorderLimits, type BadgeBorderDash } from "./badgeBorder";
import type { LayerData, PaletteAgreement } from "./model";

/** Edita el borde, el color sólido o los dos colores y el ángulo del distintivo seleccionado. */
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
  return <>
    {available && <label>
      Relleno del distintivo
      <select value={gradient ? "gradient" : "solid"}
        onChange={(event) => change({ design: { ...design, gradientFill: event.target.value === "gradient" } })}>
        <option value="solid">Sólido</option>
        <option value="gradient">Degradado</option>
      </select>
    </label>}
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
