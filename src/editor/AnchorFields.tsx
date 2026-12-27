import { useEffect, useState } from "react";
import type { AnchorOpaqueMap } from "./anchorBounds";
import { loadAnchorOpaqueMap } from "./anchorOpaque";
import { loadCanvasFonts } from "./fonts";
import type { AnchorPlace, AnchorSide, InsetSide } from "./layerLayout";
import type { LayerData } from "./model";
import { NumberField } from "./NumberField";
import { contentZoneOptionsFor, layerContentBounds, type ContentZoneName } from "./shapeContentBox";
import { anchorLayerPatch, localWordBoxes } from "./textMeasure";
import { acceptsWordStyles, resolveStyleWordIndices, textLineWordRanges } from "./wordStyles";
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
 * Admite anclar a la capa completa, a una subzona de una forma compuesta, o a una palabra,
 * frase o renglón de texto, pudiendo igualar el ancho exacto (`fitWidth`) para subrayados o resaltadores.
 * No guarda la relación: si después se mueve la referencia, hay que anclar otra vez.
 */
export function AnchorFields({
  item, layers, onMove,
}: {
  item: LayerData;
  layers: readonly LayerData[];
  onMove: (patch: { x: number; y: number; width?: number; height?: number; rotation?: number }) => void;
}) {
  const others = layers.filter((layer) => layer.id !== item.id && layer.visible);
  const [targetId, setTargetId] = useState(others[0]?.id ?? "");
  const [place, setPlace] = useState<AnchorPlace>("outside");
  const [side, setSide] = useState<InsetSide>("right");
  const [gap, setGap] = useState(8);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [fit, setFit] = useState(false);
  const [fitWidth, setFitWidth] = useState(false);
  const [matchRotation, setMatchRotation] = useState(false);
  // Guarda "" (toda la capa), "target:ink", "target:lastLine", un índice de palabra ("0", "1"...) o un renglón ("line:0"...).
  const [word, setWord] = useState("");
  const [phrase, setPhrase] = useState("");
  const [zone, setZone] = useState<ContentZoneName | "">("");
  const [fontsReady, setFontsReady] = useState(false);
  const [opaqueMap, setOpaqueMap] = useState<AnchorOpaqueMap | undefined>(undefined);
  const target = others.find((layer) => layer.id === targetId) ?? others[0];
  // Las palabras, renglones y frases se ofrecen cuando la referencia es texto o distintivo sin imagen.
  const isTextTarget = Boolean(target && acceptsWordStyles(target));
  const words = fontsReady && target && isTextTarget ? localWordBoxes(target) : [];
  const lineRanges = target && isTextTarget
    ? textLineWordRanges(target.text).filter((entry) => entry.indices.length > 0)
    : [];
  const trimmedPhrase = phrase.trim();
  // Comprueba en vivo que la frase escrita exista en el texto para avisar antes de pulsar «Anclar».
  let phraseError: string | null = null;
  if (trimmedPhrase && target && isTextTarget) {
    try {
      resolveStyleWordIndices(target.text, { match: trimmedPhrase });
    } catch (error) {
      phraseError = error instanceof Error ? error.message : String(error);
    }
  }
  const hasTextTargetSelection = Boolean(word !== "" || trimmedPhrase);
  // Zonas interiores nombradas para formas compuestas (ej. main/stub en ticket o window/caption en polaroidFrame).
  const zones = target && place === "inside" && !hasTextTargetSelection ? contentZoneOptionsFor(target) : [];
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

  // Carga la silueta visible real (opaqueBounds) en recortes transparentes para alinear edge y outside sin aire vacío.
  useEffect(() => {
    if (!target || place === "inside") {
      setOpaqueMap(undefined);
      return;
    }
    let live = true;
    loadAnchorOpaqueMap([item, target], place).then((loaded) => {
      if (live) setOpaqueMap(loaded);
    }).catch(() => {
      if (live) setOpaqueMap(undefined);
    });
    return () => {
      live = false;
    };
  }, [item.id, item.assetId, item.maskId, target?.id, target?.assetId, target?.maskId, place]);

  const sides = place === "inside" ? insideSides : outsideSides;
  const canFitInside = place === "inside" && side === "center";
  const effectiveFit = canFitInside && fit;
  const effectiveFitWidth = !effectiveFit && fitWidth;
  const margin = place === "inside" && (side !== "center" || effectiveFit || effectiveFitWidth);
  const usesInnerContentBox = Boolean(target && place === "inside" && !hasTextTargetSelection && layerContentBounds(target));
  if (!target) return null;

  /** Aplica el anclaje una sola vez. Escribe X e Y (sumando el desfase fino) y el tamaño si aplica fit o fitWidth. */
  function apply() {
    const match = trimmedPhrase || undefined;
    const isTarget = !match && word.startsWith("target:");
    const textTarget = isTarget ? (word.slice("target:".length) as "ink" | "lastLine") : undefined;
    const isLine = !match && !isTarget && word.startsWith("line:");
    const line = isLine ? Number(word.slice("line:".length)) : undefined;
    const chosenWord = !match && !isTarget && !isLine && word !== "" ? Number(word) : undefined;
    onMove(anchorLayerPatch(item, target, layers, {
      side,
      place,
      gap,
      word: chosenWord,
      match,
      line,
      textTarget,
      zone: activeZone,
      fit: effectiveFit,
      fitWidth: effectiveFitWidth,
      offsetX,
      offsetY,
      matchRotation,
      opaqueMap,
    }));
  }

  return (
    <div className="anchor-fields">
      <label>
        Anclar a
        <select aria-label="Capa de referencia" value={target.id} onChange={(event) => {
          setTargetId(event.target.value);
          setWord("");
          setPhrase("");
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
          // Centro solo existe por dentro. Al cambiar a borde o fuera, pasa a un lado válido y limpia fit/zona.
          if (next !== "inside" && side === "center") setSide(next === "edge" ? "top" : "right");
          if (next !== "inside") {
            setFit(false);
            setZone("");
          }
          // Al elegir «Sobre el borde» empieza en 0 px (centrado exacto); al entrar a «Por dentro» impide margen negativo.
          if (next === "edge" && place !== "edge") setGap(0);
          if (next === "inside" && gap < 0) setGap(0);
        }}>
          <option value="outside">Por fuera</option>
          <option value="edge">Sobre el borde</option>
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
          <input
            type="checkbox"
            checked={fit}
            onChange={(event) => {
              const checked = event.target.checked;
              setFit(checked);
              if (checked) setFitWidth(false);
            }}
          />
          Ajustar al tamaño interior
        </label>
      )}
      {!effectiveFit && (
        <label className="check" title="Iguala el ancho de la capa al ancho exacto de la palabra, frase, renglón o referencia conservando su altura.">
          <input
            type="checkbox"
            checked={fitWidth}
            onChange={(event) => setFitWidth(event.target.checked)}
          />
          Igualar ancho
        </label>
      )}
      <label className="check" title="Hereda la inclinación de la capa de referencia y calcula la posición dentro de su marco rotado.">
        <input
          type="checkbox"
          checked={matchRotation}
          onChange={(event) => setMatchRotation(event.target.checked)}
        />
        Seguir inclinación
      </label>
      {words.length > 0 && (
        <>
          <label>
            Palabra o renglón
            <select
              aria-label="Palabra de referencia"
              value={trimmedPhrase ? "" : word}
              onChange={(event) => {
                setWord(event.target.value);
                setPhrase("");
              }}
            >
              <option value="">Toda la capa</option>
              <optgroup label="Área dibujada">
                <option value="target:ink">Texto visible (sin aire de caja)</option>
                <option value="target:lastLine">Último renglón dibujado</option>
              </optgroup>
              {lineRanges.length > 1 && (
                <optgroup label="Renglones">
                  {lineRanges.map((entry) => (
                    <option key={`line:${entry.line}`} value={`line:${entry.line}`}>
                      Renglón {entry.line + 1} · {entry.text.trim().slice(0, 32)}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Palabras">
                {words.map((entry) => (
                  <option key={entry.index} value={entry.index}>{entry.index} · {entry.text}</option>
                ))}
              </optgroup>
            </select>
          </label>
          <label>
            Frase de referencia
            <input
              type="text"
              aria-label="Frase de referencia"
              placeholder="Ej. tres pasos claros"
              value={phrase}
              onChange={(event) => {
                setPhrase(event.target.value);
                if (event.target.value.trim()) setWord("");
              }}
            />
          </label>
          {phraseError && <p className="anchor-note">{phraseError}</p>}
        </>
      )}
      {(side !== "center" || effectiveFit || effectiveFitWidth) && (
        <NumberField
          label={margin ? "Margen" : place === "edge" ? "Ajuste del borde" : "Separación"}
          value={gap}
          min={place === "inside" ? 0 : -8192}
          max={8192}
          onChange={setGap}
        />
      )}
      <NumberField label="Desfase X" value={offsetX} min={-8192} max={8192} onChange={setOffsetX} />
      <NumberField label="Desfase Y" value={offsetY} min={-8192} max={8192} onChange={setOffsetY} />
      <button type="button" disabled={Boolean(phraseError)} onClick={apply}>Anclar</button>
      <p className="anchor-note">
        {usesInnerContentBox
          ? "Usa la zona útil interior de esta forma (sin borde, relleno ni picos). Si la mueves, ancla de nuevo."
          : place === "inside"
            ? "Escribe la posición dentro de la referencia. Si la mueves, ancla de nuevo."
            : place === "edge"
              ? opaqueMap
                ? "Centra la capa sobre el borde visible real (ignora el aire transparente del recorte). Si la mueves, ancla de nuevo."
                : "Centra la capa justo sobre el borde elegido (ideal para cintas o sellos). Si mueves la referencia, ancla de nuevo."
              : "Escribe la posición (separación negativa acerca o traslapa). Si mueves la referencia, ancla de nuevo."}
      </p>
    </div>
  );
}
