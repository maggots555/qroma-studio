import { Group, Line, Text } from "react-konva";
import { barChartGridPositions, type BarChartGridAxis } from "./barChartGrid";

/**
 * Dibuja las líneas guía discretas (`chartShowGrid`) y los números de escala opcionales
 * (`chartShowGridLabels`) de `barChart`, tanto en orientación vertical como horizontal.
 *
 * Vive como componente hermano para que `ChartArtwork.tsx` y `HorizontalBarChartArtwork.tsx`
 * compartan exactamente el mismo estilo de guías sin repetir código ni alargar los archivos grandes.
 */
export function BarChartGridArtwork({
  orientation,
  plotX,
  plotY,
  plotWidth,
  plotHeight,
  trackColor,
  textColor,
  fontFamily,
  showGrid,
  gridAxis,
}: {
  orientation: "vertical" | "horizontal";
  plotX: number;
  plotY: number;
  plotWidth: number;
  plotHeight: number;
  trackColor: string;
  textColor: string;
  fontFamily: string;
  showGrid: boolean;
  gridAxis: BarChartGridAxis;
}) {
  const showLabels = gridAxis.ticks.length > 0 && gridAxis.fontSize > 0;
  if (!showGrid && !showLabels) return null;

  const fractions = gridAxis.ticks.length > 0 ? gridAxis.ticks.map((t) => t.fraction) : undefined;
  const positions = barChartGridPositions(
    orientation === "vertical" ? plotY : plotX,
    orientation === "vertical" ? plotHeight : plotWidth,
    orientation,
    fractions,
  );

  return (
    <Group listening={false}>
      {positions.map((pos, idx) => {
        const tick = gridAxis.ticks[idx];
        if (orientation === "vertical") {
          return (
            <Group key={`vgrid-${idx}`}>
              <Line
                points={[plotX, pos, plotX + plotWidth, pos]}
                stroke={trackColor}
                strokeWidth={1}
                dash={[4, 4]}
                opacity={0.32}
              />
              {showLabels && tick && gridAxis.leftPad > 10 && (
                <Text
                  x={0}
                  y={pos - gridAxis.fontSize * 0.56}
                  width={Math.max(12, gridAxis.leftPad - 8)}
                  text={tick.label}
                  fontFamily={fontFamily}
                  fontSize={gridAxis.fontSize}
                  fill={textColor}
                  opacity={0.72}
                  align="right"
                  wrap="none"
                  ellipsis
                />
              )}
            </Group>
          );
        }

        // En horizontal, el último número (100 %) se alinea a la derecha para no salirse del lienzo.
        const isLast = idx === positions.length - 1;
        const labelW = Math.min(72, Math.max(32, Math.round(plotWidth * 0.24)));
        const labelX = isLast
          ? Math.max(plotX, plotX + plotWidth - labelW)
          : Math.max(plotX, Math.min(plotX + plotWidth - labelW, pos - labelW / 2));

        return (
          <Group key={`hgrid-${idx}`}>
            <Line
              points={[pos, plotY, pos, plotY + plotHeight]}
              stroke={trackColor}
              strokeWidth={1}
              dash={[4, 4]}
              opacity={0.32}
            />
            {showLabels && tick && (
              <Text
                x={labelX}
                y={plotY + plotHeight + 6}
                width={labelW}
                text={tick.label}
                fontFamily={fontFamily}
                fontSize={gridAxis.fontSize}
                fill={textColor}
                opacity={0.72}
                align={isLast ? "right" : "center"}
                wrap="none"
                ellipsis
              />
            )}
          </Group>
        );
      })}
    </Group>
  );
}
