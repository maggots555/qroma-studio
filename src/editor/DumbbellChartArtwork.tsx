import { Circle, Group, Line, Text } from "react-konva";
import { dumbbellChartGeometry } from "./dumbbellChartGeometry";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { staggeredItemReveal } from "./motionGeometry";

/**
 * Dibuja la gráfica editorial de mancuernas / brecha (`dumbbellChart`) en Konva:
 * guías verticales opcionales, puente horizontal entre ambas series, nodos contrastados
 * con halo blanco, etiquetas exteriores anti-colisión y delta (`Δ`) opcional centrado.
 */
export function DumbbellChartArtwork({ item, reveal = 1 }: { item: LayerData; reveal?: number }) {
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
        const factor = staggeredItemReveal(reveal, row.index, geo.rows.length);
        const leftX = Math.min(row.x0, row.x1);
        const rightX = Math.max(row.x0, row.x1);
        const activeRightX = reveal >= 1 ? rightX : leftX + (rightX - leftX) * factor;
        const midX = (leftX + rightX) / 2;
        const leftText = row.s0IsLeft ? row.text0 : row.text1;
        const rightText = row.s0IsLeft ? row.text1 : row.text0;
        const endOpacity = reveal >= 1 ? 1 : Math.max(0, Math.min(1, (factor - 0.35) / 0.65));
        const dotX0 = reveal >= 1 ? row.x0 : (row.s0IsLeft ? leftX : activeRightX);
        const dotX1 = reveal >= 1 ? row.x1 : (row.s0IsLeft ? activeRightX : leftX);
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
            {/* Puente sutil horizontal que crece desde el nodo izquierdo hacia el derecho durante `dataReveal`. */}
            {factor > 0.01 && (
              <Line
                points={[leftX, row.y, activeRightX, row.y]}
                stroke={geo.trackColor}
                strokeWidth={bridgeH}
                lineCap="round"
                opacity={0.85}
              />
            )}
            {row.showDelta && endOpacity > 0.01 && (
              <Text
                x={midX - row.deltaWidth / 2}
                y={row.y - geo.dotRadius - geo.deltaFontSize - 4}
                width={row.deltaWidth}
                text={row.deltaText}
                fontFamily={fontFamily}
                fontSize={geo.deltaFontSize}
                fontStyle="bold"
                fill={geo.textColor}
                opacity={0.82 * endOpacity}
                align="center"
                wrap="none"
              />
            )}
            {factor > 0.01 && (
              <>
                <Circle x={dotX0} y={row.y} radius={geo.dotRadius} fill={row.color0} stroke="#ffffff" strokeWidth={2} opacity={reveal >= 1 ? 1 : Math.min(1, factor * 2)} />
                <Circle x={dotX1} y={row.y} radius={geo.dotRadius} fill={row.color1} stroke="#ffffff" strokeWidth={2} opacity={reveal >= 1 ? 1 : Math.min(1, factor * 2)} />
              </>
            )}
            {leftText && factor > 0.01 && (
              <Text
                x={Math.max(geo.labelColW + 2, leftX - geo.dotRadius - 8 - geo.valueTextWidth)}
                y={row.y - geo.valueFontSize * 0.56}
                width={Math.max(12, Math.min(geo.valueTextWidth, leftX - geo.dotRadius - (geo.labelColW + 8)))}
                text={leftText}
                fontFamily={fontFamily}
                fontSize={geo.valueFontSize}
                fontStyle="bold"
                fill={geo.textColor}
                opacity={reveal >= 1 ? 1 : Math.min(1, factor * 1.8)}
                align="right"
                wrap="none"
              />
            )}
            {rightText && endOpacity > 0.01 && (
              <Text
                x={rightX + geo.dotRadius + 8}
                y={row.y - geo.valueFontSize * 0.56}
                width={geo.valueTextWidth}
                text={rightText}
                fontFamily={fontFamily}
                fontSize={geo.valueFontSize}
                fontStyle="bold"
                fill={geo.textColor}
                opacity={endOpacity}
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
