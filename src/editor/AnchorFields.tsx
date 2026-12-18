import { useEffect, useState } from "react";
import { loadCanvasFonts } from "./fonts";
import type { AnchorPlace, AnchorSide, InsetSide } from "./layerLayout";
import type { LayerData } from "./model";
import { NumberField } from "./NumberField";
import { contentZoneOptionsFor, layerContentBounds, type ContentZoneName } from "./shapeContentBox";
import { anchorLayerPatch, localWordBoxes } from "./textMeasure";
import { acceptsWordStyles } from "./wordStyles";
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
  onMove: (patch: { x: number; y: number; width?: number; height?: number }) => void;
}) {
  const others = layers.filter((layer) => layer.id !== item.id && layer.visible);
  const [targetId, setTargetId] = useState(others[0]?.id ?? "");
  const [place, setPlace] = useState<AnchorPlace>("outside");
  const [side, setSide] = useState<InsetSide>("right");
  const [gap, setGap] = useState(8);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [fit, setFit] = useState(false);
  const [word, setWord] = useState("");
  const [zone, setZone] = useState<ContentZoneName | "">("");
  const [fontsReady, setFontsReady] = useState(false);
  const target = others.find((layer) => layer.id === targetId) ?? others[0];
  // Las palabras se ofrecen cuando la referencia es texto o distintivo sin imagen. El resto usa la caja completa.
  const words = fontsReady && target && acceptsWordStyles(target) ? localWordBoxes(target) : [];
  // Zonas interiores nombradas para formas compuestas (ej. main/stub en ticket o window/caption en polaroidFrame).
  const zones = target && place === "inside" && word === "" ? contentZoneOptionsFor(target) : [];
  const activeZone = zones.some((option) => option.id === zone) ? zone as ContentZoneName : zones[0]?.id;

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
  const canFitInside = place === "inside" && side === "center";
  const margin = place === "inside" && (side !== "center" || fit);
  const usesInnerContentBox = Boolean(target && place === "inside" && word === "" && layerContentBounds(target));
  if (!target) return null;

  /** Aplica el anclaje una sola vez. Escribe X e Y (sumando el desfase fino), y ancho/alto si está activo el ajuste interior. */
  function apply() {
    const chosen = word === "" ? undefined : Number(word);
    onMove(anchorLayerPatch(item, target, layers, {
      side, place, gap, word: chosen, zone: activeZone, fit: canFitInside && fit, offsetX, offsetY,
    }));
  }

  return (
    <div className="anchor-fields">
      <label>
        Anclar a
        <select aria-label="Capa de referencia" value={target.id} onChange={(event) => {
          setTargetId(event.target.value);
          setWord("");
          setZone("");
        }}>
          {others.map((layer) => <option key={layer.id} value={layer.id}>{layer.name}</option>)}
        </select>
      </label>
      <label>
        Lugar
        <select aria-label="Lugar del anclaje" value={place} onChange={(event) => {
          const next = event.target.value as AnchorPlace;
          setPlace(next);
          // Centro no existe por fuera. Al salir, vuelve al lado derecho y apaga el ajuste interior.
          if (next === "outside" && side === "center") setSide("right");
          if (next !== "inside") {
            setFit(false);
            setZone("");
          }
        }}>
          <option value="outside">Por fuera</option>
          <option value="inside">Por dentro</option>
        </select>
      </label>
      <label>
        Lado
        <select aria-label="Lado del anclaje" value={side} onChange={(event) => {
          const next = event.target.value as InsetSide;
          setSide(next);
          if (next !== "center") setFit(false);
        }}>
          {sides.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
      </label>
      {zones.length > 0 && activeZone && (
        <label>
          Zona interior
          <select aria-label="Zona interior de referencia" value={activeZone} onChange={(event) => setZone(event.target.value as ContentZoneName)}>
            {zones.map((option) => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </select>
        </label>
      )}
      {canFitInside && (
        <label className="check">
          <input type="checkbox" checked={fit} onChange={(event) => setFit(event.target.checked)} />
          Ajustar al tamaño interior
        </label>
      )}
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
      {(side !== "center" || fit) && (
        <NumberField label={margin ? "Margen" : "Separación"} value={gap} min={0} max={8192} onChange={setGap} />
      )}
      <NumberField label="Desfase X" value={offsetX} min={-8192} max={8192} onChange={setOffsetX} />
      <NumberField label="Desfase Y" value={offsetY} min={-8192} max={8192} onChange={setOffsetY} />
      <button type="button" onClick={apply}>Anclar</button>
      <p className="anchor-note">
        {usesInnerContentBox
          ? "Usa la zona útil interior de esta forma (sin borde, relleno ni picos). Si la mueves, ancla de nuevo."
          : place === "inside"
            ? "Escribe la posición dentro de la referencia. Si la mueves, ancla de nuevo."
            : "Escribe la posición. Si mueves la referencia, ancla de nuevo."}
      </p>
    </div>
  );
}
