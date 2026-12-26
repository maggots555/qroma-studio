import { Circle, Group, Line, Rect, Text } from "react-konva";
import type { PositionedChartCallout } from "./chartCallouts";

/**
 * Dibuja las anotaciones nativas (`design.chartCallouts`) sobre gráficas `barChart`, `sparkline` y `multiLine`:
 * punto marcador sobre el dato real, línea líder fina y pastilla con contraste WCAG automático.
 */
export function ChartCalloutsArtwork({
  callouts,
  fontFamily,
}: {
  callouts: readonly PositionedChartCallout[];
  fontFamily: string;
}) {
  if (!callouts.length) return null;
  return (
    <Group listening={false}>
      {callouts.map((c) => (
        <Group key={`co-${c.index}`}>
          <Line
            points={c.leaderPoints}
            stroke={c.bgColor}
            strokeWidth={2}
            lineCap="round"
            opacity={0.92}
          />
          <Circle
            x={c.anchorX}
            y={c.anchorY}
            radius={5.5}
            fill={c.bgColor}
            stroke="#ffffff"
            strokeWidth={2}
          />
          <Rect
            x={c.pillX}
            y={c.pillY}
            width={c.pillWidth}
            height={c.pillHeight}
            cornerRadius={c.pillHeight / 2}
            fill={c.bgColor}
          />
          <Text
            x={c.pillX + 6}
            y={c.pillY}
            width={Math.max(18, c.pillWidth - 12)}
            height={c.pillHeight}
            text={c.label}
            fontFamily={fontFamily}
            fontSize={c.fontSize}
            fontStyle="bold"
            fill={c.textColor}
            align="center"
            verticalAlign="middle"
            wrap="none"
            ellipsis
          />
        </Group>
      ))}
    </Group>
  );
}
