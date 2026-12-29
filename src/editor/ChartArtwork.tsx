import { Group, Line, Path, Rect, Text } from "react-konva";
import { barStripePatternCanvas, shouldStripeBar } from "./barStripePattern";
import { BarChartGridArtwork } from "./BarChartGridArtwork";
import { borderStrokePaintProps } from "./borderGradient";
import { layoutChartCallouts } from "./chartCallouts";
import { ChartCalloutsArtwork } from "./ChartCalloutsArtwork";
import { barChartGeometry, isBarChartStyle, isDonutChartStyle } from "./chartGeometry";
import { contrastInkOnHex } from "./chartExtras";
import { measureChartTextWidth } from "./chartRefLabel";
import { donutChartGeometry } from "./donutChartGeometry";
import { canvasFont } from "./fonts";
import { shapeFillProps } from "./gradientFill";
import { HorizontalBarChartArtwork } from "./HorizontalBarChartArtwork";
import { isHorizontalBarChart } from "./horizontalBarChart";
import type { LayerData } from "./model";
import { shapeShadowProps } from "./shapeShadow";
import { SparklineArtwork } from "./SparklineArtwork";
import { staggeredItemReveal } from "./motionGeometry";

/**
 * Dibuja las gráficas paramétricas con datos reales (`barChart` y `sparkline`) en Konva.
 *
 * Comparte el mismo cálculo geométrico entre el editor interactivo, la medición y la exportación PNG:
 * - `barChart`: línea base sutil, pistas suaves por columna, barras redondeadas arriba, barra destacada, borde y sombra.
 * - `sparkline`: guías horizontales discretas, área degradada opcional, curva suave/recta y nodos con punto destacado.
 */
