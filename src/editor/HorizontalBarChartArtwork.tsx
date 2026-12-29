import { Group, Line, Rect, Text } from "react-konva";
import { barStripePatternCanvas, shouldStripeBar } from "./barStripePattern";
import { BarChartGridArtwork } from "./BarChartGridArtwork";
import { borderStrokePaintProps } from "./borderGradient";
import { layoutChartCallouts } from "./chartCallouts";
import { ChartCalloutsArtwork } from "./ChartCalloutsArtwork";
import { contrastInkOnHex } from "./chartExtras";
import { measureChartTextWidth } from "./chartRefLabel";
import { shapeFillProps } from "./gradientFill";
import { horizontalBarChartGeometry } from "./horizontalBarChart";
import type { LayerData } from "./model";
import { staggeredItemReveal } from "./motionGeometry";
import type { shapeShadowProps } from "./shapeShadow";

/**
 * Renderiza la variante horizontal (`design.chartOrientation: "horizontal"`) de `barChart` en Konva.
 * Se mantiene como componente hermano de `ChartArtwork.tsx` para conservar ambos archivos claros y acotados.
 */
export function HorizontalBarChartArtwork({
  item,
  fontFamily,
  shadow,
  reveal = 1,
}: {
  item: LayerData;
  fontFamily: string;
  shadow: ReturnType<typeof shapeShadowProps>;
  reveal?: number;
}) {
  const { height: h } = item;
  const geo = horizontalBarChartGeometry(item);

  return (
    <Group>
      {/* Pistas horizontales suaves detrás de cada fila para mostrar la escala completa. */}
      {geo.bars.map((bar) => (
        <Rect
          key={`htrack-${bar.index}`}
          x={bar.trackX}
          y={bar.y}
          width={bar.trackWidth}
          height={bar.height}
          fill={geo.trackColor}
          opacity={0.14}
          cornerRadius={[0, bar.radius, bar.radius, 0]}
        />
      ))}
      {/* Líneas guía verticales y números de escala opcionales (`chartShowGrid` / `chartShowGridLabels`). */}
      <BarChartGridArtwork
        orientation="horizontal" plotX={geo.plotX} plotY={geo.topPad} plotWidth={geo.plotWidth} plotHeight={geo.plotHeight}
        trackColor={geo.trackColor} textColor={geo.textColor} fontFamily={fontFamily}
        showGrid={Boolean(item.design?.chartShowGrid)} gridAxis={geo.gridAxis}
      />
      {/* Línea base vertical a la izquierda de todas las barras horizontales. */}
      <Line
        points={[geo.baselineX, geo.topPad, geo.baselineX, h - geo.bottomPad]}
        stroke={geo.trackColor}
        strokeWidth={geo.baselineThickness}
        opacity={0.45}
        lineCap="round"
      />
      {/* Barras de ranking creciendo de izquierda a derecha con extremo derecho redondeado. */}
      {geo.bars.map((bar) => {
        const factor = staggeredItemReveal(reveal, bar.index, geo.bars.length);
        const barWidth = bar.width * factor;
        const barRadius = Math.min(bar.radius, barWidth / 2);
        if (barWidth <= 0.1) return null;
        const stripeTile = shouldStripeBar(item.design?.patternFill, bar.index, item.design?.chartHighlightIndex)
          ? barStripePatternCanvas(bar.solidColor ?? item.color)
          : null;
        return (
          <Group key={`hbar-${bar.index}`}>
            <Rect
              x={bar.x}
              y={bar.y}
              width={barWidth}
              height={bar.height}
              {...(bar.solidColor ? { fill: bar.solidColor } : shapeFillProps(item, barWidth, bar.height))}
              cornerRadius={[0, barRadius, barRadius, 0]}
              {...(geo.strokeWidth > 0 && {
                ...borderStrokePaintProps(item, barWidth, bar.height, geo.stroke),
                strokeWidth: geo.strokeWidth,
                lineJoin: "round" as const,
                ...(geo.dash ? { dash: geo.dash, lineCap: "round" as const } : {}),
              })}
              {...shadow}
            />
            {stripeTile && (
              <Rect
                x={bar.x}
                y={bar.y}
                width={barWidth}
                height={bar.height}
                fillPatternImage={stripeTile as unknown as HTMLImageElement}
                fillPatternRepeat="repeat"
                cornerRadius={[0, barRadius, barRadius, 0]}
                listening={false}
              />
            )}
          </Group>
        );
      })}
      {/* Línea vertical de referencia opcional para metas o promedios. */}
      {geo.refLine && (
        <Group listening={false}>
          <Line
            points={[geo.refLine.x, geo.topPad, geo.refLine.x, h - geo.bottomPad]}
            stroke={geo.refLine.color}
            strokeWidth={2}
            dash={[8, 6]}
            opacity={0.9}
          />
          {geo.refLine.label && (
            <Group x={geo.refLine.labelX} y={geo.refLine.labelY}>
              <Rect width={geo.refLine.pillWidth} height={geo.refLine.pillHeight} fill={geo.refLine.color} cornerRadius={geo.refLine.pillHeight / 2} />
              <Text
                x={6}
                y={Math.round((geo.refLine.pillHeight - geo.refLine.fontSize) / 2)}
                width={Math.max(20, geo.refLine.pillWidth - 12)}
                text={geo.refLine.label}
                fontFamily={fontFamily}
                fontSize={geo.refLine.fontSize}
                fontStyle="bold"
                fill={contrastInkOnHex(geo.refLine.color)}
                align="center"
                wrap="none"
                ellipsis
              />
            </Group>
          )}
        </Group>
      )}
      {/* Etiquetas de categoría alineadas a la derecha junto a la línea base vertical. */}
      {geo.hasLabels && geo.bars.map((bar) => (
        bar.label ? (
          <Text
            key={`hlbl-${bar.index}`}
            x={0}
            y={bar.centerY - geo.labelFontSize * 0.56}
            width={geo.labelColumnWidth}
            text={bar.label}
            fontFamily={fontFamily}
            fontSize={geo.labelFontSize}
            fontStyle="bold"
            fill={geo.textColor}
            align="right"
            wrap="none"
            ellipsis
            listening={false}
          />
        ) : null
      ))}
      {/* Valores numéricos alineados a la derecha de cada barra horizontal. */}
      {geo.showValues && geo.bars.map((bar) => {
        const factor = staggeredItemReveal(reveal, bar.index, geo.bars.length);
        const valueOpacity = reveal >= 1 ? 1 : Math.max(0, Math.min(1, (factor - 0.45) / 0.55));
        return bar.valueText && valueOpacity > 0.01 ? (
          <Text
            key={`hval-${bar.index}`}
            x={bar.valueX}
            y={bar.centerY - geo.valueFontSize * 0.56}
            width={bar.valueBoxWidth}
            text={bar.valueText}
            fontFamily={fontFamily}
            fontSize={geo.valueFontSize}
            fontStyle="bold"
            fill={geo.textColor}
            opacity={valueOpacity}
            align="left"
            wrap="none"
            ellipsis
            listening={false}
          />
        ) : null;
      })}
      {/* Anotaciones nativas (`design.chartCallouts`) entrando suavemente al completarse las barras horizontales. */}
      {item.design?.chartCallouts?.length && (reveal >= 1 || reveal > 0.65) ? (
        <Group opacity={reveal >= 1 ? 1 : Math.min(1, (reveal - 0.65) / 0.35)}>
          <ChartCalloutsArtwork
            fontFamily={fontFamily}
            callouts={layoutChartCallouts(
              item.design.chartCallouts
                .map((callout) => {
                  const bar = geo.bars[callout.index];
                  if (!bar) return null;
                  return { callout, x: bar.x + bar.width, y: bar.centerY, defaultColor: bar.solidColor ?? item.color };
                })
                .filter((entry): entry is NonNullable<typeof entry> => entry !== null),
              item.width,
              h,
              Math.max(11, Math.min(16, Math.round(h * 0.042))),
              (txt, size, bold = true) => measureChartTextWidth(txt, size, fontFamily, bold),
              {
                avoidBoxes: geo.showValues
                  ? geo.bars
                    .filter((b) => Boolean(b.valueText))
                    .map((b) => {
                      const tw = Math.min(b.valueBoxWidth, measureChartTextWidth(b.valueText, geo.valueFontSize, fontFamily, true) + 10);
                      return { x: b.valueX - 2, y: b.centerY - geo.valueFontSize * 0.65, width: tw, height: geo.valueFontSize * 1.3 };
                    })
                  : [],
              },
            )}
          />
        </Group>
      ) : null}
    </Group>
  );
}
