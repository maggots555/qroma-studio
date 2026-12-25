import { Group, Line, Rect, Text } from "react-konva";
import { borderDashPattern } from "./badgeBorder";
import { borderStrokePaintProps } from "./borderGradient";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { shapeShadowProps } from "./shapeShadow";
import { tableGeometry } from "./tableGeometry";

/**
 * Dibuja la forma paramétrica `table` (tabla nativa editable) con un solo trazado Konva
 * compartido entre el lienzo interactivo, `qroma_medir`, PNG, PDF y PowerPoint (`.pptx`).
 */
export function TableArtwork({ item }: { item: LayerData }) {
  const geo = tableGeometry(item);
  const fontFamily = canvasFont(item.font);
  const { width, height, radius, headerRow, bodyRows, padX, borderColor } = geo;
  const colCount = headerRow.cells.length;
  const strokeInset = geo.borderWidth > 0 ? geo.borderWidth / 2 : 0;
  // Reutiliza el patrón discontinuo y el trazo degradado compartidos por el resto de las formas gráficas.
  const borderDash = borderDashPattern(item.design?.badgeBorderDash, geo.borderWidth);

  return (
    <Group listening={false}>
      {/* Proyecta la sombra exterior sobre la silueta redondeada sin sombrear cada celda por separado. */}
      {(item.shapeShadow ?? 0) > 0 && (
        <Rect
          x={0}
          y={0}
          width={width}
          height={height}
          cornerRadius={radius}
          fill={geo.bodyBg}
          {...shapeShadowProps(item.shapeShadow ?? 0, width, height, { x: 1, y: 1 }, item.design?.shapeShadowColor, item.design?.shadowStyle)}
        />
      )}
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

        {/* Filas de datos con franjas alternas zebra opcionales. */}
        {bodyRows.map((row, rowIdx) => (
          <Group key={`tr-${rowIdx}`}>
            <Rect x={0} y={row.y} width={width} height={row.height + 0.5} fill={row.fill} />
            {row.cells.map((cell, colIdx) => (
              <Text
                key={`td-${rowIdx}-${colIdx}`}
                x={cell.x + padX}
                y={row.y + 2}
                width={Math.max(4, cell.width - padX * 2)}
                height={Math.max(8, row.height - 4)}
                text={cell.text}
                fontFamily={fontFamily}
                fontSize={geo.bodyFontSize}
                fill={geo.textColor}
                align={cell.align}
                verticalAlign="middle"
                lineHeight={1.15}
                wrap="word"
                ellipsis
              />
            ))}
            <Line points={[0, row.y, width, row.y]} stroke={borderColor} strokeWidth={1} opacity={0.85} />
          </Group>
        ))}

        {/* Encabezado sólido en la parte superior con contraste automático. */}
        <Rect x={0} y={headerRow.y} width={width} height={headerRow.height} fill={headerRow.fill} />
        {headerRow.cells.map((cell, colIdx) => (
          <Text
            key={`th-${colIdx}`}
            x={cell.x + padX}
            y={headerRow.y + 2}
            width={Math.max(4, cell.width - padX * 2)}
            height={Math.max(8, headerRow.height - 4)}
            text={cell.text}
            fontFamily={fontFamily}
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
      </Group>

      {/* Marco exterior continuo, discontinuo o con degradado respetando el mismo cornerRadius. */}
      {geo.borderWidth > 0 && (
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
      )}
    </Group>
  );
}
