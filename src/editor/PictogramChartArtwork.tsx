import { Group, Path, Rect, Text } from "react-konva";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { pictogramChartGeometry } from "./pictogramChartGeometry";

/**
 * Dibuja la gráfica pictórica (`pictogramChart` / matriz de íconos) usando siluetas vectoriales
 * normalizadas en `100 × 100` y leyenda opcional debajo.
 */
export function PictogramChartArtwork({ item }: { item: LayerData }) {
  const geo = pictogramChartGeometry(item);
  const fontFamily = canvasFont(item.font);
  return (
    <Group listening={false}>
      {geo.cells.map((cell) => {
        const scale = cell.size / 100;
        return (
          <Path
            key={`pic-${cell.index}`}
            x={cell.x}
            y={cell.y}
            scaleX={scale}
            scaleY={scale}
            data={geo.path}
            fill={cell.color}
          />
        );
      })}
      {geo.legendItems.map((entry) => (
        <Group key={`pic-leg-${entry.index}`} x={entry.x} y={entry.y}>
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
  );
}
