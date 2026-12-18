import { useMemo } from "react";
import { findTextInsideBubble, fitBubbleAndTextPatches } from "./bubbleFit";
import {
  bubbleTailOffsetLimits,
  bubbleTailSideLabels,
  bubbleTailSides,
  defaultBubbleTailOffset,
  defaultBubbleTailSide,
  type BubbleTailSide,
} from "./bubbleGeometry";
import { BubbleOverlapNotice } from "./BubbleOverlapNotice";
import { DesignRange } from "./DesignFields";
import type { LayerData } from "./model";
import { recommendTextBox } from "./textFit";

/**
 * Controles del inspector para orientar y desplazar la cola de los globos
 * de diálogo (`speechBubble`), pensamiento (`thoughtBubble`) y grito (`shoutBubble`),
 * además del ajuste rápido del tamaño del globo al texto colocado en su interior.
 */
export function BubbleFields({
  item,
  layers,
  fontsReady = false,
  change,
  patchLayers,
}: {
  item: LayerData;
  layers?: readonly LayerData[];
  fontsReady?: boolean;
  change: (patch: Partial<LayerData>) => void;
  patchLayers?: (updates: ReadonlyArray<{ id: string; patch: Partial<LayerData> }>) => void;
}) {
  const side: BubbleTailSide = item.design?.bubbleTailSide ?? defaultBubbleTailSide;
  const offset = item.design?.bubbleTailOffset ?? defaultBubbleTailOffset;
  // Detecta si hay un texto visible encima del globo para ofrecer el ajuste automático de tamaño.
  const innerText = useMemo(() => (layers ? findTextInsideBubble(item, layers) : null), [item, layers]);
  const recommended = useMemo(
    () => (innerText && fontsReady ? recommendTextBox(innerText) : null),
    [innerText, fontsReady],
  );

  /** Redimensiona el globo alrededor del texto interior y, si el texto estaba encogido, expande también su caja en el mismo paso. */
  function fitToInnerText() {
    if (!innerText) return;
    const fitted = fitBubbleAndTextPatches(item, innerText, recommended);
    if (fitted.text && patchLayers) {
      patchLayers([
        { id: item.id, patch: fitted.bubble },
        { id: fitted.text.id, patch: fitted.text.patch },
      ]);
      return;
    }
    change(fitted.bubble);
  }

  return (
    <>
      <label>
        Dirección de cola
        <select
          value={side}
          onChange={(event) => {
            const next = bubbleTailSides.find((value) => value === event.target.value);
            if (!next) return;
            change({ design: { ...item.design, bubbleTailSide: next } });
          }}
        >
          {bubbleTailSides.map((value) => (
            <option key={value} value={value}>{bubbleTailSideLabels[value]}</option>
          ))}
        </select>
      </label>
      {side !== "none" && (
        <DesignRange
          label="Posición de cola"
          min={bubbleTailOffsetLimits.min}
          max={bubbleTailOffsetLimits.max}
          value={Math.round(offset)}
          unit=" %"
          onChange={(bubbleTailOffset) => change({ design: { ...item.design, bubbleTailOffset } })}
        />
      )}
      {innerText && (
        <>
          <button type="button" className="full" onClick={fitToInnerText}>
            Ajustar globo al texto
          </button>
          {recommended && (
            <small>
              El texto interior se encogió; este botón ajusta el globo y su caja de texto juntos.
            </small>
          )}
        </>
      )}
      <BubbleOverlapNotice item={item} layers={layers} change={change} patchLayers={patchLayers} />
    </>
  );
}