export function ChartArtwork({ item, reveal = 1 }: { item: LayerData; reveal?: number }) {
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
      return <HorizontalBarChartArtwork item={item} fontFamily={fontFamily} shadow={shadow} reveal={reveal} />;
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
        {/* Líneas guía y números de escala opcionales (`chartShowGrid` / `chartShowGridLabels`). */}
        <BarChartGridArtwork
          orientation="vertical" plotX={geo.plotX} plotY={geo.plotY} plotWidth={geo.plotWidth} plotHeight={geo.plotHeight}
          trackColor={geo.trackColor} textColor={geo.textColor} fontFamily={fontFamily}
          showGrid={Boolean(item.design?.chartShowGrid)} gridAxis={geo.gridAxis}
        />
        {/* Línea base horizontal bajo las barras. */}
        <Line points={[geo.plotX, geo.baselineY, w, geo.baselineY]} stroke={geo.trackColor} strokeWidth={geo.baselineThickness} opacity={0.45} lineCap="round" />
        {/* Barras de datos reales con color individual, degradado o destaque y borde opcional. */}
        {geo.bars.map((bar) => {
          const factor = staggeredItemReveal(reveal, bar.index, geo.bars.length);
          const barHeight = bar.height * factor;
          const barY = geo.baselineY - barHeight;
          const barRadius = Math.min(bar.radius, barHeight / 2);
          if (barHeight <= 0.1) return null;
          const stripeTile = shouldStripeBar(item.design?.patternFill, bar.index, item.design?.chartHighlightIndex)
            ? barStripePatternCanvas(bar.solidColor ?? item.color)
            : null;
          return (
            <Group key={`bar-${bar.index}`}>
              <Rect
                x={bar.x}
                y={barY}
                width={bar.width}
                height={barHeight}
                {...(bar.solidColor ? { fill: bar.solidColor } : shapeFillProps(item, bar.width, barHeight))}
                cornerRadius={[barRadius, barRadius, 0, 0]}
                {...(geo.strokeWidth > 0 && {
                  ...borderStrokePaintProps(item, bar.width, barHeight, geo.stroke),
                  strokeWidth: geo.strokeWidth,
                  lineJoin: "round" as const,
                  ...(geo.dash ? { dash: geo.dash, lineCap: "round" as const } : {}),
                })}
                {...shadow}
              />
              {stripeTile && (
                <Rect
                  x={bar.x}
                  y={barY}
                  width={bar.width}
                  height={barHeight}
                  fillPatternImage={stripeTile as unknown as HTMLImageElement}
                  fillPatternRepeat="repeat"
                  cornerRadius={[barRadius, barRadius, 0, 0]}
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
              points={[geo.plotX, geo.refLine.y, w, geo.refLine.y]}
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
        {geo.showValues && geo.bars.map((bar) => {
          const factor = staggeredItemReveal(reveal, bar.index, geo.bars.length);
          const valueOpacity = reveal >= 1 ? 1 : Math.max(0, Math.min(1, (factor - 0.45) / 0.55));
          return bar.valueText && valueOpacity > 0.01 ? (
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
              opacity={valueOpacity}
              align="center"
              wrap="none"
              ellipsis
              listening={false}
            />
          ) : null;
        })}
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
        {/* Anotaciones nativas (`design.chartCallouts`) entrando suavemente al completarse el crecimiento de barras. */}
        {item.design?.chartCallouts?.length && (reveal >= 1 || reveal > 0.65) ? (
          <Group opacity={reveal >= 1 ? 1 : Math.min(1, (reveal - 0.65) / 0.35)}>
            <ChartCalloutsArtwork
              fontFamily={fontFamily}
              callouts={layoutChartCallouts(
                item.design.chartCallouts
                  .map((callout) => {
                    const bar = geo.bars[callout.index];
                    if (!bar) return null;
                    // Si la cifra está impresa arriba de la barra, deja aire suficiente para que el círculo marcador (r=5.5) no roce los dígitos.
                    const anchorY = geo.showValues && bar.valueText ? Math.max(8, bar.valueY - 10) : bar.y;
                    return { callout, x: bar.centerX, y: anchorY, defaultColor: bar.solidColor ?? item.color };
                  })
                  .filter((entry): entry is NonNullable<typeof entry> => entry !== null),
                w,
                h,
                Math.max(11, Math.min(16, Math.round(h * 0.042))),
                (txt, size, bold = true) => measureChartTextWidth(txt, size, fontFamily, bold),
                {
                  avoidBoxes: geo.showValues
                    ? geo.bars
                      .filter((b) => Boolean(b.valueText))
                      .map((b) => {
                        const tw = Math.min(geo.slotWidth, measureChartTextWidth(b.valueText, geo.valueFontSize, fontFamily, true) + 10);
                        return { x: b.centerX - tw / 2, y: b.valueY - 2, width: tw, height: geo.valueFontSize + 6 };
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

  if (isDonutChartStyle(style)) {
    const geo = donutChartGeometry(item);
    const safeReveal = Math.max(0, Math.min(1, Number.isFinite(reveal) ? reveal : 1));
    const outsideFontSize = geo.hasLabels ? geo.labelFontSize : geo.valueFontSize;
    // Radio de recorte angular generoso para no cortar sectores destacados desplazados ni sombras.
    const sweepClipRadius = Math.hypot(w, h);
    /** Opacidad suave de la etiqueta de un sector conforme el barrido radial cruza su ángulo medio. */
    const sliceLabelOpacity = (midAngle: number) => {
      if (safeReveal >= 1) return 1;
      const midProgress = Math.max(0, Math.min(1, (midAngle - geo.startAngleRad) / (Math.PI * 2)));
      return Math.max(0, Math.min(1, (safeReveal - (midProgress - 0.05)) / 0.18));
    };
    const centerAlpha = safeReveal >= 1 ? 1 : Math.max(0, Math.min(1, safeReveal * 1.4));
    return (
      <Group>
        {/* Pista anular sutil visible en separaciones y cuando todos los valores son 0. */}
        {geo.trackPath && (
          <Path data={geo.trackPath} fill={geo.trackColor} opacity={0.14} />
        )}
        {/* Sectores proporcionales: en `dataReveal` se descubren con barrido angular nativo `ctx.arc`. */}
        {safeReveal > 0.001 && (
          <Group
            {...(safeReveal < 1 && {
              clipFunc: (ctx) => {
                ctx.beginPath();
                ctx.moveTo(geo.cx, geo.cy);
                ctx.arc(geo.cx, geo.cy, sweepClipRadius, geo.startAngleRad, geo.startAngleRad + Math.PI * 2 * safeReveal, false);
                ctx.closePath();
              },
            })}
          >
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
          </Group>
        )}
        {/* Porcentajes centrados sobre el arco cuando caben dentro del anillo. */}
        {geo.slices.map((slice) => {
          const insideWidth = Math.max(72, geo.valueFontSize * (geo.decimals > 0 ? 5.2 : 4.5));
          const alpha = sliceLabelOpacity(slice.midAngle);
          return slice.insideText && alpha > 0.01 ? (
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
              opacity={alpha}
              align="center"
              wrap="none"
              listening={false}
            />
          ) : null;
        })}
        {/* Etiquetas radiales externas (permiten envolver en 2 líneas si etiqueta + porcentaje es larga). */}
        {geo.slices.map((slice) => {
          const alpha = sliceLabelOpacity(slice.midAngle);
          return slice.outsideText && alpha > 0.01 ? (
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
              opacity={alpha}
              align={slice.outsideAlign}
              wrap="word"
              listening={false}
            />
          ) : null;
        })}
        {/* Dato central nativo dentro del agujero de la dona (`chartCenterText` / `chartCenterSubtext`). */}
        {geo.centerText && centerAlpha > 0.01 && (
          <Group listening={false} opacity={centerAlpha}>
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
                  fill={geo.legendTextColor}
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

  // `sparkline`: delega en su componente hermano para mantener `ChartArtwork.tsx` bajo el tope de 500 líneas.
  return <SparklineArtwork item={item} shadow={shadow} reveal={reveal} />;
}
