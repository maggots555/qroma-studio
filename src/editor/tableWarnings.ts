import type { LayerData, TemplateDocument } from "./model";
import { isTableStyle, tableBodyPadY, tableGeometry, type TableCellBox } from "./tableGeometry";
import { estimateWrappedLines } from "./tableWrapping";

/**
 * Validación de holgura y detección real de recorte en celdas para la forma paramétrica `table`.
 *
 * Vive separado de `tableGeometry.ts` para mantener ambos módulos claros y por debajo del tope
 * de líneas del repositorio.
 */

/** Especificación usada para medir el ancho real del texto de una celda en el lienzo. */
export type TableTextMeasureFn = (spec: {
  text: string;
  font: LayerData["font"];
  bold: boolean;
  fontSize: number;
}) => number;

/** Aviso informativo cuando las filas, columnas o textos de una tabla quedan apretados o se truncan. */
export type TableTightWarning = {
  code: "TABLE_TIGHT";
  severity: "info";
  layer: string;
  index: number;
  rowHeight: number;
  minColWidth: number;
  fontSize: number;
  truncatedCells?: Array<{
    row: number;
    col: number;
    text: string;
    requiredWidth: number;
    availableWidth: number;
    lines?: number;
    maxLines?: number;
  }>;
  hint: string;
};

/**
 * Revisa cada capa `table` visible del documento y emite `TABLE_TIGHT` si el alto de fila o
 * el ancho de columna no dan aire suficiente, o (cuando recibe `measureText` desde Konva) si
 * alguna celda real se trunca o envuelve en demasiados renglones para la altura disponible.
 */
export function tableWarnings(
  doc: TemplateDocument,
  options?: { measureText?: TableTextMeasureFn },
): TableTightWarning[] {
  const warnings: TableTightWarning[] = [];
  const measureText = options?.measureText;

  doc.layers.forEach((item, index) => {
    if (!item.visible || item.kind !== "graphic" || item.assetId || !isTableStyle(item.style)) return;
    const geo = tableGeometry(item);
    const minRowHeight = Math.round(geo.bodyFontSize * 1.9);
    const minColWidth = Math.round(Math.min(...geo.colWidths));
    const currentRowHeight = Math.round(geo.bodyRows.length ? Math.min(...geo.bodyRows.map((r) => r.height)) : 0);
    const tightBox = currentRowHeight < minRowHeight || minColWidth < Math.max(48, geo.bodyFontSize * 3.2);

    const truncatedCells: NonNullable<TableTightWarning["truncatedCells"]> = [];
    if (measureText) {
      const checkRow = (rowIdx: number, cells: TableCellBox[], rowHeight: number, fontSize: number) => {
        const lineHeightPx = fontSize * 1.15;
        const padY = rowIdx === 0 ? 2 : tableBodyPadY(geo.verticalAlign, geo.bodyFontSize, rowHeight);
        const maxLines = Math.max(1, Math.floor((rowHeight - padY * 2) / lineHeightPx));
        cells.forEach((cell, colIdx) => {
          if (!cell.text.trim()) return;
          const badgeExtra = cell.badge ? Math.round(fontSize * 1.35) : 0;
          const availableWidth = Math.max(4, cell.width - geo.padX * 2 - badgeExtra);
          const hasExplicitBreak = /\r|\n|\u2028|\u2029/u.test(cell.text);
          // Cuando hay saltos explícitos mide cada renglón por separado para no inflar requiredWidth ni saltarse el chequeo vertical.
          const maxLineWidth = hasExplicitBreak
            ? Math.max(
              0,
              ...cell.text.split(/\r\n|[\r\n\u2028\u2029]/u).map((part) =>
                measureText({ text: part, font: cell.font, bold: cell.bold, fontSize }),
              ),
            )
            : measureText({ text: cell.text, font: cell.font, bold: cell.bold, fontSize });
          const requiredWidth = Math.ceil(maxLineWidth);
          if (!hasExplicitBreak && requiredWidth <= availableWidth + 0.5) return;
          const wrapped = estimateWrappedLines(cell.text, availableWidth, (segment) =>
            measureText({ text: segment, font: cell.font, bold: cell.bold, fontSize }),
          );
          if (wrapped.singleWordOverflow || wrapped.lines > maxLines) {
            truncatedCells.push({
              row: rowIdx,
              col: colIdx + 1,
              text: cell.text,
              requiredWidth: Math.round(requiredWidth + geo.padX * 2 + badgeExtra),
              availableWidth: Math.round(cell.width),
              ...(wrapped.lines > maxLines ? { lines: wrapped.lines, maxLines } : {}),
            });
          }
        });
      };

      checkRow(0, geo.headerRow.cells, geo.headerRow.height, geo.headerFontSize);
      geo.bodyRows.forEach((row, rowIdx) => checkRow(rowIdx + 1, row.cells, row.height, geo.bodyFontSize));
    }

    if (tightBox || truncatedCells.length > 0) {
      const hints: string[] = [];
      if (tightBox) {
        hints.push(`Sube la altura/ancho de la tabla o reduce design.chartFontSize (fila actual ${currentRowHeight} px; sugerida >= ${minRowHeight} px).`);
      }
      if (truncatedCells.length > 0) {
        const worst = truncatedCells[0];
        const where = worst.row === 0 ? `Encabezado col ${worst.col}` : `Fila ${worst.row} col ${worst.col}`;
        const label = worst.text.replace(/\r\n|[\r\n\u2028\u2029]/gu, " / ");
        if (worst.lines !== undefined && worst.maxLines !== undefined && worst.requiredWidth <= worst.availableWidth) {
          hints.push(`${where} ("${label}") necesita ${worst.lines} renglones y solo caben ${worst.maxLines} en esa altura; sube la altura de la tabla o reduce design.chartFontSize.`);
        } else {
          hints.push(`${where} ("${label}") queda justo o recortado (ancho col ${worst.availableWidth} px; sugerido >= ${worst.requiredWidth} px).`);
        }
      }
      warnings.push({
        code: "TABLE_TIGHT",
        severity: "info",
        layer: item.name,
        index,
        rowHeight: currentRowHeight,
        minColWidth,
        fontSize: geo.bodyFontSize,
        ...(truncatedCells.length ? { truncatedCells: truncatedCells.slice(0, 4) } : {}),
        hint: hints.join(" "),
      });
    }
  });
  return warnings;
}
