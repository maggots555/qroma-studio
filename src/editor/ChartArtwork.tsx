import { Circle, Group, Line, Path, Rect } from "react-konva";
import { barChartGeometry, isBarChartStyle, isDonutChartStyle, sparklineGeometry } from "./chartGeometry";
import { defaultGradientEnd } from "./designs";
import { donutChartGeometry } from "./donutChartGeometry";
import { shapeFillProps } from "./gradientFill";
import type { LayerData } from "./model";
import { shapeShadowProps } from "./shapeShadow";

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
  const shadow = shapeShadowProps(
    item.shapeShadow ?? 0,
    w,
    h,
    { x: 1, y: 1 },
    item.design?.shapeShadowColor,
    item.design?.shadowStyle,
  );

  if (isBarChartStyle(style)) {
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
        {/* Línea base horizontal bajo las barras. */}
        <Line
          points={[0, geo.baselineY, w, geo.baselineY]}
          stroke={geo.trackColor}
          strokeWidth={geo.baselineThickness}
          opacity={0.45}
          lineCap="round"
        />
        {/* Barras de datos reales con degradado o destaque individual y borde opcional. */}
        {geo.bars.map((bar) => (
          <Rect
            key={`bar-${bar.index}`}
            x={bar.x}
            y={bar.y}
            width={bar.width}
            height={bar.height}
            {...(bar.highlighted ? { fill: geo.highlightColor } : shapeFillProps(item, bar.width, bar.height))}
            cornerRadius={[bar.radius, bar.radius, 0, 0]}
            {...(geo.strokeWidth > 0 && {
              stroke: geo.stroke,
              strokeWidth: geo.strokeWidth,
              lineJoin: "round" as const,
              ...(geo.dash ? { dash: geo.dash, lineCap: "round" as const } : {}),
            })}
            {...shadow}
          />
        ))}
      </Group>
    );
  }

  if (isDonutChartStyle(style)) {
    const geo = donutChartGeometry(item);
    return (
      <Group>
        {/* Pista anular sutil visible en separaciones y cuando todos los valores son 0. */}
        {geo.trackPath && (
          <Path data={geo.trackPath} fill={geo.trackColor} opacity={0.14} />
        )}
        {/* Sectores proporcionales con desplazamiento radial opcional en el dato destacado. */}
        {geo.slices.map((slice) => (
          <Path
            key={`slice-${slice.index}`}
            data={slice.path}
            x={slice.offsetX}
            y={slice.offsetY}
            fill={slice.color}
            {...(geo.strokeWidth > 0 && {
              stroke: geo.stroke,
              strokeWidth: geo.strokeWidth,
              lineJoin: "round" as const,
              ...(geo.dash ? { dash: geo.dash, lineCap: "round" as const } : {}),
            })}
            {...shadow}
          />
        ))}
      </Group>
    );
  }

  // `sparkline`: curva de tendencia con guías horizontales, área degradada opcional y puntos.
  const geo = sparklineGeometry(item);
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
      {/* Nodos circulares sobre cada valor y halo enfático en el índice destacado. */}
      {geo.showDots && geo.points.map((pt) => (
        <Group key={`dot-${pt.index}`}>
          {pt.highlighted && (
            <Circle
              x={pt.x}
              y={pt.y}
              radius={geo.dotRadius * 2.1}
              fill={geo.highlightColor}
              opacity={0.25}
            />
          )}
          <Circle
            x={pt.x}
            y={pt.y}
            radius={pt.highlighted ? geo.dotRadius * 1.35 : geo.dotRadius}
            fill={pt.highlighted ? geo.highlightColor : item.color}
          />
        </Group>
      ))}
    </Group>
  );
}
