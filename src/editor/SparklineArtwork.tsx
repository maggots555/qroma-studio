import { Circle, Group, Line, Path, Rect, Text } from "react-konva";
import { layoutChartCallouts } from "./chartCallouts";
import { ChartCalloutsArtwork } from "./ChartCalloutsArtwork";
import { chartValueFormatOptions, contrastInkOnHex } from "./chartExtras";
import { measureChartTextWidth } from "./chartRefLabel";
import { defaultGradientEnd } from "./designs";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { sparklineGeometry } from "./sparklineGeometry";
import { sparklinePeakCallouts } from "./sparklinePeaks";

/** Convierte un hex `#rrggbb` a `rgba(...)` con la opacidad indicada para el área bajo la curva. */
function hexWithAlpha(hex: string, alpha: number): string {
  const clean = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-f]{6}$/i.test(clean)) return `rgba(27, 138, 126, ${alpha})`;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Dibuja la gráfica paramétrica de tendencia (`sparkline`) con guías horizontales,
 * área translúcida degradada opcional, nodos, línea de referencia, etiquetas y pastillas de pico/valle.
 * Vive en su propio componente para mantener `ChartArtwork.tsx` por debajo del tope de 500 líneas.
 */
export function SparklineArtwork({
  item,
  shadow,
  reveal = 1,
}: {
  item: LayerData;
  shadow: Record<string, unknown>;
  reveal?: number;
}) {
  const w = item.width;
  const h = item.height;
  const safeReveal = Math.max(0, Math.min(1, Number.isFinite(reveal) ? reveal : 1));
  const fontFamily = canvasFont(item.font);
  const geo = sparklineGeometry(item);
  // Recorte horizontal izquierdo → derecho sincronizado entre el área degradada y el trazo de la curva.
  const clipRight = geo.padX + geo.plotW * safeReveal + geo.strokeWidth;
  /** Progreso de aparición de cada nodo conforme el barrido cruza su abscisa `x`. */
  const pointAlpha = (ptX: number) => {
    if (safeReveal >= 1) return 1;
    const progress = geo.plotW > 0 ? (ptX - geo.padX) / geo.plotW : 0;
    return Math.max(0, Math.min(1, (safeReveal - progress + 0.06) / 0.14));
  };
  const calloutAlpha = safeReveal >= 1 ? 1 : Math.max(0, Math.min(1, (safeReveal - 0.65) / 0.35));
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
      customValueLabels: item.design?.chartValueLabels,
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
      {/* Área translúcida y trazo principal revelados juntos de izquierda a derecha en `dataReveal`. */}
      {safeReveal > 0.001 && (
        <Group
          {...(safeReveal < 1 && {
            clipFunc: (ctx) => {
              // Margen generoso en izquierda/arriba/abajo para no cortar sombras ni remates gruesos de la curva.
              ctx.beginPath();
              ctx.rect(-48, -48, Math.max(0, clipRight + 48), h + 96);
            },
          })}
        >
          {geo.showArea && geo.areaPath && (
            <Path
              data={geo.areaPath}
              fillLinearGradientStartPoint={{ x: 0, y: geo.padTop }}
              fillLinearGradientEndPoint={{ x: 0, y: geo.bottomY }}
              fillLinearGradientColorStops={[0, hexWithAlpha(item.color, 0.34), 1, hexWithAlpha(item.color, 0.02)]}
            />
          )}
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
        </Group>
      )}
      {/* Nodos circulares sobre cada valor con soporte para chartColors y halo enfático en el destacado. */}
      {geo.showDots && geo.points.map((pt) => {
        const alpha = pointAlpha(pt.x);
        if (alpha <= 0.01) return null;
        const dotScale = safeReveal >= 1 ? 1 : 0.4 + 0.6 * alpha;
        const dotFill = pt.solidColor ?? item.color;
        return (
          <Group key={`dot-${pt.index}`} opacity={alpha}>
            {pt.highlighted && (
              <Circle x={pt.x} y={pt.y} radius={geo.dotRadius * 2.1 * dotScale} fill={dotFill} opacity={0.25} />
            )}
            <Circle
              x={pt.x}
              y={pt.y}
              radius={(pt.highlighted ? geo.dotRadius * 1.35 : geo.dotRadius) * dotScale}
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
      {/* Valores formateados o personalizados sobre cada punto (centrados en su nodo). */}
      {geo.showValues && geo.points.map((pt) => {
        const alpha = pointAlpha(pt.x);
        return pt.valueText && alpha > 0.01 ? (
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
            opacity={alpha}
            align="center"
            wrap="none"
            ellipsis
            listening={false}
          />
        ) : null;
      })}
      {/* Etiquetas cortas centradas bajo cada punto (incluidos el primero y el último). */}
      {geo.hasLabels && geo.points.map((pt) => (
        pt.label && pt.showLabel ? (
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
      {calloutAlpha > 0.01 && peakCallouts.map((callout) => (
        <Group key={`peak-${callout.kind}`} x={callout.x} y={callout.y} opacity={calloutAlpha} listening={false}>
          <Rect width={callout.width} height={callout.height} fill={callout.bgColor} cornerRadius={callout.height / 2} />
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
      {/* Anotaciones nativas (`design.chartCallouts`) ancladas a los nodos de la tendencia. */}
      {item.design?.chartCallouts?.length && calloutAlpha > 0.01 ? (
        <Group opacity={calloutAlpha}>
          <ChartCalloutsArtwork
            fontFamily={fontFamily}
            callouts={layoutChartCallouts(
              item.design.chartCallouts
                .map((callout) => {
                  const pt = geo.points[callout.index];
                  if (!pt) return null;
                  return { callout, x: pt.x, y: pt.y, defaultColor: pt.solidColor ?? item.color };
                })
                .filter((entry): entry is NonNullable<typeof entry> => entry !== null),
              w,
              h,
              Math.max(11, Math.min(16, Math.round(h * 0.048))),
              (txt, size, bold = true) => measureChartTextWidth(txt, size, fontFamily, bold),
            )}
          />
        </Group>
      ) : null}
    </Group>
  );
}
