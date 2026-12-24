import { useState } from "react";
import type { LayerData, PaletteAgreement } from "./model";
import { NumberField } from "./NumberField";
import {
  resolveWordStyles, styleWord, textLineWordRanges, textWords, wordUnderlineStyleLabels, wordUnderlineStyles,
  type WordFormat, type WordFormatPatch, type WordUnderlineStyle,
} from "./wordStyles";
import { BrandColorChoices } from "./BrandColorChoices";
import { defaultTextShadowColor } from "./textEffects";
import { defaultTextHighlightColor } from "./textHighlight";
import { resolveWordUnderlineColor } from "./wordTextDecoration";
import { acceptsItalic } from "./typography";

type WordStyleScope = "word" | "range" | "line";

/** Resume el texto de un renglón para mostrarlo limpio dentro del selector del inspector. */
function linePreview(text: string): string {
  const compact = text.trim().replace(/\s+/g, " ");
  return compact.length > 36 ? `${compact.slice(0, 35)}…` : compact;
}

/** Devuelve el valor de una propiedad solo cuando todas las palabras elegidas coinciden en él. */
function sharedWordValue<Key extends keyof WordFormat>(
  entries: ReadonlyArray<WordFormat | undefined>,
  key: Key,
): WordFormat[Key] | undefined {
  if (!entries.length) return undefined;
  const first = entries[0]?.[key];
  return entries.every((entry) => entry?.[key] === first) ? first : undefined;
}

/**
 * Selecciona una palabra, un rango de palabras o un renglón escrito completo del contenido
 * y ajusta su apariencia sin separarlo de la capa.
 */
