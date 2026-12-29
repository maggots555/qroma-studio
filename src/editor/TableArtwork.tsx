import { Group, Line, Path, Rect, Shape, Text } from "react-konva";
import { borderDashPattern } from "./badgeBorder";
import { borderStrokePaintProps } from "./borderGradient";
import { measureQromaTextWidth } from "./canvasTextMeasure";
import { canvasFont } from "./fonts";
import { handDrawnRectPath } from "./handDrawnBorder";
import type { LayerData } from "./model";
import { staggeredItemReveal } from "./motionGeometry";
import { shapeShadowProps } from "./shapeShadow";
import { tableBadgePillY, tableBodyPadY, tableGeometry, type TableCellBox } from "./tableGeometry";

/**
 * Dibuja una celda con insignia de estado tipo pastilla redondeada, alineada horizontalmente
 * según la columna y verticalmente según `geo.verticalAlign` (`top`, `middle` o `bottom`).
 */
function TableBadgeCell({
  cell,
  rowY,
  rowHeight,
  padX,
  fontSize,
  verticalAlign,
}: {
  cell: TableCellBox;
  rowY: number;
  rowHeight: number;
  padX: number;
  fontSize: number;
  verticalAlign: "top" | "middle" | "bottom";
}) {
  const badge = cell.badge!;
  const badgeFontSize = Math.max(10, Math.round(fontSize * 0.88));
  const pillPadX = Math.max(10, Math.round(badgeFontSize * 0.72));
  const pillHeight = Math.min(rowHeight - 10, Math.round(badgeFontSize * 1.72));
  const maxPillWidth = Math.max(24, cell.width - padX * 2);
  const measured = measureQromaTextWidth({
    text: cell.text,
    font: cell.font,
    bold: true,
    fontSize: badgeFontSize,
  });
  const pillWidth = Math.min(maxPillWidth, Math.ceil(measured + pillPadX * 2));
  const pillY = tableBadgePillY(rowY, rowHeight, pillHeight, verticalAlign, fontSize);
  const pillX = cell.align === "center"
    ? cell.x + (cell.width - pillWidth) / 2
    : cell.align === "right"
      ? cell.x + cell.width - padX - pillWidth
      : cell.x + padX;

  return (
    <Group>
      <Rect
        x={pillX}
        y={pillY}
        width={pillWidth}
        height={pillHeight}
        cornerRadius={pillHeight / 2}
        fill={badge.color}
      />
      <Text
        x={pillX + 4}
        y={pillY}
        width={Math.max(4, pillWidth - 8)}
        height={pillHeight}
        text={cell.text}
        fontFamily={canvasFont(cell.font)}
        fontSize={badgeFontSize}
        fontStyle="bold"
        fill={badge.ink}
        align="center"
        verticalAlign="middle"
        wrap="none"
        ellipsis
      />
    </Group>
  );
}

/**
 * Dibuja la forma paramétrica `table` (tabla nativa editable) con un solo trazado Konva
 * compartido entre el lienzo interactivo, `qroma_medir`, PNG, PDF y PowerPoint (`.pptx`).
 */
