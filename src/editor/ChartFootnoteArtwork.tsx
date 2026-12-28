import type { ReactNode } from "react";
import { Group, Text } from "react-konva";
import { chartFootnoteLayout, chartItemWithoutFootnote } from "./chartFootnote";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";

/**
 * Envuelve cualquier gráfica paramétrica de datos para reservar espacio inferior y dibujar
 * `design.chartFootnote` (fuente o aclaración editorial) sin encimarse con ejes ni leyendas.
 */
export function ChartWithFootnote({
  item,
  render,
}: {
  item: LayerData;
  render: (chartItem: LayerData) => ReactNode;
}) {
  const footnote = chartFootnoteLayout(item);
  if (!footnote) return <>{render(item)}</>;
  // Reutiliza el mismo ajuste de altura que usan las auditorías de medición.
  const chartItem = chartItemWithoutFootnote(item);
  return (
    <Group>
      {render(chartItem)}
      <Text
        x={footnote.x}
        y={footnote.y}
        width={footnote.width}
        height={footnote.height}
        text={footnote.text}
        fontFamily={canvasFont(item.font)}
        fontSize={footnote.fontSize}
        fill={footnote.color}
        opacity={footnote.opacity}
        align="left"
        wrap="none"
        ellipsis
        listening={false}
      />
    </Group>
  );
}
