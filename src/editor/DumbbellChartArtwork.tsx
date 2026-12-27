import { Circle, Group, Line, Text } from "react-konva";
import { dumbbellChartGeometry } from "./dumbbellChartGeometry";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";

/**
 * Dibuja la gráfica editorial de mancuernas / brecha (`dumbbellChart`) en Konva:
 * guías verticales opcionales, puente horizontal entre ambas series, nodos contrastados
 * con halo blanco, etiquetas exteriores anti-colisión y delta (`Δ`) opcional centrado.
 */
export function DumbbellChartArtwork({ item }: { item: LayerData }) {
  const geo = dumbbellChartGeometry(item);
  const fontFamily = canvasFont(item.font);
  const showGrid = Boolean(item.design?.chartShowGrid);
  const showGridLabels = Boolean(item.design?.chartShowGridLabels);
  const bridgeH = Math.max(3, Math.round(geo.dotRadius * 0.55));

  return (
    <Group listening={false}>
      {/* Guías verticales y etiquetas numéricas opcionales en el eje horizontal. */}
      {geo.gridTicks.map((tick, idx) => (
        <Group key={`db-grid-${idx}`}>
          {showGrid && (
            <Line
              points={[tick.x, 4, tick.x, geo.plotAreaH - 4]}
              stroke={geo.trackColor}
              strokeWidth={1}
              dash={[4, 4]}
              opacity={0.45}
            />
          )}
          {showGridLabels && tick.label && (
            <Text
              x={tick.x - 36}
              y={geo.axisY}
              width={72}
              text={tick.label}
              fontFamily={fontFamily}
              fontSize={geo.gridAxis.fontSize || 11}
              fill={geo.textColor}
              opacity={0.78}
              align="center"
              wrap="none"
            />
          )}
        </Group>
      ))}
      {showGridLabels && geo.gridAxis.minLabel && (
        <Text
          x={geo.plotX - 36}
          y={geo.axisY}
          width={72}
          text={geo.gridAxis.minLabel}
          fontFamily={fontFamily}
          fontSize={geo.gridAxis.fontSize || 11}
          fill={geo.textColor}
          opacity={0.78}
          align="center"
          wrap="none"
        />
      )}

      {/* Filas de mancuernas con puente de brecha, nodos y etiquetas hacia afuera para evitar colisiones. */}
      {geo.rows.map((row) => {
        const leftX = Math.min(row.x0, row.x1);
        const rightX = Math.max(row.x0, row.x1);
        const midX = (leftX + rightX) / 2;
        const leftText = row.s0IsLeft ? row.text0 : row.text1;
        const rightText = row.s0IsLeft ? row.text1 : row.text0;
        return (
          <Group key={`db-row-${row.index}`}>
            {geo.labelColW > 0 && row.label && (
              <Text
                x={0}
                y={row.y - geo.labelFontSize * 0.6}
                width={Math.max(16, geo.labelColW - 4)}
                text={row.label}
                fontFamily={fontFamily}
                fontSize={geo.labelFontSize}
                fontStyle="bold"
                fill={geo.textColor}
                align="right"
                wrap="none"
                ellipsis
              />
            )}
            {/* Puente sutil horizontal que marca la magnitud exacta de la brecha. */}
            <Line
              points={[leftX, row.y, rightX, row.y]}
              stroke={geo.trackColor}
              strokeWidth={bridgeH}
              lineCap="round"
              opacity={0.85}
            />
            {row.showDelta && (
              <Text
                x={midX - row.deltaWidth / 2}
                y={row.y - geo.dotRadius - geo.deltaFontSize - 4}
                width={row.deltaWidth}
                text={row.deltaText}
                fontFamily={fontFamily}
                fontSize={geo.deltaFontSize}
                fontStyle="bold"
                fill={geo.textColor}
                opacity={0.82}
                align="center"
                wrap="none"
              />
            )}
            <Circle x={row.x0} y={row.y} radius={geo.dotRadius} fill={row.color0} stroke="#ffffff" strokeWidth={2} />
            <Circle x={row.x1} y={row.y} radius={geo.dotRadius} fill={row.color1} stroke="#ffffff" strokeWidth={2} />
            {leftText && (
              <Text
                x={Math.max(geo.labelColW + 2, leftX - geo.dotRadius - 8 - geo.valueTextWidth)}
                y={row.y - geo.valueFontSize * 0.56}
                width={Math.max(12, Math.min(geo.valueTextWidth, leftX - geo.dotRadius - (geo.labelColW + 8)))}
                text={leftText}
                fontFamily={fontFamily}
                fontSize={geo.valueFontSize}
                fontStyle="bold"
                fill={geo.textColor}
                align="right"
                wrap="none"
              />
            )}
            {rightText && (
              <Text
                x={rightX + geo.dotRadius + 8}
                y={row.y - geo.valueFontSize * 0.56}
                width={geo.valueTextWidth}
                text={rightText}
                fontFamily={fontFamily}
                fontSize={geo.valueFontSize}
                fontStyle="bold"
                fill={geo.textColor}
                align="left"
                wrap="none"
              />
            )}
          </Group>
        );
      })}

      {/* Leyenda horizontal centrada debajo de la gráfica. */}
      {geo.legendItems.length > 0 && (() => {
        let cursorX = geo.legendStartX;
        return (
          <Group>
            {geo.legendItems.map((entry, idx) => {
              const x = cursorX;
              cursorX += entry.swatchSize + 8 + entry.textWidth + 24;
              return (
                <Group key={`db-leg-${idx}`} x={x} y={geo.legendY}>
                  <Circle
                    x={entry.swatchSize / 2}
                    y={geo.legendFontSize * 0.56}
                    radius={entry.swatchSize / 2}
                    fill={entry.color}
                  />
                  <Text
                    x={entry.swatchSize + 8}
                    y={0}
                    width={entry.textWidth}
                    text={entry.label}
                    fontFamily={fontFamily}
                    fontSize={geo.legendFontSize}
                    fill={geo.legendTextColor}
                    align="left"
                    wrap="none"
                  />
                </Group>
              );
            })}
          </Group>
        );
      })()}
    </Group>
  );
}
