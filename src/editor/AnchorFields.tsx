import { useEffect, useState } from "react";
import { loadCanvasFonts } from "./fonts";
import { anchorOrigin, insetOrigin, layerSelectionBounds, type AnchorPlace, type AnchorSide, type InsetSide } from "./layerLayout";
import { isConnector } from "./connectors";
import type { LayerData } from "./model";
import { NumberField } from "./NumberField";
import { localWordBoxes, referenceBox } from "./textMeasure";
import "./AnchorFields.css";

const outsideSides: { id: AnchorSide; label: string }[] = [
  { id: "left", label: "Izquierda" },
  { id: "right", label: "Derecha" },
  { id: "top", label: "Arriba" },
  { id: "bottom", label: "Abajo" },
];
const insideSides: { id: InsetSide; label: string }[] = [
  ...outsideSides,
  { id: "center", label: "Centro" },
];

/**
 * Coloca la capa seleccionada junto a otra, o dentro de ella con un margen, y escribe X e Y.
 * No guarda la relación: si después se mueve la referencia, hay que anclar otra vez.
 */
export function AnchorFields({
  item, layers, onMove,
}: {
  item: LayerData;
  layers: readonly LayerData[];
  onMove: (position: { x: number; y: number }) => void;
}) {
  const others = layers.filter((layer) => layer.id !== item.id && layer.visible);
  const [targetId, setTargetId] = useState(others[0]?.id ?? "");
  const [place, setPlace] = useState<AnchorPlace>("outside");
  const [side, setSide] = useState<InsetSide>("right");
  const [gap, setGap] = useState(8);
  const [word, setWord] = useState("");
  const [fontsReady, setFontsReady] = useState(false);
  const target = others.find((layer) => layer.id === targetId) ?? others[0];
  // Las palabras solo se ofrecen cuando la referencia es texto. El resto usa la caja completa.
  const words = fontsReady && target?.kind === "text" ? localWordBoxes(target) : [];

  useEffect(() => {
    let live = true;
    loadCanvasFonts().then(() => {
      if (live) setFontsReady(true);
    }).catch(() => {
      if (live) setFontsReady(false);
    });
    return () => {
      live = false;
    };
  }, []);

  const sides = place === "inside" ? insideSides : outsideSides;
  const margin = place === "inside" && side !== "center";
  if (!target) return null;

  /** Aplica el anclaje una sola vez. La capa queda en las coordenadas calculadas. */
  function apply() {
    const chosen = word === "" ? undefined : Number(word);
    const box = isConnector(target) ? layerSelectionBounds([target], layers)! : referenceBox(target, chosen, place);
    // Por dentro el número es el margen. En el centro no corre la capa: solo la deja en medio.
    const next = place === "inside"
      ? insetOrigin(item, box, side, gap)
      : anchorOrigin(item, box, side === "center" ? "right" : side, gap);
    onMove(next);
  }

  return (
    <div className="anchor-fields">
      <label>
        Anclar a
        <select aria-label="Capa de referencia" value={target.id} onChange={(event) => {
          setTargetId(event.target.value);
          setWord("");
        }}>
          {others.map((layer) => <option key={layer.id} value={layer.id}>{layer.name}</option>)}
        </select>
      </label>
      <label>
        Lugar
        <select aria-label="Lugar del anclaje" value={place} onChange={(event) => {
          const next = event.target.value as AnchorPlace;
          setPlace(next);
          // Centro no existe por fuera. Al salir, vuelve al lado derecho.
          if (next === "outside" && side === "center") setSide("right");
        }}>
          <option value="outside">Por fuera</option>
          <option value="inside">Por dentro</option>
        </select>
      </label>
      <label>
        Lado
        <select aria-label="Lado del anclaje" value={side} onChange={(event) => setSide(event.target.value as InsetSide)}>
          {sides.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
      </label>
      {words.length > 0 && (
        <label>
          Palabra
          <select aria-label="Palabra de referencia" value={word} onChange={(event) => setWord(event.target.value)}>
            <option value="">Toda la capa</option>
            {words.map((entry) => (
              <option key={entry.index} value={entry.index}>{entry.index} · {entry.text}</option>
            ))}
          </select>
        </label>
      )}
      {side !== "center" && (
        <NumberField label={margin ? "Margen" : "Separación"} value={gap} min={0} max={8192} onChange={setGap} />
      )}
      <button type="button" onClick={apply}>Anclar</button>
      <p className="anchor-note">
        {place === "inside"
          ? "Escribe la posición dentro de la referencia. Si la mueves, ancla de nuevo."
          : "Escribe la posición. Si mueves la referencia, ancla de nuevo."}
      </p>
    </div>
  );
}
