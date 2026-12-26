import { Group, Path, Rect, Text } from "react-konva";
import { contrastInkOnHex } from "./chartExtras";
import { canvasFont } from "./fonts";
import { funnelChartGeometry } from "./funnelChartGeometry";
import type { LayerData } from "./model";

/**
 * Dibuja la gráfica paramétrica de embudo (`funnelChart`) con trapecios centrados,
 * etiquetas de etapa a la izquierda, cifras con contraste automático dentro del trapecio
 * (o a la derecha si es estrecho) y pastillas de retención entre etapas (`↓ 56%`).
 */
export function FunnelChartArtwork({ item }: { item: LayerData }) {
  const geo = funnelChartGeometry(item);
  const fontFamily = canvasFont(item.font);

  return (
    <Group listening={false}>
      {geo.stages.map((stage) => {
        const pillH = Math.max(18, geo.rateFontSize + 8);
        return (
          <Group key={`fn-${stage.index}`}>
            {/* Etiqueta de categoría alineada a la izquierda del embudo. */}
            {geo.hasLabels && stage.label && (
              <Text
                x={0}
                y={stage.y}
                width={Math.max(16, geo.labelColW - 4)}
                height={stage.height}
                text={stage.label}
                fontFamily={fontFamily}
                fontSize={geo.labelFontSize}
                fontStyle="bold"
                fill={geo.textColor}
                align="right"
                verticalAlign="middle"
                wrap="none"
                ellipsis
              />
            )}
            {/* Trapecio proporcional de la etapa con borde exterior opcional. */}
            <Path
              data={stage.path}
              fill={stage.color}
              {...(geo.strokeWidth > 0 && {
                stroke: geo.strokeColor,
                strokeWidth: geo.strokeWidth,
                lineJoin: "round" as const,
              })}
            />
            {/* Valor formateado centrado dentro del trapecio o apilado a la derecha cuando es angosto. */}
            {geo.showValues && stage.valueText && (
              stage.valueFitsInside ? (
                <Text
                  x={stage.centerX - stage.topWidth / 2}
                  y={stage.y}
                  width={stage.topWidth}
                  height={stage.height}
                  text={stage.valueText}
                  fontFamily={fontFamily}
                  fontSize={geo.valueFontSize}
                  fontStyle="bold"
                  fill={stage.insideTextColor}
                  align="center"
                  verticalAlign="middle"
                  wrap="none"
                />
              ) : (
                <Text
                  x={stage.outsideValueX}
                  // Si también se dibuja la pastilla de retención, coloca el valor debajo para evitar empalmes.
                  y={stage.stepRateText ? stage.centerY + 2 : stage.y}
                  width={Math.max(24, geo.rateColW)}
                  height={stage.stepRateText ? Math.max(geo.valueFontSize + 4, stage.height / 2 - 2) : stage.height}
                  text={stage.valueText}
                  fontFamily={fontFamily}
                  fontSize={geo.valueFontSize}
                  fontStyle="bold"
                  fill={geo.textColor}
                  align="left"
                  verticalAlign={stage.stepRateText ? "top" : "middle"}
                  wrap="none"
                />
              )
            )}
            {/* Pastilla compacta de retención respecto a la etapa anterior. */}
            {geo.showValues && stage.stepRateText && (
              <Group x={stage.outsideValueX} y={stage.centerY - (stage.valueFitsInside ? pillH / 2 : pillH + 2)}>
                <Rect
                  width={Math.max(46, geo.rateColW - 4)}
                  height={pillH}
                  cornerRadius={pillH / 2}
                  fill={geo.trackColor}
                />
                <Text
                  x={4}
                  y={0}
                  width={Math.max(38, geo.rateColW - 12)}
                  height={pillH}
                  text={stage.stepRateText}
                  fontFamily={fontFamily}
                  fontSize={geo.rateFontSize}
                  fontStyle="bold"
                  fill={contrastInkOnHex(geo.trackColor)}
                  align="center"
                  verticalAlign="middle"
                  wrap="none"
                />
              </Group>
            )}
          </Group>
        );
      })}
    </Group>
  );
}
