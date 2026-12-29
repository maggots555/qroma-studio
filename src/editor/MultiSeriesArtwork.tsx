import { Circle, Group, Line, Path, Rect, Text } from "react-konva";
import { layoutChartCallouts } from "./chartCallouts";
import { ChartCalloutsArtwork } from "./ChartCalloutsArtwork";
import { contrastInkOnHex } from "./chartExtras";
import { measureChartTextWidth } from "./chartRefLabel";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { staggeredItemReveal } from "./motionGeometry";
import {
  groupedBarGeometry,
  isGroupedBarStyle,
  multiLineGeometry,
  type MultiSeriesLegendItem,
} from "./multiSeriesChart";

/** Dibuja la línea horizontal de referencia y, si existe, su pastilla de etiqueta con contraste automático. */
function MultiSeriesRefLine({
  plotX,
  plotW,
  refLine,
  fontFamily,
}: {
  plotX: number;
  plotW: number;
  refLine: { y: number; color: string; label: string; labelX: number; labelY: number; pillWidth: number; pillHeight: number; fontSize: number };
  fontFamily: string;
}) {
  return (
    <Group>
      <Line
        points={[plotX, refLine.y, plotX + plotW, refLine.y]}
        stroke={refLine.color}
        strokeWidth={2}
        dash={[8, 6]}
      />
      {refLine.label && refLine.pillWidth > 0 && (
        <Group x={refLine.labelX} y={refLine.labelY}>
          <Rect width={refLine.pillWidth} height={refLine.pillHeight} fill={refLine.color} cornerRadius={refLine.pillHeight / 2} />
          <Text
            x={6}
            y={Math.round((refLine.pillHeight - refLine.fontSize) / 2)}
            width={Math.max(20, refLine.pillWidth - 12)}
            text={refLine.label}
            fontFamily={fontFamily}
            fontSize={refLine.fontSize}
            fontStyle="bold"
            fill={contrastInkOnHex(refLine.color)}
            align="center"
            wrap="none"
            ellipsis
          />
        </Group>
      )}
    </Group>
  );
}

/** Leyenda horizontal compartida reutilizada por `groupedBar` y `multiLine`. */
function MultiSeriesLegend({
  items,
  fontFamily,
  color,
}: {
  items: readonly MultiSeriesLegendItem[];
  fontFamily: string;
  color: string;
}) {
  return (
    <>
      {items.map((entry) => (
        <Group key={`ms-leg-${entry.index}`} x={entry.x} y={entry.y}>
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
            text={entry.label}
            fontFamily={fontFamily}
            fontSize={entry.fontSize}
            fill={color}
            align="left"
            wrap="none"
            ellipsis
          />
        </Group>
      ))}
    </>
  );
}

/**
 * Dibuja las gráficas comparativas multi-serie absolutas `groupedBar` y `multiLine`
 * en Konva, compartiendo cálculo y leyenda con `qroma_medir`, PNG, PDF y PPTX.
 */