export function TableArtwork({ item, reveal = 1 }: { item: LayerData; reveal?: number }) {
  const geo = tableGeometry(item);
  const { width, height, radius, headerRow, bodyRows, padX, borderColor, highlightColumn, highlightRow, highlightPalette } = geo;
  const highlightedColX = highlightColumn !== null ? geo.colX[highlightColumn] : 0;
  const highlightedColW = highlightColumn !== null ? geo.colWidths[highlightColumn] : 0;
  const colCount = headerRow.cells.length;
  const strokeInset = geo.borderWidth > 0 ? geo.borderWidth / 2 : 0;
  // Reutiliza el patrón discontinuo, el trazo degradado y el borde orgánico hecho a mano del resto de las formas gráficas.
  const borderDash = borderDashPattern(item.design?.badgeBorderDash, geo.borderWidth);
  const handDrawn = Boolean(item.design?.handDrawn);
  const handSeed = item.id || item.name;
  const handShadowPath = handDrawn && (item.shapeShadow ?? 0) > 0
    ? handDrawnRectPath(width, height, radius, handSeed)
    : null;
  const handBorderPath = handDrawn && geo.borderWidth > 0
    ? handDrawnRectPath(Math.max(1, width - geo.borderWidth), Math.max(1, height - geo.borderWidth), Math.max(0, radius - strokeInset), handSeed)
    : null;

  return (
    <Group listening={false}>
      {/* Proyecta la sombra exterior sobre la silueta redondeada (u orgánica si handDrawn) sin sombrear cada celda. */}
      {(item.shapeShadow ?? 0) > 0 && (handShadowPath ? (
        <Path
          data={handShadowPath}
          fill={geo.bodyBg}
          {...shapeShadowProps(item.shapeShadow ?? 0, width, height, { x: 1, y: 1 }, item.design?.shapeShadowColor, item.design?.shadowStyle)}
        />
      ) : (
        <Rect
          x={0}
          y={0}
          width={width}
          height={height}
          cornerRadius={radius}
          fill={geo.bodyBg}
          {...shapeShadowProps(item.shapeShadow ?? 0, width, height, { x: 1, y: 1 }, item.design?.shapeShadowColor, item.design?.shadowStyle)}
        />
      ))}
      {/* Recorta fondo, filas zebra y encabezado al contorno redondeado exterior. */}
      <Group
        clipFunc={(ctx) => {
          ctx.beginPath();
          if (radius > 0) ctx.roundRect(0, 0, width, height, radius);
          else ctx.rect(0, 0, width, height);
          ctx.closePath();
        }}
      >
        <Rect x={0} y={0} width={width} height={height} fill={geo.bodyBg} />

        {/* Filas de datos con franjas alternas zebra, resalte de fila/columna, pastillas y revelado escalonado fila por fila. */}
        {bodyRows.map((row, rowIdx) => {
          const rowReveal = reveal >= 1 ? 1 : staggeredItemReveal(reveal, rowIdx, bodyRows.length, 0.55);
          return (
          <Group key={`tr-${rowIdx}`} opacity={rowReveal} y={rowReveal >= 1 ? 0 : (1 - rowReveal) * 10}>
            <Rect x={0} y={row.y} width={width} height={row.height + 0.5} fill={row.fill} />
            {highlightRow === rowIdx && highlightPalette && (
              <Rect x={0} y={row.y} width={width} height={row.height + 0.5} fill={highlightPalette.tintFill} opacity={0.9} />
            )}
            {highlightColumn !== null && highlightPalette && (
              <Rect x={highlightedColX} y={row.y} width={highlightedColW} height={row.height + 0.5} fill={highlightPalette.tintFill} opacity={highlightRow === rowIdx ? 0.55 : 0.72} />
            )}
            {row.cells.map((cell, colIdx) => (
              <Group key={`td-${rowIdx}-${colIdx}`}>
                {cell.fill && (
                  <Rect x={cell.x} y={row.y} width={cell.width} height={row.height + 0.5} fill={cell.fill} />
                )}
                {cell.badge ? (
                  <TableBadgeCell
                    cell={cell}
                    rowY={row.y}
                    rowHeight={row.height}
                    padX={padX}
                    fontSize={geo.bodyFontSize}
                    verticalAlign={geo.verticalAlign}
                  />
                ) : (() => {
                  const padY = tableBodyPadY(geo.verticalAlign, geo.bodyFontSize, row.height);
                  return (
                    <Text
                      x={cell.x + padX}
                      y={row.y + padY}
                      width={Math.max(4, cell.width - padX * 2)}
                      height={Math.max(8, row.height - padY * 2)}
                      text={cell.text}
                      fontFamily={canvasFont(cell.font)}
                      fontSize={geo.bodyFontSize}
                      fontStyle={cell.bold ? "bold" : "normal"}
                      fill={cell.ink ?? geo.textColor}
                      align={cell.align}
                      verticalAlign={geo.verticalAlign}
                      lineHeight={1.15}
                      wrap="word"
                      ellipsis
                    />
                  );
                })()}
              </Group>
            ))}
            <Line points={[0, row.y, width, row.y]} stroke={borderColor} strokeWidth={1} opacity={0.85} />
          </Group>
          );
        })}

        {/* Encabezado sólido en la parte superior con contraste automático, resalte de columna y tipografía por columna. */}
        <Rect x={-0.5} y={-0.5} width={width + 1} height={headerRow.height + 0.5} fill={headerRow.fill} />
        {highlightColumn !== null && highlightPalette && (
          <>
            <Rect x={highlightedColX} y={-0.5} width={highlightedColW} height={headerRow.height + 0.5} fill={highlightPalette.headerTintFill} />
            <Rect x={highlightedColX} y={0} width={highlightedColW} height={4} fill={highlightPalette.accentColor} />
          </>
        )}
        {headerRow.cells.map((cell, colIdx) => (
          <Text
            key={`th-${colIdx}`}
            x={cell.x + padX}
            y={headerRow.y + 2}
            width={Math.max(4, cell.width - padX * 2)}
            height={Math.max(8, headerRow.height - 4)}
            text={cell.text}
            fontFamily={canvasFont(cell.font)}
            fontSize={geo.headerFontSize}
            fontStyle="bold"
            fill={geo.headerInk}
            align={cell.align}
            verticalAlign="middle"
            lineHeight={1.15}
            wrap="word"
            ellipsis
          />
        ))}

        {/* Líneas divisorias verticales suaves entre columnas (solo cuerpo para dejar limpio el encabezado). */}
        {Array.from({ length: Math.max(0, colCount - 1) }, (_, idx) => {
          const x = geo.colX[idx + 1];
          return (
            <Line
              key={`tc-${idx}`}
              points={[x, headerRow.height, x, height]}
              stroke={borderColor}
              strokeWidth={1}
              opacity={0.45}
            />
          );
        })}
        {/* Contornos finos de acento para la fila y/o columna destacada (recortados al radio exterior). */}
        {highlightRow !== null && highlightPalette && (() => {
          const row = bodyRows[highlightRow];
          const rowReveal = reveal >= 1 ? 1 : staggeredItemReveal(reveal, highlightRow, bodyRows.length, 0.55);
          const dy = rowReveal >= 1 ? 0 : (1 - rowReveal) * 10;
          return (
            <Group opacity={rowReveal} y={dy}>
              <Line points={[0, row.y, width, row.y]} stroke={highlightPalette.accentColor} strokeWidth={1.5} opacity={0.85} />
              <Line points={[0, row.y + row.height, width, row.y + row.height]} stroke={highlightPalette.accentColor} strokeWidth={1.5} opacity={0.85} />
            </Group>
          );
        })()}
        {highlightColumn !== null && highlightPalette && (
          <>
            <Line points={[highlightedColX, 0, highlightedColX, height]} stroke={highlightPalette.accentColor} strokeWidth={1.5} opacity={0.7} />
            <Line points={[highlightedColX + highlightedColW, 0, highlightedColX + highlightedColW, height]} stroke={highlightPalette.accentColor} strokeWidth={1.5} opacity={0.7} />
          </>
        )}
      </Group>

      {/* Marco exterior: con handDrawn usa trazo orgánico alrededor de la tabla; si no, rodea toda la tabla
          cuando el borde es explícito o solo el cuerpo por defecto para dejar limpias las esquinas del encabezado. */}
      {geo.borderWidth > 0 && (handBorderPath ? (
        <Path
          x={strokeInset}
          y={strokeInset}
          data={handBorderPath}
          {...borderStrokePaintProps(item, Math.max(1, width - geo.borderWidth), Math.max(1, height - geo.borderWidth), geo.borderColorOuter)}
          strokeWidth={geo.borderWidth}
          lineJoin="round"
          {...(borderDash ? { dash: borderDash, lineCap: "round" as const } : {})}
        />
      ) : geo.hasExplicitBorder ? (
        <Rect
          x={strokeInset}
          y={strokeInset}
          width={Math.max(1, width - geo.borderWidth)}
          height={Math.max(1, height - geo.borderWidth)}
          cornerRadius={Math.max(0, radius - strokeInset)}
          {...borderStrokePaintProps(item, Math.max(1, width - geo.borderWidth), Math.max(1, height - geo.borderWidth), geo.borderColorOuter)}
          strokeWidth={geo.borderWidth}
          lineJoin="round"
          {...(borderDash ? { dash: borderDash, lineCap: "round" as const } : {})}
        />
      ) : (
        <Shape
          stroke={geo.borderColorOuter}
          strokeWidth={geo.borderWidth}
          lineJoin="round"
          sceneFunc={(ctx, shape) => {
            const inset = geo.borderWidth / 2;
            const r = Math.min(Math.max(0, radius - inset), Math.max(0, (height - headerRow.height) / 2));
            ctx.beginPath();
            ctx.moveTo(inset, headerRow.height);
            ctx.lineTo(inset, height - inset - r);
            if (r > 0) ctx.arcTo(inset, height - inset, inset + r, height - inset, r);
            else ctx.lineTo(inset, height - inset);
            ctx.lineTo(width - inset - r, height - inset);
            if (r > 0) ctx.arcTo(width - inset, height - inset, width - inset, height - inset - r, r);
            else ctx.lineTo(width - inset, height - inset);
            ctx.lineTo(width - inset, headerRow.height);
            ctx.strokeShape(shape);
          }}
        />
      ))}
    </Group>
  );
}