export function WordStyleFields({ item, change, palette }: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
}) {
  const [scope, setScope] = useState<WordStyleScope>("word");
  const [selection, setSelection] = useState(0);
  const [rangeEnd, setRangeEnd] = useState(0);
  const [lineSelection, setLineSelection] = useState(0);
  const words = textWords(item.text);
  if (!words.length) return <p className="layer-layout-hint">Escribe el contenido para elegir una palabra.</p>;

  // Mantiene elecciones válidas cuando el texto se acorta o cambia de renglones.
  const index = Math.min(selection, words.length - 1);
  const endIndex = Math.max(index, Math.min(rangeEnd, words.length - 1));
  const nonEmptyLines = textLineWordRanges(item.text).filter((entry) => entry.indices.length > 0);
  const activeLine = nonEmptyLines.find((entry) => entry.line === lineSelection) ?? nonEmptyLines[0];

  const targetIndices = scope === "line" && activeLine
    ? activeLine.indices
    : scope === "range"
      ? Array.from({ length: endIndex - index + 1 }, (_, offset) => index + offset)
      : [index];

  const resolved = resolveWordStyles(item.text, item.wordStyles);
  const selectedStyles = targetIndices.map((position) => resolved.get(position));
  const hasAnyStyle = selectedStyles.some(Boolean);
  const primary = selectedStyles[0];
  const sharedInk = sharedWordValue(selectedStyles, "ink") ?? primary?.ink;
  const sharedBold = sharedWordValue(selectedStyles, "bold");
  const sharedItalic = sharedWordValue(selectedStyles, "italic");
  const sharedFontSize = sharedWordValue(selectedStyles, "fontSize") ?? primary?.fontSize;
  const sharedHighlight = sharedWordValue(selectedStyles, "highlight");
  const anyHighlight = selectedStyles.some((entry) => Boolean(entry?.highlight));
  const sharedUnderline = sharedWordValue(selectedStyles, "underline");
  const sharedUnderlineColor = sharedWordValue(selectedStyles, "underlineColor");
  const effectiveUnderlineColor = sharedUnderline
    ? resolveWordUnderlineColor(sharedUnderline, sharedInk ?? item.ink, sharedUnderlineColor)
    : (sharedUnderlineColor ?? sharedInk ?? item.ink);
  const sharedStrike = sharedWordValue(selectedStyles, "strike");
  const sharedShadow = sharedWordValue(selectedStyles, "shadowColor");
  const hasLayerShadow = (item.design?.textShadowOpacity ?? 0) > 0;
  const wordShadowMode = sharedShadow === undefined ? "" : sharedShadow === "none" ? "none" : "custom";
  const defaultWordShadow = item.design?.textShadowColor ?? defaultTextShadowColor;
  const restoreLabel = scope === "line"
    ? "Restaurar estilo del renglón"
    : scope === "range"
      ? "Restaurar estilo del rango"
      : "Restaurar estilo de la palabra";

  /** Aplica el cambio a todo el tramo seleccionado o restaura sus valores de capa en un solo paso. */
  function apply(patch: WordFormatPatch | null) {
    change({ wordStyles: styleWord(item, targetIndices, patch) });
  }

  return <>
    <label>
      Aplicar a
      <select
        value={scope}
        onChange={(event) => {
          const next = event.target.value as WordStyleScope;
          setScope(next);
          if (next === "range" && rangeEnd < index) setRangeEnd(Math.min(words.length - 1, index + 1));
          if (next === "line" && activeLine) setLineSelection(activeLine.line);
        }}
      >
        <option value="word">Una palabra</option>
        <option value="range">Frase o rango</option>
        <option value="line">Renglón completo</option>
      </select>
    </label>
    {scope === "word" && (
      <label>
        Palabra del texto
        <select value={index} onChange={(event) => setSelection(Number(event.target.value))}>
          {words.map((word, position) => <option key={position} value={position}>{position + 1} · {word}</option>)}
        </select>
      </label>
    )}
    {scope === "range" && (
      <>
        <label>
          Desde la palabra
          <select
            value={index}
            onChange={(event) => {
              const nextStart = Number(event.target.value);
              setSelection(nextStart);
              if (rangeEnd < nextStart) setRangeEnd(nextStart);
            }}
          >
            {words.map((word, position) => <option key={position} value={position}>{position + 1} · {word}</option>)}
          </select>
        </label>
        <label>
          Hasta la palabra
          <select
            value={endIndex}
            onChange={(event) => setRangeEnd(Math.max(index, Number(event.target.value)))}
          >
            {words.slice(index).map((word, offset) => {
              const position = index + offset;
              return <option key={position} value={position}>{position + 1} · {word}</option>;
            })}
          </select>
        </label>
      </>
    )}
    {scope === "line" && activeLine && (
      <label>
        Renglón del texto
        <select value={activeLine.line} onChange={(event) => setLineSelection(Number(event.target.value))}>
          {nonEmptyLines.map((entry) => (
            <option key={entry.line} value={entry.line}>
              Renglón {entry.line + 1} · {linePreview(entry.text)}
            </option>
          ))}
        </select>
      </label>
    )}
    <label className="color-line">
      Color de la palabra
      <input type="color" value={sharedInk ?? item.ink} onChange={(event) => apply({ ink: event.target.value })} />
    </label>
    <BrandColorChoices value={sharedInk ?? item.ink} palette={palette} onPick={(hex) => apply({ ink: hex })} />
    <label>
      Peso de la palabra
      <select value={sharedBold === undefined ? "" : sharedBold ? "bold" : "regular"}
        onChange={(event) => apply({ bold: event.target.value === "" ? null : event.target.value === "bold" })}>
        <option value="">Usar el peso de la capa</option>
        <option value="regular">Normal</option>
        <option value="bold">Negrita</option>
      </select>
    </label>
    {acceptsItalic(item) && <label>
      Cursiva de la palabra
      <select value={sharedItalic === undefined ? "" : sharedItalic ? "italic" : "normal"}
        onChange={(event) => apply({ italic: event.target.value === "" ? null : event.target.value === "italic" })}>
        <option value="">Heredar de la capa</option>
        <option value="normal">Normal</option>
        <option value="italic">Cursiva</option>
      </select>
    </label>}
    <NumberField key={`${scope}-${targetIndices[0]}-${targetIndices[targetIndices.length - 1]}`} label="Tamaño de la palabra" min={1} max={8192} value={sharedFontSize ?? item.fontSize}
      onChange={(fontSize) => apply({ fontSize })} />
    <label>
      Subrayado de la palabra
      <select
        aria-label="Subrayado de la palabra"
        value={sharedUnderline ?? ""}
        onChange={(event) => {
          const next = event.target.value;
          apply(next === "" ? { underline: null, underlineColor: null } : { underline: next as WordUnderlineStyle });
        }}
      >
        <option value="">Sin subrayado</option>
        {wordUnderlineStyles.map((style) => (
          <option key={style} value={style}>{wordUnderlineStyleLabels[style]}</option>
        ))}
      </select>
    </label>
    {(sharedUnderline || selectedStyles.some((entry) => Boolean(entry?.underline))) && (
      <>
        <label className="color-line">
          Color del subrayado
          <input
            type="color"
            aria-label="Color del subrayado"
            value={effectiveUnderlineColor}
            onChange={(event) => apply({ underlineColor: event.target.value })}
          />
        </label>
        <BrandColorChoices value={effectiveUnderlineColor} palette={palette} onPick={(underlineColor) => apply({ underlineColor })} />
      </>
    )}
    <label className="check">
      <input
        type="checkbox"
        checked={Boolean(sharedStrike)}
        onChange={(event) => apply({ strike: event.target.checked ? true : null })}
      />
      Tachar palabra
    </label>
    <label className="check">
      <input
        type="checkbox"
        checked={Boolean(sharedHighlight)}
        onChange={(event) => apply({ highlight: event.target.checked ? (sharedHighlight ?? primary?.highlight ?? defaultTextHighlightColor) : null })}
      />
      Resaltar palabra
    </label>
    {(sharedHighlight || anyHighlight) && (
      <>
        <label className="color-line">
          Color del resaltado de palabra
          <input
            type="color"
            aria-label="Color del resaltado de palabra"
            value={sharedHighlight ?? primary?.highlight ?? defaultTextHighlightColor}
            onChange={(event) => apply({ highlight: event.target.value })}
          />
        </label>
        <BrandColorChoices value={sharedHighlight ?? primary?.highlight ?? defaultTextHighlightColor} palette={palette} onPick={(highlight) => apply({ highlight })} />
      </>
    )}
    {(hasLayerShadow || selectedStyles.some((entry) => entry?.shadowColor !== undefined)) && (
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
        {wordShadowMode === "custom" && sharedShadow && (
          <>
            <label className="color-line">
              Color de sombra de la palabra
              <input
                type="color"
                aria-label="Color de sombra de la palabra"
                value={sharedShadow}
                onChange={(event) => apply({ shadowColor: event.target.value })}
              />
            </label>
            <BrandColorChoices value={sharedShadow} palette={palette} onPick={(shadowColor) => apply({ shadowColor })} />
          </>
        )}
      </>
    )}
    <button type="button" disabled={!hasAnyStyle} onClick={() => apply(null)}>{restoreLabel}</button>
  </>;
}
