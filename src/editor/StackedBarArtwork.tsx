import { Group, Rect, Text } from "react-konva";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { staggeredItemReveal } from "./motionGeometry";
import { stackedBarGeometry } from "./stackedBarGeometry";

/**
 * Dibuja la barra apilada 100 % (`stackedBar`), en barra única o multi-fila (`design.stackedRows`),
 * con esquinas redondeadas recortadas, porcentajes interiores de contraste automático y leyenda opcional.
 */
export function StackedBarArtwork({ item, reveal = 1 }: { item: LayerData; reveal?: number }) {
  const geo = stackedBarGeometry(item);
  const fontFamily = canvasFont(item.font);
  const safeReveal = Math.max(0, Math.min(1, Number.isFinite(reveal) ? reveal : 1));
  return (
    <Group listening={false}>
      {geo.rows.map((row) => {
        const rowReveal = staggeredItemReveal(safeReveal, row.index, geo.rows.length);
        const revealWidth = row.barW * rowReveal;
        return (
          <Group key={`sb-row-${row.index}`}>
            {row.label && (
              <Text
                x={row.labelX}
                y={row.labelY}
                width={row.labelWidth}
                height={row.barH}
                text={row.label}
                fontFamily={fontFamily}
                fontSize={geo.rowLabelFontSize}
                fontStyle="bold"
                fill={geo.textColor}
                align="left"
                verticalAlign="middle"
                wrap="none"
                ellipsis
              />
            )}
            {revealWidth > 0.5 && (
              <Group
                clipFunc={(ctx) => {
                  ctx.beginPath();
                  ctx.roundRect(row.barX, row.barY, row.barW, row.barH, row.radius);
                }}
              >
                {/* Recorte progresivo izquierda → derecha dentro de la cápsula redondeada durante `dataReveal`. */}
                <Group
                  {...(rowReveal < 1 && {
                    clipX: row.barX,
                    clipY: row.barY,
                    clipWidth: revealWidth,
                    clipHeight: row.barH,
                  })}
                >
                  {row.segments.map((seg) => {
                    const segMid = (seg.x - row.barX + seg.width * 0.5) / Math.max(1, row.barW);
                    const textOpacity = rowReveal >= 1 ? 1 : Math.max(0, Math.min(1, (rowReveal - segMid + 0.08) / 0.18));
                    return (
                      <Group key={`sb-${row.index}-${seg.index}`}>
                        <Rect
                          x={seg.x}
                          y={seg.y}
                          width={seg.width + 0.5}
                          height={seg.height + 0.5}
                          fill={seg.color}
                        />
                        {seg.showInlineText && textOpacity > 0.01 && (
                          <Text
                            x={seg.x}
                            y={seg.y + (seg.height - geo.valueFontSize * 1.15) / 2}
                            width={seg.width}
                            text={seg.displayText}
                            fontFamily={fontFamily}
                            fontSize={geo.valueFontSize}
                            fontStyle="bold"
                            fill={seg.textColor}
                            opacity={textOpacity}
                            align="center"
                            wrap="none"
                          />
                        )}
                      </Group>
                    );
                  })}
                </Group>
              </Group>
            )}
            {geo.strokeWidth > 0 && (
              <Rect
                x={row.barX + geo.strokeWidth / 2}
                y={row.barY + geo.strokeWidth / 2}
                width={Math.max(1, row.barW - geo.strokeWidth)}
                height={Math.max(1, row.barH - geo.strokeWidth)}
                cornerRadius={row.radius}
                stroke={geo.strokeColor}
                strokeWidth={geo.strokeWidth}
              />
            )}
          </Group>
        );
      })}
      {geo.legendItems.map((entry) => (
        <Group key={`sb-leg-${entry.index}`} x={entry.x} y={entry.y}>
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
  );
}
