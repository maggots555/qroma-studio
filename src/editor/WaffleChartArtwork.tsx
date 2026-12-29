import { Group, Rect, Text } from "react-konva";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { staggeredItemReveal } from "./motionGeometry";
import { waffleChartGeometry } from "./waffleChartGeometry";

/**
 * Dibuja la gráfica editorial `waffleChart` (cuadrícula 10×10 = 100 celdas) en Konva:
 * celdas redondeadas llenadas de abajo hacia arriba y leyenda adaptativa con porcentajes exactos.
 */
export function WaffleChartArtwork({ item, reveal = 1 }: { item: LayerData; reveal?: number }) {
  const geo = waffleChartGeometry(item);
  const fontFamily = canvasFont(item.font);
  const safeReveal = Math.max(0, Math.min(1, Number.isFinite(reveal) ? reveal : 1));

  return (
    <Group listening={false}>
      {geo.tiles.map((tile) => {
        // Ola escalonada de abajo hacia arriba (65 % del recorrido para escalonar las 100 celdas).
        const factor = safeReveal >= 1 ? 1 : staggeredItemReveal(safeReveal, tile.index, geo.tiles.length, 0.65);
        if (factor <= 0.01) return null;
        const scale = safeReveal >= 1 ? 1 : 0.55 + 0.45 * factor;
        const size = tile.size * scale;
        const pad = (tile.size - size) / 2;
        return (
          <Rect
            key={`wf-${tile.index}`}
            x={tile.x + pad}
            y={tile.y + pad}
            width={size}
            height={size}
            cornerRadius={tile.radius * scale}
            fill={tile.color}
            opacity={factor}
          />
        );
      })}
      {geo.legendItems.length > 0 && (
        <Group>
          {geo.legendItems.map((entry) => (
            <Group key={`wf-leg-${entry.index}`} x={entry.x} y={entry.y}>
              <Rect
                x={0}
                y={Math.max(0, (entry.fontSize * 1.15 - entry.swatchSize) / 2)}
                width={entry.swatchSize}
                height={entry.swatchSize}
                cornerRadius={Math.max(2, entry.swatchSize * 0.25)}
                fill={entry.color}
              />
              <Text
                x={entry.swatchSize + 6}
                y={0}
                width={entry.textWidth}
                text={entry.text}
                fontFamily={fontFamily}
                fontSize={entry.fontSize}
                fill={geo.legendTextColor}
                align="left"
                wrap="none"
                ellipsis
              />
            </Group>
          ))}
        </Group>
      )}
    </Group>
  );
}
