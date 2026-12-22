import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  ArrowDownToLine,
  ArrowUpToLine,
} from "lucide-react";
import { TextDesignFields } from "./DesignFields";
import { NumberField } from "./NumberField";
import { TextBoxSuggestion } from "./TextBoxSuggestion";
import { fontNames, type LayerData } from "./model";
import { acceptsDecorativeText, decorativeTextPatch, isDecorativeText } from "./textDecorative";
import { acceptsTextBalance, isTextBalanced, textBalancePatch } from "./textBalance";
import { acceptsTextVerticalAlign, effectiveVerticalAlign } from "./textVerticalAlign";
import { acceptsItalic, changeLayerFont } from "./typography";
import { acceptsWordStyles } from "./wordStyles";

/** Ajusta fuente, tamaño y estilo desde la misma sección de texto del inspector. */
export function TypographyFields({ item, fontsReady, change }: {
  item: LayerData;
  fontsReady: boolean;
  change: (patch: Partial<LayerData>) => void;
}) {
  // Las opciones de alineación guardan los mismos valores que acepta la receta.
  const alignments = [
    { value: "left", label: "izquierda", icon: AlignLeft },
    { value: "center", label: "centro", icon: AlignCenter },
    { value: "right", label: "derecha", icon: AlignRight },
  ] as const;
  const verticalAlignments = [
    { value: "top", label: "arriba", icon: ArrowUpToLine },
    { value: "middle", label: "al centro vertical", icon: AlignVerticalJustifyCenter },
    { value: "bottom", label: "abajo", icon: ArrowDownToLine },
  ] as const;
  const italicAvailable = acceptsItalic(item);
  const currentVertical = effectiveVerticalAlign(item);
  return <>
    <label>
      Tipografía
      <select value={item.font} onChange={(event) => change(changeLayerFont(item, event.target.value as LayerData["font"]))}>
        {fontNames.map((font) => <option key={font}>{font}</option>)}
      </select>
    </label>
    <NumberField label="Tamaño" value={item.fontSize} min={1} max={8192} onChange={(fontSize) => change({ fontSize })} />
    {acceptsWordStyles(item) && <TextBoxSuggestion item={item} fontsReady={fontsReady} onApplyText={(text) => change({ text })} />}
    <div className="segments">
      <button type="button" aria-label="Negrita" aria-pressed={item.bold} onClick={() => change({ bold: !item.bold })}>
        <b>B</b>
      </button>
      {(item.kind === "text" || item.kind === "badge") && !item.assetId && (
        <button type="button" aria-label="Cursiva" aria-pressed={Boolean(item.italic)} disabled={!italicAvailable}
          title={italicAvailable ? "Cursiva" : "Esta fuente no tiene cursiva"} onClick={() => change({ italic: !item.italic })}>
          <i>I</i>
        </button>
      )}
      {alignments.map(({ value, label, icon: Icon }) => (
        <button type="button" key={value} aria-label={`Alinear ${label}`} aria-pressed={item.align === value} onClick={() => change({ align: value })}>
          <Icon size={16} />
        </button>
      ))}
    </div>
    {acceptsTextVerticalAlign(item) && (
      <div className="segments" role="group" aria-label="Alineación vertical">
        {verticalAlignments.map(({ value, label, icon: Icon }) => (
          <button
            type="button"
            key={value}
            aria-label={`Alinear ${label}`}
            aria-pressed={currentVertical === value}
            onClick={() => change({ design: { ...item.design, verticalAlign: value } })}
          >
            <Icon size={16} />
          </button>
        ))}
      </div>
    )}
    <TextDesignFields item={item} change={change} />
    {acceptsTextBalance(item) && (
      <label
        className="check"
        title="Reparte los saltos de renglón para que las líneas tengan un ancho parecido sin aumentar el total de renglones."
      >
        <input
          type="checkbox"
          checked={isTextBalanced(item)}
          onChange={(event) => change(textBalancePatch(item, event.target.checked))}
        />
        Equilibrar renglones
      </label>
    )}
    {acceptsDecorativeText(item) && (
      <label
        className="check"
        title="Marca este texto como fondo decorativo o marca de agua: omite avisos de contraste, cobertura y margen de seguridad."
      >
        <input
          type="checkbox"
          checked={isDecorativeText(item)}
          onChange={(event) => change(decorativeTextPatch(item, event.target.checked))}
        />
        Texto decorativo de fondo
      </label>
    )}
    <details className="font-note">
      <summary>Fuentes del anuncio</summary>
      Qroma dibuja con sus propios archivos de fuentes para conservar los renglones al abrir o exportar en otro equipo.
    </details>
  </>;
}