export function MultiSeriesArtwork({ item, reveal = 1 }: { item: LayerData; reveal?: number }) {
  const fontFamily = canvasFont(item.font);
  const safeReveal = Math.max(0, Math.min(1, Number.isFinite(reveal) ? reveal : 1));

  if (isGroupedBarStyle(item.style)) {
    const geo = groupedBarGeometry(item);
    const totalBars = geo.groups.reduce((sum, grp) => sum + grp.bars.length, 0);
    let runningIndex = 0;
    return (
      <Group listening={false}>
        {geo.gridYs.map((gy, idx) => (
          <Group key={`gb-grid-${idx}`}>
            <Line
              points={[geo.plotX, gy, geo.plotX + geo.plotW, gy]}
              stroke={geo.trackColor}
              strokeWidth={1}
              dash={[4, 4]}
              opacity={0.75}
            />
            {geo.gridAxis.ticks[idx] && (
              <Text
                x={0}
                y={gy - geo.gridAxis.fontSize * 0.65}
                width={Math.max(12, geo.gridAxis.leftPad - 6)}
                text={geo.gridAxis.ticks[idx].label}
                fontFamily={fontFamily}
                fontSize={geo.gridAxis.fontSize}
                fill={geo.textColor}
                opacity={0.78}
                align="right"
                wrap="none"
              />
            )}
          </Group>
        ))}
        <Line
          points={[geo.plotX, geo.baselineY, geo.plotX + geo.plotW, geo.baselineY]}
          stroke={geo.trackColor}
          strokeWidth={geo.baselineThickness}
        />
        {geo.groups.map((grp) => (
          <Group key={`gb-grp-${grp.index}`}>
            {grp.bars.map((bar) => {
              const barOrder = runningIndex;
              runningIndex += 1;
              const factor = staggeredItemReveal(safeReveal, barOrder, totalBars);
              const barHeight = bar.height * factor;
              const barY = geo.baselineY - barHeight;
              const barRadius = Math.min(bar.radius, barHeight / 2);
              const valueOpacity = safeReveal >= 1 ? 1 : Math.max(0, Math.min(1, (factor - 0.45) / 0.55));
              return (
                <Group key={`gb-bar-${grp.index}-${bar.seriesIndex}`}>
                  {barHeight > 0.1 && (
                    <Rect
                      x={bar.x}
                      y={barY}
                      width={bar.width}
                      height={barHeight}
                      fill={bar.color}
                      cornerRadius={[barRadius, barRadius, 0, 0]}
                    />
                  )}
                  {geo.showValues && bar.valueText && valueOpacity > 0.01 && (
                    <Text
                      x={bar.x - 10}
                      y={Math.max(0, bar.y - geo.valueFontSize * 1.28 - 2)}
                      width={bar.width + 20}
                      text={bar.valueText}
                      fontFamily={fontFamily}
                      fontSize={geo.valueFontSize}
                      fontStyle="bold"
                      fill={geo.textColor}
                      opacity={valueOpacity}
                      align="center"
                      wrap="none"
                    />
                  )}
                </Group>
              );
            })}
            {geo.hasLabels && grp.label && (
              <Text
                x={grp.centerX - grp.slotW / 2}
                y={geo.labelY}
                width={grp.slotW}
                text={grp.label}
                fontFamily={fontFamily}
                fontSize={geo.labelFontSize}
                fill={geo.textColor}
                align="center"
                wrap="none"
                ellipsis
              />
            )}
          </Group>
        ))}
        {geo.refLine && (
          <MultiSeriesRefLine plotX={geo.plotX} plotW={geo.plotW} refLine={geo.refLine} fontFamily={fontFamily} />
        )}
        <MultiSeriesLegend items={geo.legendItems} fontFamily={fontFamily} color={geo.legendTextColor} />
      </Group>
    );
  }

  const geo = multiLineGeometry(item);
  // Barrido horizontal izquierdo → derecho sincronizado para todas las series y sus nodos.
  const clipRight = geo.plotX + geo.plotW * safeReveal + geo.strokeWidth;
  const lineDotAlpha = (ptX: number) => {
    if (safeReveal >= 1) return 1;
    const progress = geo.plotW > 0 ? (ptX - geo.plotX) / geo.plotW : 0;
    return Math.max(0, Math.min(1, (safeReveal - progress + 0.06) / 0.14));
  };
  const calloutAlpha = safeReveal >= 1 ? 1 : Math.max(0, Math.min(1, (safeReveal - 0.65) / 0.35));
  return (
    <Group listening={false}>
      {geo.gridYs.map((gy, idx) => (
        <Group key={`ml-grid-${idx}`}>
          <Line
            points={[geo.plotX, gy, geo.plotX + geo.plotW, gy]}
            stroke={geo.trackColor}
            strokeWidth={1}
            opacity={0.55}
          />
          {geo.gridAxis.ticks[idx] && (
            <Text
              x={0}
              y={gy - geo.gridAxis.fontSize * 0.65}
              width={Math.max(12, geo.gridAxis.leftPad - 6)}
              text={geo.gridAxis.ticks[idx].label}
              fontFamily={fontFamily}
              fontSize={geo.gridAxis.fontSize}
              fill={geo.textColor}
              opacity={0.78}
              align="right"
              wrap="none"
            />
          )}
        </Group>
      ))}
      {geo.gridAxis.minLabel && (
        <Group key="ml-grid-min">
          <Line
            points={[geo.plotX, geo.bottomY, geo.plotX + geo.plotW, geo.bottomY]}
            stroke={geo.trackColor}
            strokeWidth={1}
            opacity={0.7}
          />
          <Text
            x={0}
            y={geo.bottomY - geo.gridAxis.fontSize * 0.65}
            width={Math.max(12, geo.gridAxis.leftPad - 6)}
            text={geo.gridAxis.minLabel}
            fontFamily={fontFamily}
            fontSize={geo.gridAxis.fontSize}
            fill={geo.textColor}
            opacity={0.78}
            align="right"
            wrap="none"
          />
        </Group>
      )}
      {safeReveal > 0.001 && (
        <Group
          {...(safeReveal < 1 && {
            clipFunc: (ctx) => {
              // Margen generoso fuera de la frontera derecha para no recortar trazos gruesos junto a los bordes.
              ctx.beginPath();
              ctx.rect(-48, -48, Math.max(0, clipRight + 48), item.height + 96);
            },
          })}
        >
          {geo.lines.map((line) => (
            <Path
              key={`ml-line-${line.index}`}
              data={line.path}
              stroke={line.color}
              strokeWidth={geo.strokeWidth}
              lineCap="round"
              lineJoin="round"
            />
          ))}
        </Group>
      )}
      {geo.showDots && geo.lines.map((line) => (
        <Group key={`ml-dots-${line.index}`}>
          {line.points.map((pt) => {
            const alpha = lineDotAlpha(pt.x);
            if (alpha <= 0.01) return null;
            const dotScale = safeReveal >= 1 ? 1 : 0.4 + 0.6 * alpha;
            return (
              <Circle
                key={`ml-dot-${line.index}-${pt.index}`}
                x={pt.x}
                y={pt.y}
                radius={geo.dotRadius * dotScale}
                fill={line.color}
                stroke="#ffffff"
                strokeWidth={1.5}
                opacity={alpha}
              />
            );
          })}
        </Group>
      ))}
      {geo.xLabels.map((lbl) => (
        lbl.show ? (
          <Text
            key={`ml-lbl-${lbl.index}`}
            x={lbl.x - Math.max(24, lbl.width + 8) / 2}
            y={geo.labelY}
            width={Math.max(24, lbl.width + 8)}
            text={lbl.label}
            fontFamily={fontFamily}
            fontSize={geo.labelFontSize}
            fill={geo.textColor}
            align="center"
            wrap="none"
          />
        ) : null
      ))}
      {geo.refLine && (
        <MultiSeriesRefLine plotX={geo.plotX} plotW={geo.plotW} refLine={geo.refLine} fontFamily={fontFamily} />
      )}
      {item.design?.chartCallouts?.length && calloutAlpha > 0.01 ? (
        <Group opacity={calloutAlpha}>
          <ChartCalloutsArtwork
            fontFamily={fontFamily}
            callouts={layoutChartCallouts(
              item.design.chartCallouts
                .map((callout) => {
                  const line = geo.lines[callout.seriesIndex ?? 0];
                  const pt = line?.points[callout.index];
                  if (!line || !pt) return null;
                  return { callout, x: pt.x, y: pt.y, defaultColor: line.color };
                })
                .filter((entry): entry is NonNullable<typeof entry> => entry !== null),
              item.width,
              item.height,
              Math.max(11, Math.min(16, Math.round(item.height * 0.042))),
              (txt, size, bold = true) => measureChartTextWidth(txt, size, fontFamily, bold),
            )}
          />
        </Group>
      ) : null}
      <MultiSeriesLegend items={geo.legendItems} fontFamily={fontFamily} color={geo.legendTextColor} />
    </Group>
  );
}
