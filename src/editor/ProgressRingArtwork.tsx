import { Circle, Group, Shape, Text } from "react-konva";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { progressRingGeometry } from "./progressRingGeometry";
import { shapeShadowProps } from "./shapeShadow";

/**
 * Dibuja el anillo KPI compacto (`progressRing`) en Konva:
 * pista circular de fondo, arco activo redondeado (sólido o degradado lineal) y cifra central con subtítulo opcional.
 */
export function ProgressRingArtwork({ item, reveal = 1 }: { item: LayerData; reveal?: number }) {
  const geo = progressRingGeometry(item, reveal);
  const fontFamily = canvasFont(item.font);
  const shadow = shapeShadowProps(
    item.shapeShadow ?? 0,
    item.width,
    item.height,
    { x: 1, y: 1 },
    item.design?.shapeShadowColor,
    item.design?.shadowStyle,
  );

  return (
    <Group listening={false}>
      {/* Pista circular de fondo sobre la cual avanza el arco activo. */}
      <Circle
        x={geo.cx}
        y={geo.cy}
        radius={geo.radius}
        stroke={geo.trackColor}
        strokeWidth={geo.strokeWidth}
        {...shadow}
      />
      {/* Arco activo redondeado trazado directo con `ctx.arc` para evitar cortes del `lineCap` por redondeo SVG. */}
      {geo.sweepDeg > 0.01 && (
        <Shape
          key={geo.gradientFill ? "ring-grad" : "ring-solid"}
          width={item.width}
          height={item.height}
          listening={false}
          strokeWidth={geo.strokeWidth}
          lineCap="round"
          {...(geo.gradientFill
            ? {
                strokeLinearGradientStartPoint: { x: geo.cx - geo.radius, y: geo.cy - geo.radius },
                strokeLinearGradientEndPoint: { x: geo.cx + geo.radius, y: geo.cy + geo.radius },
                strokeLinearGradientColorStops: [0, geo.color, 1, geo.endColor],
              }
            : { stroke: geo.color })}
          sceneFunc={(ctx, shape) => {
            const startRad = ((geo.startAngle - 90) * Math.PI) / 180;
            const sweepRad = (Math.min(360, geo.sweepDeg) * Math.PI) / 180;
            ctx.beginPath();
            ctx.arc(geo.cx, geo.cy, geo.radius, startRad, startRad + sweepRad, false);
            ctx.strokeShape(shape);
          }}
        />
      )}
      {/* Dato central KPI (por defecto el porcentaje formateado). */}
      <Text
        x={geo.cx - geo.centerMaxWidth / 2}
        y={geo.textTopY}
        width={geo.centerMaxWidth}
        text={geo.centerText}
        fontFamily={fontFamily}
        fontSize={geo.centerFontSize}
        fontStyle="bold"
        fill={geo.textColor}
        align="center"
        wrap="none"
        ellipsis
      />
      {/* Subtítulo discreto opcional debajo del valor central, acotado a la cuerda real del círculo. */}
      {geo.centerSubtext && (
        <Text
          x={geo.cx - geo.subMaxWidth / 2}
          y={geo.subY}
          width={geo.subMaxWidth}
          text={geo.centerSubtext}
          fontFamily={fontFamily}
          fontSize={geo.subFontSize}
          fill={geo.textColor}
          opacity={0.78}
          align="center"
          wrap="none"
          ellipsis
        />
      )}
      {/* Etiqueta discreta del porcentaje restante cuando `design.chartShowValues` está activo. */}
      {geo.remainderText && (
        <Text
          x={geo.cx - geo.remainderMaxWidth / 2}
          y={geo.remY}
          width={geo.remainderMaxWidth}
          text={geo.remainderText}
          fontFamily={fontFamily}
          fontSize={geo.remainderFontSize}
          fill={geo.textColor}
          opacity={0.62}
          align="center"
          wrap="none"
          ellipsis
        />
      )}
    </Group>
  );
}
