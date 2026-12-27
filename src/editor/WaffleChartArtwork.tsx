import { Group, Rect, Text } from "react-konva";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { waffleChartGeometry } from "./waffleChartGeometry";

/**
 * Dibuja la gráfica editorial `waffleChart` (cuadrícula 10×10 = 100 celdas) en Konva:
 * celdas redondeadas llenadas de abajo hacia arriba y leyenda adaptativa con porcentajes exactos.
 */
export function WaffleChartArtwork({ item }: { item: LayerData }) {
  const geo = waffleChartGeometry(item);
  const fontFamily = canvasFont(item.font);

  return (
    <Group listening={false}>
      {geo.tiles.map((tile) => (
        <Rect
          key={`wf-${tile.index}`}
          x={tile.x}
          y={tile.y}
          width={tile.size}
          height={tile.size}
          cornerRadius={tile.radius}
          fill={tile.color}
        />
      ))}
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
