import { Circle, Group, Line, Path, Rect, Text } from "react-konva";
import { barStripePatternCanvas, shouldStripeBar } from "./barStripePattern";
import { barChartGridPositions } from "./barChartGrid";
import { borderStrokePaintProps } from "./borderGradient";
import { barChartGeometry, isBarChartStyle, isDonutChartStyle, sparklineGeometry } from "./chartGeometry";
import { chartValueFormatOptions, contrastInkOnHex } from "./chartExtras";
import { defaultGradientEnd } from "./designs";
import { donutChartGeometry } from "./donutChartGeometry";
import { canvasFont } from "./fonts";
import { shapeFillProps } from "./gradientFill";
import { HorizontalBarChartArtwork } from "./HorizontalBarChartArtwork";
import { isHorizontalBarChart } from "./horizontalBarChart";
import type { LayerData } from "./model";
import { shapeShadowProps } from "./shapeShadow";
import { sparklinePeakCallouts } from "./sparklinePeaks";

/** Convierte un color hex `#rrggbb` y una opacidad `0..1` en cadena `rgba(...)` para degradados de área. */
function hexWithAlpha(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  const r = Number.parseInt(clean.slice(0, 2), 16) || 0;
  const g = Number.parseInt(clean.slice(2, 4), 16) || 0;
  const b = Number.parseInt(clean.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Dibuja las gráficas paramétricas con datos reales (`barChart` y `sparkline`) en Konva.
 *
 * Comparte el mismo cálculo geométrico entre el editor interactivo, la medición y la exportación PNG:
 * - `barChart`: línea base sutil, pistas suaves por columna, barras redondeadas arriba, barra destacada, borde y sombra.
 * - `sparkline`: guías horizontales discretas, área degradada opcional, curva suave/recta y nodos con punto destacado.
 */
export function ChartArtwork({ item }: { item: LayerData }) {
  const { width: w, height: h, style } = item;
  const fontFamily = canvasFont(item.font);
  const shadow = shapeShadowProps(
    item.shapeShadow ?? 0,
    w,
    h,
    { x: 1, y: 1 },
    item.design?.shapeShadowColor,
    item.design?.shadowStyle,
  );

  if (isBarChartStyle(style)) {
    if (isHorizontalBarChart(item)) {
      return <HorizontalBarChartArtwork item={item} fontFamily={fontFamily} shadow={shadow} />;
    }
    const geo = barChartGeometry(item);
    return (
      <Group>
        {/* Pistas sutiles detrás de cada columna para dar escala visual a la serie completa. */}
        {geo.bars.map((bar) => (
          <Rect
            key={`track-${bar.index}`}
            x={bar.x}
            y={bar.trackY}
            width={bar.width}
            height={bar.trackHeight}
            fill={geo.trackColor}
            opacity={0.14}
            cornerRadius={[bar.radius, bar.radius, 0, 0]}
          />
        ))}
        {/* Líneas guía horizontales opcionales (`chartShowGrid: true`) al 25 %, 50 %, 75 % y 100 %. */}
        {item.design?.chartShowGrid && geo.bars.length > 0 && barChartGridPositions(geo.bars[0].trackY, geo.bars[0].trackHeight, "vertical").map((gy, idx) => (
          <Line
            key={`vgrid-${idx}`}
            points={[0, gy, w, gy]}
            stroke={geo.trackColor}
            strokeWidth={1}
            dash={[4, 4]}
            opacity={0.32}
            listening={false}
          />
        ))}
        {/* Línea base horizontal bajo las barras. */}
        <Line
          points={[0, geo.baselineY, w, geo.baselineY]}
          stroke={geo.trackColor}
          strokeWidth={geo.baselineThickness}
          opacity={0.45}
          lineCap="round"
        />
        {/* Barras de datos reales con color individual, degradado o destaque y borde opcional. */}
        {geo.bars.map((bar) => {
          const stripeTile = shouldStripeBar(item.design?.patternFill, bar.index, item.design?.chartHighlightIndex)
            ? barStripePatternCanvas(bar.solidColor ?? item.color)
            : null;
          return (
            <Group key={`bar-${bar.index}`}>
              <Rect
                x={bar.x}
                y={bar.y}
                width={bar.width}
                height={bar.height}
                {...(bar.solidColor ? { fill: bar.solidColor } : shapeFillProps(item, bar.width, bar.height))}
                cornerRadius={[bar.radius, bar.radius, 0, 0]}
                {...(geo.strokeWidth > 0 && {
                  ...borderStrokePaintProps(item, bar.width, bar.height, geo.stroke),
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
                  width={bar.width}
                  height={bar.height}
                  fillPatternImage={stripeTile as unknown as HTMLImageElement}
                  fillPatternRepeat="repeat"
                  cornerRadius={[bar.radius, bar.radius, 0, 0]}
                  listening={false}
                />
              )}
            </Group>
          );
        })}
        {/* Línea horizontal de referencia (umbral o meta) opcional. */}
        {geo.refLine && (
          <Group listening={false}>
            <Line
              points={[0, geo.refLine.y, w, geo.refLine.y]}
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
        {/* Valores numéricos formateados sobre cada columna cuando chartShowValues está activo. */}
        {geo.showValues && geo.bars.map((bar) => (
          bar.valueText ? (
            <Text
              key={`val-${bar.index}`}
              // Centra el valor exactamente sobre el eje horizontal de la barra (sin empujar las barras extremas).
              x={bar.centerX - geo.slotWidth / 2}
              y={bar.valueY}
              width={geo.slotWidth}
              text={bar.valueText}
              fontFamily={fontFamily}
              fontSize={geo.valueFontSize}
              fontStyle="bold"
              fill={geo.textColor}
              align="center"
              wrap="none"
              ellipsis
              listening={false}
            />
          ) : null
        ))}
        {/* Etiquetas cortas centradas bajo la línea base cuando chartLabels está definido. */}
        {geo.hasLabels && geo.bars.map((bar) => (
          bar.label ? (
            <Text
              key={`lbl-${bar.index}`}
              // Mantiene cada etiqueta centrada con precisión sobre su columna, incluidas la primera y la última.
              x={bar.centerX - geo.slotWidth / 2}
              y={geo.labelY}
              width={geo.slotWidth}
              text={bar.label}
              fontFamily={fontFamily}
              fontSize={geo.labelFontSize}
              fill={geo.textColor}
              align="center"
              wrap="none"
              ellipsis
              listening={false}
            />
          ) : null
        ))}
      </Group>
    );
  }

  if (isDonutChartStyle(style)) {
    const geo = donutChartGeometry(item);
    const outsideFontSize = geo.hasLabels ? geo.labelFontSize : geo.valueFontSize;
    return (
      <Group>
        {/* Pista anular sutil visible en separaciones y cuando todos los valores son 0. */}
        {geo.trackPath && (
          <Path data={geo.trackPath} fill={geo.trackColor} opacity={0.14} />
        )}
        {/* Sectores proporcionales con color por dato y desplazamiento radial opcional en el dato destacado. */}
        {geo.slices.map((slice) => (
          <Path
            key={`slice-${slice.index}`}
            data={slice.path}
            x={slice.offsetX}
            y={slice.offsetY}
            fill={slice.color}
            {...(geo.strokeWidth > 0 && {
              ...borderStrokePaintProps(item, w, h, geo.stroke),
              strokeWidth: geo.strokeWidth,
              lineJoin: "round" as const,
              ...(geo.dash ? { dash: geo.dash, lineCap: "round" as const } : {}),
            })}
            {...shadow}
          />
        ))}
        {/* Porcentajes centrados sobre el arco cuando caben dentro del anillo. */}
        {geo.slices.map((slice) => {
          const insideWidth = Math.max(72, geo.valueFontSize * 4.5);
          return slice.insideText ? (
            <Text
              key={`donut-in-${slice.index}`}
              x={slice.insideX - insideWidth / 2}
              y={slice.insideY - geo.valueFontSize * 0.55}
              width={insideWidth}
              text={slice.insideText}
              fontFamily={fontFamily}
              fontSize={geo.valueFontSize}
              fontStyle="bold"
              fill={slice.insideColor}
              align="center"
              wrap="none"
              listening={false}
            />
          ) : null;
        })}
        {/* Etiquetas radiales externas (permiten envolver en 2 líneas si etiqueta + porcentaje es larga). */}
        {geo.slices.map((slice) => (
          slice.outsideText ? (
            <Text
              key={`donut-out-${slice.index}`}
              x={slice.outsideX}
              y={slice.outsideY}
              width={slice.outsideWidth}
              text={slice.outsideText}
              fontFamily={fontFamily}
              fontSize={outsideFontSize}
              lineHeight={1.15}
              fontStyle={geo.hasLabels ? "normal" : "bold"}
              fill={geo.textColor}
              align={slice.outsideAlign}
              wrap="word"
              listening={false}
            />
          ) : null
        ))}
        {/* Dato central nativo dentro del agujero de la dona (`chartCenterText` / `chartCenterSubtext`). */}
        {geo.centerText && (
          <Group listening={false}>
            {geo.centerText.text && (
              <Text
                x={geo.centerText.x}
                y={geo.centerText.y}
                width={geo.centerText.width}
                text={geo.centerText.text}
                fontFamily={fontFamily}
                fontSize={geo.centerText.fontSize}
                fontStyle="bold"
                fill={geo.centerText.color}
                align="center"
                wrap="none"
                ellipsis
              />
            )}
            {geo.centerText.subtext && (
              <Text
                x={geo.centerText.x}
                y={geo.centerText.subY}
                width={geo.centerText.width}
                text={geo.centerText.subtext}
                fontFamily={fontFamily}
                fontSize={geo.centerText.subFontSize}
                fill={geo.centerText.color}
                opacity={0.78}
                align="center"
                wrap="none"
                ellipsis
              />
            )}
          </Group>
        )}
        {/* Leyenda horizontal automática bajo el anillo cuando `chartShowLegend` está activo. */}
        {geo.legendItems.length > 0 && (
          <Group listening={false}>
            {geo.legendItems.map((entry) => (
              <Group key={`donut-leg-${entry.index}`} x={entry.x} y={entry.y}>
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
                  fill={geo.textColor}
                  align="left"
                  wrap="none"
                  ellipsis
                />
              </Group>
            ))}
          </Group>
        )}
      </Group>
    );
  }

  // `sparkline`: curva de tendencia con guías horizontales, área degradada opcional y puntos.
  const geo = sparklineGeometry(item);
  const peakCallouts = item.design?.chartShowPeaks && !geo.showValues
    ? sparklinePeakCallouts({
      points: geo.points,
      boxWidth: w,
      boxHeight: h,
      padTop: geo.padTop,
      bottomY: geo.bottomY,
      dotRadius: geo.dotRadius,
      hasLabels: geo.hasLabels,
      labelY: geo.labelY,
      baseColor: item.color,
      highlightColor: geo.highlightColor,
      format: item.design?.chartFormat ?? "number",
      formatOptions: chartValueFormatOptions(item.design),
      customFontSize: item.design?.chartFontSize,
      fontFamily,
    })
    : [];
  const useGradient = Boolean(item.design?.gradientFill);
  const endColor = item.design?.endColor ?? defaultGradientEnd;
  const strokeProps = useGradient
    ? {
      strokeLinearGradientStartPoint: { x: geo.padX, y: geo.padTop },
      strokeLinearGradientEndPoint: { x: geo.padX + geo.plotW, y: geo.padTop },
      strokeLinearGradientColorStops: [0, item.color, 1, endColor],
    }
    : { stroke: item.color };

  return (
    <Group>
      {/* Tres líneas horizontales de referencia (techo, centro y base). */}
      {geo.gridYs.map((gy, idx) => (
        <Line
          key={`grid-${idx}`}
          points={[geo.padX, gy, geo.padX + geo.plotW, gy]}
          stroke={geo.trackColor}
          strokeWidth={1.5}
          opacity={0.22}
          dash={idx === 1 ? [6, 6] : undefined}
        />
      ))}
      {/* Área translúcida bajo la curva que se desvanece suavemente hacia la base. */}
      {geo.showArea && geo.areaPath && (
        <Path
          data={geo.areaPath}
          fillLinearGradientStartPoint={{ x: 0, y: geo.padTop }}
          fillLinearGradientEndPoint={{ x: 0, y: geo.bottomY }}
          fillLinearGradientColorStops={[0, hexWithAlpha(item.color, 0.34), 1, hexWithAlpha(item.color, 0.02)]}
        />
      )}
      {/* Trazo principal de la serie (curva suave Bézier o poligonal). */}
      {geo.linePath && (
        <Path
          data={geo.linePath}
          {...strokeProps}
          strokeWidth={geo.strokeWidth}
          lineCap="round"
          lineJoin="round"
          {...shadow}
        />
      )}
      {/* Nodos circulares sobre cada valor con soporte para chartColors y halo enfático en el destacado. */}
      {geo.showDots && geo.points.map((pt) => {
        const dotFill = pt.solidColor ?? item.color;
        return (
          <Group key={`dot-${pt.index}`}>
            {pt.highlighted && (
              <Circle
                x={pt.x}
                y={pt.y}
                radius={geo.dotRadius * 2.1}
                fill={dotFill}
                opacity={0.25}
              />
            )}
            <Circle
              x={pt.x}
              y={pt.y}
              radius={pt.highlighted ? geo.dotRadius * 1.35 : geo.dotRadius}
              fill={dotFill}
            />
          </Group>
        );
      })}
      {/* Línea horizontal de referencia (umbral o meta) opcional. */}
      {geo.refLine && (
        <Group listening={false}>
          <Line
            points={[geo.padX, geo.refLine.y, geo.padX + geo.plotW, geo.refLine.y]}
            stroke={geo.refLine.color}
            strokeWidth={2}
            dash={[8, 6]}
            opacity={0.92}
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
      {/* Valores numéricos formateados sobre cada punto (centrados en su nodo y despejando pendientes). */}
      {geo.showValues && geo.points.map((pt) => {
        return pt.valueText ? (
          <Text
            key={`sp-val-${pt.index}`}
            x={pt.textX}
            y={pt.valueY}
            width={pt.textWidth}
            text={pt.valueText}
            fontFamily={fontFamily}
            fontSize={geo.valueFontSize}
            fontStyle="bold"
            fill={geo.textColor}
            align="center"
            wrap="none"
            ellipsis
            listening={false}
          />
        ) : null;
      })}
      {/* Etiquetas cortas centradas exactamente bajo cada punto (incluidos el primero y el último). */}
      {geo.hasLabels && geo.points.map((pt) => (
        pt.label ? (
          <Text
            key={`sp-lbl-${pt.index}`}
            x={pt.textX}
            y={geo.labelY}
            width={pt.textWidth}
            text={pt.label}
            fontFamily={fontFamily}
            fontSize={geo.labelFontSize}
            fill={geo.textColor}
            align="center"
            wrap="none"
            ellipsis
            listening={false}
          />
        ) : null
      ))}
      {/* Pastillas automáticas para destacar el pico máximo y el mínimo global cuando `chartShowPeaks` está activo. */}
      {peakCallouts.map((callout) => (
        <Group key={`peak-${callout.kind}`} x={callout.x} y={callout.y} listening={false}>
          <Rect
            width={callout.width}
            height={callout.height}
            fill={callout.bgColor}
            cornerRadius={callout.height / 2}
          />
          <Text
            x={6}
            y={Math.round((callout.height - callout.fontSize) / 2)}
            width={Math.max(20, callout.width - 12)}
            text={callout.text}
            fontFamily={fontFamily}
            fontSize={callout.fontSize}
            fontStyle="bold"
            fill={callout.textColor}
            align="center"
            wrap="none"
            ellipsis
          />
        </Group>
      ))}
    </Group>
  );
}
