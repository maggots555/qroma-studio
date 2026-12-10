import { BrandColorChoices } from "./BrandColorChoices";
import { DesignRange } from "./DesignFields";
import type { LayerData, PaletteAgreement } from "./model";
import {
  acceptsTextHighlight,
  defaultTextHighlightColor,
  textHighlightLimits,
} from "./textHighlight";

/**
 * Controles del inspector para activar y teñir el resaltado de fondo por renglón en capas de texto.
 * Permite crear el estilo clásico de subtítulos y memes con pastillas ajustadas al ancho de cada línea.
 */
export function TextHighlightFields({
  item,
  change,
  palette,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
}) {
  if (!acceptsTextHighlight(item)) return null;
  const design = item.design;
  const opacity = design?.textHighlightOpacity ?? 0;
  const color = design?.textHighlightColor ?? defaultTextHighlightColor;
  return (
    <>
      <DesignRange
        label="Resaltado por renglón"
        min={textHighlightLimits.min * 100}
        max={textHighlightLimits.max * 100}
        value={Math.round(opacity * 100)}
        unit=" %"
        onChange={(percent) => change({
          design: {
            ...design,
            textHighlightOpacity: percent / 100,
            ...(percent > 0 && !design?.textHighlightColor && { textHighlightColor: defaultTextHighlightColor }),
          },
        })}
      />
      {opacity > 0 && (
        <>
          <label className="color-line">
            Color del resaltado
            <input
              type="color"
              aria-label="Color del resaltado"
              value={color}
              onChange={(event) => change({ design: { ...design, textHighlightColor: event.target.value } })}
            />
          </label>
          <BrandColorChoices
            value={color}
            palette={palette}
            onPick={(textHighlightColor) => change({ design: { ...design, textHighlightColor } })}
          />
        </>
      )}
    </>
  );
}
