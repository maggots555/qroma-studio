import { Group, Path, Rect, Text } from "react-konva";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { staggeredItemReveal } from "./motionGeometry";
import { pictogramChartGeometry } from "./pictogramChartGeometry";

/**
 * Dibuja la gráfica pictórica (`pictogramChart` / matriz de íconos) usando siluetas vectoriales
 * normalizadas en `100 × 100` y leyenda opcional debajo.
 */
export function PictogramChartArtwork({ item, reveal = 1 }: { item: LayerData; reveal?: number }) {
  const geo = pictogramChartGeometry(item);
  const fontFamily = canvasFont(item.font);
  const safeReveal = Math.max(0, Math.min(1, Number.isFinite(reveal) ? reveal : 1));
  return (
    <Group listening={false}>
      {geo.cells.map((cell) => {
        const factor = safeReveal >= 1 ? 1 : staggeredItemReveal(safeReveal, cell.index, geo.cells.length, 0.62);
        if (factor <= 0.01) return null;
        const sizeScale = safeReveal >= 1 ? 1 : 0.55 + 0.45 * factor;
        const pad = (cell.size * (1 - sizeScale)) / 2;
        const scale = (cell.size * sizeScale) / 100;
        return (
          <Path
            key={`pic-${cell.index}`}
            x={cell.x + pad}
            y={cell.y + pad}
            scaleX={scale}
            scaleY={scale}
            data={geo.path}
            fill={cell.color}
            opacity={factor}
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
