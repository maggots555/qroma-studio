import { useState } from "react";
import type { LayerData, PaletteAgreement } from "./model";
import { NumberField } from "./NumberField";
import { resolveWordStyles, styleWord, textWords, type WordFormatPatch } from "./wordStyles";
import { BrandColorChoices } from "./BrandColorChoices";
import { defaultTextShadowColor } from "./textEffects";
import { defaultTextHighlightColor } from "./textHighlight";
import { acceptsItalic } from "./typography";

/** Selecciona una palabra del contenido y ajusta su apariencia sin separarla de la capa. */
export function WordStyleFields({ item, change, palette }: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
}) {
  const [selection, setSelection] = useState(0);
  const words = textWords(item.text);
  if (!words.length) return <p className="layer-layout-hint">Escribe el contenido para elegir una palabra.</p>;
  // Si se acorta el contenido, conserva una elección válida en el selector.
  const index = Math.min(selection, words.length - 1);
  const style = resolveWordStyles(item.text, item.wordStyles).get(index);
  const hasLayerShadow = (item.design?.textShadowOpacity ?? 0) > 0;
  const wordShadowMode = style?.shadowColor === undefined ? "" : style.shadowColor === "none" ? "none" : "custom";
  const defaultWordShadow = item.design?.textShadowColor ?? defaultTextShadowColor;

  /** Aplica solo el cambio de esta palabra o restaura todos sus valores de capa. */
  function apply(patch: WordFormatPatch | null) {
    change({ wordStyles: styleWord(item, index, patch) });
  }

  return <>
    <label>
      Palabra del texto
      <select value={index} onChange={(event) => setSelection(Number(event.target.value))}>
        {words.map((word, position) => <option key={position} value={position}>{position + 1} · {word}</option>)}
      </select>
    </label>
    <label className="color-line">
      Color de la palabra
      <input type="color" value={style?.ink ?? item.ink} onChange={(event) => apply({ ink: event.target.value })} />
    </label>
    <BrandColorChoices value={style?.ink ?? item.ink} palette={palette} onPick={(hex) => apply({ ink: hex })} />
    <label>
      Peso de la palabra
      <select value={style?.bold === undefined ? "" : style.bold ? "bold" : "regular"}
        onChange={(event) => apply({ bold: event.target.value === "" ? null : event.target.value === "bold" })}>
        <option value="">Usar el peso de la capa</option>
        <option value="regular">Normal</option>
        <option value="bold">Negrita</option>
      </select>
    </label>
    {acceptsItalic(item) && <label>
      Cursiva de la palabra
      <select value={style?.italic === undefined ? "" : style.italic ? "italic" : "normal"}
        onChange={(event) => apply({ italic: event.target.value === "" ? null : event.target.value === "italic" })}>
        <option value="">Heredar de la capa</option>
        <option value="normal">Normal</option>
        <option value="italic">Cursiva</option>
      </select>
    </label>}
    <NumberField key={index} label="Tamaño de la palabra" min={1} max={8192} value={style?.fontSize ?? item.fontSize}
      onChange={(fontSize) => apply({ fontSize })} />
    <label className="check">
      <input
        type="checkbox"
        checked={Boolean(style?.highlight)}
        onChange={(event) => apply({ highlight: event.target.checked ? (style?.highlight ?? defaultTextHighlightColor) : null })}
      />
      Resaltar palabra
    </label>
    {style?.highlight && (
      <>
        <label className="color-line">
          Color del resaltado de palabra
          <input
            type="color"
            aria-label="Color del resaltado de palabra"
            value={style.highlight}
            onChange={(event) => apply({ highlight: event.target.value })}
          />
        </label>
        <BrandColorChoices value={style.highlight} palette={palette} onPick={(highlight) => apply({ highlight })} />
      </>
    )}
    {(hasLayerShadow || style?.shadowColor !== undefined) && (
      <>
        <label>
          Sombra de la palabra
          <select
            value={wordShadowMode}
            onChange={(event) => {
              const mode = event.target.value;
              if (mode === "") apply({ shadowColor: null });
              else if (mode === "none") apply({ shadowColor: "none" });
              else apply({ shadowColor: defaultWordShadow });
            }}
          >
            <option value="">Heredar de la capa</option>
            <option value="none">Sin sombra</option>
            <option value="custom">Color propio</option>
          </select>
        </label>
        {wordShadowMode === "custom" && style?.shadowColor && (
          <>
            <label className="color-line">
              Color de sombra de la palabra
              <input
                type="color"
                aria-label="Color de sombra de la palabra"
                value={style.shadowColor}
                onChange={(event) => apply({ shadowColor: event.target.value })}
              />
            </label>
            <BrandColorChoices value={style.shadowColor} palette={palette} onPick={(shadowColor) => apply({ shadowColor })} />
          </>
        )}
      </>
    )}
    <button type="button" disabled={!style} onClick={() => apply(null)}>Restaurar estilo de la palabra</button>
  </>;
}
