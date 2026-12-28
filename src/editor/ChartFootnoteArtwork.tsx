import type { ReactNode } from "react";
import { Group, Text } from "react-konva";
import { chartAxisTitlesLayout } from "./chartAxisTitles";
import { chartFootnoteLayout, chartItemWithoutFootnote } from "./chartFootnote";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";

/**
 * Envuelve cualquier gráfica paramétrica de datos para reservar espacio y dibujar
 * `design.chartXTitle`, `design.chartYTitle` y `design.chartFootnote` sin encimarse con ejes ni leyendas.
 */
export function ChartWithFootnote({
  item,
  render,
}: {
  item: LayerData;
  render: (chartItem: LayerData) => ReactNode;
}) {
  const footnote = chartFootnoteLayout(item);
  const availableHeight = footnote ? footnote.innerHeight : item.height;
  const axis = chartAxisTitlesLayout(item, availableHeight);
  if (!footnote && !axis) return <>{render(item)}</>;

  // Reutiliza exactamente el mismo ajuste de tamaño que usan las auditorías de medición.
  const chartItem = chartItemWithoutFootnote(item);
  const fontFamily = canvasFont(item.font);

  return (
    <Group>
      <Group x={axis?.offsetX ?? 0}>{render(chartItem)}</Group>
      {axis?.yTitle && (
        <Text
          x={axis.yTitle.x}
          y={axis.yTitle.y}
          width={axis.yTitle.width}
          height={axis.yTitle.height}
          rotation={-90}
          text={axis.yTitle.text}
          fontFamily={fontFamily}
          fontSize={axis.yTitle.fontSize}
          fontStyle="bold"
          fill={axis.yTitle.color}
          opacity={0.85}
          align="center"
          wrap="none"
          ellipsis
          listening={false}
        />
      )}
      {axis?.xTitle && (
        <Text
          x={axis.xTitle.x}
          y={axis.xTitle.y}
          width={axis.xTitle.width}
          height={axis.xTitle.height}
          text={axis.xTitle.text}
          fontFamily={fontFamily}
          fontSize={axis.xTitle.fontSize}
          fontStyle="bold"
          fill={axis.xTitle.color}
          opacity={0.85}
          align="center"
          wrap="none"
          ellipsis
          listening={false}
        />
      )}
      {footnote && (
        <Text
          x={footnote.x}
          y={footnote.y}
          width={footnote.width}
          height={footnote.height}
          text={footnote.text}
          fontFamily={fontFamily}
          fontSize={footnote.fontSize}
          fill={footnote.color}
          opacity={footnote.opacity}
          align="left"
          wrap="none"
          ellipsis
          listening={false}
        />
      )}
    </Group>
  );
}
