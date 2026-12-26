import { Group, Rect, Text } from "react-konva";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { stackedBarGeometry } from "./stackedBarGeometry";

/**
 * Dibuja la barra apilada 100 % (`stackedBar`) con esquinas redondeadas recortadas, porcentajes
 * interiores de contraste automático y leyenda opcional cuando `chartLabels` está definido.
 */
export function StackedBarArtwork({ item }: { item: LayerData }) {
  const geo = stackedBarGeometry(item);
  const fontFamily = canvasFont(item.font);
  return (
    <Group listening={false}>
      <Group
        clipFunc={(ctx) => {
          ctx.beginPath();
          ctx.roundRect(geo.barX, geo.barY, geo.barW, geo.barH, geo.radius);
        }}
      >
        {geo.segments.map((seg) => (
          <Group key={`sb-${seg.index}`}>
            <Rect
              x={seg.x}
              y={seg.y}
              width={seg.width + 0.5}
              height={seg.height + 0.5}
              fill={seg.color}
            />
            {seg.showInlineText && (
              <Text
                x={seg.x}
                y={seg.y + (seg.height - geo.valueFontSize * 1.15) / 2}
                width={seg.width}
                text={seg.percentText}
                fontFamily={fontFamily}
                fontSize={geo.valueFontSize}
                fontStyle="bold"
                fill={seg.textColor}
                align="center"
                wrap="none"
              />
            )}
          </Group>
        ))}
      </Group>
      {geo.strokeWidth > 0 && (
        <Rect
          x={geo.barX + geo.strokeWidth / 2}
          y={geo.barY + geo.strokeWidth / 2}
          width={Math.max(1, geo.barW - geo.strokeWidth)}
          height={Math.max(1, geo.barH - geo.strokeWidth)}
          cornerRadius={geo.radius}
          stroke={geo.strokeColor}
          strokeWidth={geo.strokeWidth}
        />
      )}
      {geo.legendItems.map((entry) => (
        <Group key={`sb-leg-${entry.index}`} x={entry.x} y={entry.y}>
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
