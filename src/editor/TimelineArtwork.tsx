import { Circle, Group, Line, Text } from "react-konva";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { timelineGeometry } from "./timelineGeometry";

/**
 * Dibuja la forma paramétrica `timeline` (línea de tiempo horizontal o vertical) con un solo
 * trazado Konva compartido entre el lienzo interactivo, `qroma_medir` y la exportación PNG.
 */
export function TimelineArtwork({ item }: { item: LayerData }) {
  const geo = timelineGeometry(item);
  const fontFamily = canvasFont(item.font);
  return (
    <Group listening={false}>
      <Line
        points={geo.linePoints}
        stroke={geo.lineColor}
        strokeWidth={geo.strokeWidth}
        lineCap="round"
        opacity={0.75}
      />
      {geo.nodes.map((node) => (
        <Group key={`tl-${node.index}`}>
          {node.tickPoints && (
            <Line
              points={node.tickPoints}
              stroke={node.color}
              strokeWidth={2}
              lineCap="round"
              opacity={0.55}
            />
          )}
          <Circle
            x={node.nodeX}
            y={node.nodeY}
            radius={geo.nodeRadius}
            fill={node.color}
            stroke="#ffffff"
            strokeWidth={Math.max(2, Math.round(geo.nodeRadius * (geo.numbered ? 0.16 : 0.25)))}
          />
          {geo.numbered && (
            <Text
              x={node.nodeX - geo.nodeRadius}
              y={node.nodeY - geo.numberFontSize * 0.52}
              width={geo.nodeRadius * 2}
              text={String(node.index + 1)}
              fontFamily={fontFamily}
              fontSize={geo.numberFontSize}
              fontStyle="bold"
              fill={node.numberColor ?? "#ffffff"}
              align="center"
              wrap="none"
            />
          )}
          <Text
            x={node.textX}
            y={node.textY}
            width={node.textWidth}
            text={node.date}
            fontFamily={fontFamily}
            fontSize={node.dateFontSize}
            fontStyle="bold"
            fill={node.color}
            align={node.textAlign}
            wrap="none"
            ellipsis
          />
          <Text
            x={node.textX}
            y={node.textY + node.dateFontSize * 1.24}
            width={node.textWidth}
            text={node.title}
            fontFamily={fontFamily}
            fontSize={node.titleFontSize}
            fontStyle="bold"
            fill={geo.textColor}
            align={node.textAlign}
            lineHeight={1.15}
            wrap="word"
          />
          {node.detail && (
            <Text
              x={node.textX}
              y={node.textY + node.dateFontSize * 1.24 + node.titleFontSize * 1.32}
              width={node.textWidth}
              text={node.detail}
              fontFamily={fontFamily}
              fontSize={node.detailFontSize}
              fill={geo.textColor}
              opacity={0.82}
              align={node.textAlign}
              lineHeight={1.18}
              wrap="word"
            />
          )}
        </Group>
      ))}
    </Group>
  );
}
