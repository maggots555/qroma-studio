import { Circle, Group, Line, Text } from "react-konva";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { slicePolylineByFraction } from "./motionGeometry";
import { timelineGeometry } from "./timelineGeometry";

/**
 * Dibuja la forma paramétrica `timeline` (línea de tiempo horizontal o vertical) con un solo
 * trazado Konva compartido entre el lienzo interactivo, `qroma_medir` y la exportación PNG.
 */
export function TimelineArtwork({ item, reveal = 1 }: { item: LayerData; reveal?: number }) {
  const geo = timelineGeometry(item);
  const fontFamily = canvasFont(item.font);
  const safeReveal = Math.max(0, Math.min(1, Number.isFinite(reveal) ? reveal : 1));
  // Traza progresivamente el eje principal a velocidad constante durante `dataReveal`.
  const spinePts = safeReveal < 1 && geo.linePoints.length >= 4
    ? slicePolylineByFraction(
      [
        { x: geo.linePoints[0], y: geo.linePoints[1] },
        { x: geo.linePoints[2], y: geo.linePoints[3] },
      ],
      safeReveal,
    ).flatMap((pt) => [pt.x, pt.y])
    : geo.linePoints;
  const isVertical = item.design?.timelineOrientation === "vertical";

  return (
    <Group listening={false}>
      {spinePts.length >= 4 && (
        <Line
          points={spinePts}
          stroke={geo.lineColor}
          strokeWidth={geo.strokeWidth}
          lineCap="round"
          opacity={0.75}
        />
      )}
      {geo.nodes.map((node) => {
        const nodePos = geo.nodes.length > 1 ? node.index / (geo.nodes.length - 1) : 0;
        const alpha = safeReveal >= 1 ? 1 : Math.max(0, Math.min(1, (safeReveal - nodePos * 0.72) / 0.28));
        if (alpha <= 0.01) return null;
        const dotScale = safeReveal >= 1 ? 1 : 0.55 + 0.45 * alpha;
        const nudge = safeReveal >= 1 ? 0 : (1 - alpha) * 8;
        // En horizontal alternado, los bloques superiores emergen hacia arriba desde el eje y los inferiores hacia abajo.
        const textOffsetX = isVertical ? nudge : 0;
        const textOffsetY = isVertical ? 0 : (node.side === "above" ? -nudge : nudge);
        return (
          <Group key={`tl-${node.index}`} opacity={alpha}>
            {/* El círculo del hito permanece anclado exactamente sobre el eje para no despegarse de la línea. */}
            <Circle
              x={node.nodeX}
              y={node.nodeY}
              radius={geo.nodeRadius * dotScale}
              fill={node.color}
              stroke="#ffffff"
              strokeWidth={Math.max(2, Math.round(geo.nodeRadius * (geo.numbered ? 0.16 : 0.25)))}
            />
            {geo.numbered && (
              <Text
                x={node.nodeX - geo.nodeRadius}
                y={node.nodeY - geo.numberFontSize * 0.52}
                width={geo.nodeRadius * 2}
                text={String(node.index + 1)}
                fontFamily={fontFamily}
                fontSize={geo.numberFontSize}
                fontStyle="bold"
                fill={node.numberColor ?? "#ffffff"}
                align="center"
                wrap="none"
              />
            )}
            <Group x={textOffsetX} y={textOffsetY}>
              {node.tickPoints && (
                <Line
                  points={node.tickPoints}
                  stroke={node.color}
                  strokeWidth={2}
                  lineCap="round"
                  opacity={0.55}
                />
              )}
              <Text
                x={node.textX}
                y={node.textY}
                width={node.textWidth}
                text={node.date}
                fontFamily={fontFamily}
                fontSize={node.dateFontSize}
                fontStyle="bold"
                fill={node.color}
                align={node.textAlign}
                wrap="none"
                ellipsis
              />
              <Text
                x={node.textX}
                y={node.textY + node.dateFontSize * 1.24}
                width={node.textWidth}
                text={node.title}
                fontFamily={fontFamily}
                fontSize={node.titleFontSize}
                fontStyle="bold"
                fill={geo.textColor}
                align={node.textAlign}
                lineHeight={1.15}
                wrap="word"
              />
              {node.detail && (
                <Text
                  x={node.textX}
                  y={node.detailY}
                  width={node.textWidth}
                  text={node.detail}
                  fontFamily={fontFamily}
                  fontSize={node.detailFontSize}
                  fill={geo.textColor}
                  opacity={0.82}
                  align={node.textAlign}
                  lineHeight={1.18}
                  wrap="word"
                />
              )}
            </Group>
          </Group>
        );
      })}
    </Group>
  );
}
