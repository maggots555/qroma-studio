import {
  bubbleTailOffsetLimits,
  bubbleTailSideLabels,
  bubbleTailSides,
  defaultBubbleTailOffset,
  defaultBubbleTailSide,
  type BubbleTailSide,
} from "./bubbleGeometry";
import { DesignRange } from "./DesignFields";
import type { LayerData } from "./model";

/**
 * Controles del inspector para orientar y desplazar la cola de los globos
 * de diálogo (`speechBubble`), pensamiento (`thoughtBubble`) y grito (`shoutBubble`).
 */
export function BubbleFields({
  item,
  change,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
}) {
  const side: BubbleTailSide = item.design?.bubbleTailSide ?? defaultBubbleTailSide;
  const offset = item.design?.bubbleTailOffset ?? defaultBubbleTailOffset;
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
    </>
  );
}
