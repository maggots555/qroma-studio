import { z } from "zod";
import { chartAxisTextColor } from "./chartExtras";
import { contrastRatio } from "./readability";
import type { LayerData, TemplateDocument } from "./model";

/**
 * Geometría, esquema y validación pura para la forma paramétrica `table` (tabla nativa editable
 * del grupo `Infografía`).
 *
 * Permite componer tablas limpias (encabezado, filas alternas zebra, bordes, alineación y proporciones
 * por columna, y esquinas redondeadas con `design.cornerRadius`) en una sola capa compartida entre
 * el lienzo Konva, el inspector, recetas JSON, `aiAgent.ts`, `qroma_medir`, CLI y MCP.
 */

const hex = z.string().regex(/^#[0-9a-f]{6}$/i);

export const tableColumnAligns = ["left", "center", "right"] as const;
export type TableColumnAlign = (typeof tableColumnAligns)[number];

export const tableColumnAlignLabels: Record<TableColumnAlign, string> = {
  left: "Izquierda",
  center: "Centro",
  right: "Derecha",
};

export const tableLimits = {
  minCols: 2,
  maxCols: 8,
  minRows: 1,
  maxRows: 12,
  headerMaxLength: 48,
  cellMaxLength: 80,
  maxColWeight: 20,
  defaultRadius: 12,
} as const;

/** Esquema estricto de los datos y estilo por columna de `design.tableData`. */
export const tableDataSchema = z.strictObject({
  headers: z.array(z.string().max(tableLimits.headerMaxLength)).min(tableLimits.minCols).max(tableLimits.maxCols),
  rows: z.array(
    z.array(z.string().max(tableLimits.cellMaxLength)).min(tableLimits.minCols).max(tableLimits.maxCols),
  ).min(tableLimits.minRows).max(tableLimits.maxRows),
  columnWidths: z.array(z.number().positive().max(tableLimits.maxColWeight)).min(tableLimits.minCols).max(tableLimits.maxCols).optional(),
  columnAligns: z.array(z.enum(tableColumnAligns)).min(tableLimits.minCols).max(tableLimits.maxCols).optional(),
  zebra: z.boolean().optional(),
  headerInk: hex.optional(),
});
export type TableData = z.infer<typeof tableDataSchema>;

/** Tabla de muestra usada al insertar una nueva tabla desde la galería de formas. */
export const defaultTableData: TableData = {
  headers: ["Módulo", "Modelos", "Estado"],
  rows: [
    ["Taller", "33", "Activo"],
    ["Almacén", "21", "Activo"],
    ["Calidad", "6", "Activo"],
  ],
  columnWidths: [2, 1, 1],
  columnAligns: ["left", "center", "center"],
  zebra: true,
};

/** Comprueba si el estilo de la capa corresponde a la tabla paramétrica nativa. */
export function isTableStyle(style: string): style is "table" {
  return style === "table";
}

/** Devuelve los datos efectivos de tabla o la muestra inicial si todavía no se editaron. */
export function effectiveTableData(item: Pick<LayerData, "design">): TableData {
  const raw = item.design?.tableData;
  if (raw && raw.headers.length >= tableLimits.minCols && raw.rows.length >= tableLimits.minRows) {
    return raw;
  }
  return defaultTableData;
}

/** Convierte un color hexadecimal `#rrggbb` en canales RGB (0 a 255), o `null` si el formato no es válido. */
function parseHexRgb(value: string): { r: number; g: number; b: number } | null {
  if (!/^#[0-9a-f]{6}$/i.test(value)) return null;
  const n = Number.parseInt(value.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/**
 * Elige automáticamente tinta blanca u oscura para el texto del encabezado cuando el usuario no
 * fijó `tableData.headerInk`, maximizando la legibilidad frente al color de fondo `headerFill`.
 */
function autoHeaderInk(headerFill: string): string {
  const bg = parseHexRgb(headerFill);
  if (!bg) return "#ffffff";
  const whiteRatio = contrastRatio({ r: 255, g: 255, b: 255 }, bg);
  const darkRatio = contrastRatio({ r: 15, g: 23, b: 42 }, bg);
  return whiteRatio >= darkRatio ? "#ffffff" : "#0f172a";
}

/** Mezcla ligeramente el color de borde/acento sobre el fondo del cuerpo para crear un tinte zebra sutil. */
function zebraFillColor(bodyBg: string, borderColor: string): string {
  const base = parseHexRgb(bodyBg);
  const line = parseHexRgb(borderColor);
  if (!base || !line) return "#f1f5f9";
  const mix = (a: number, b: number) => Math.round(a * 0.72 + b * 0.28).toString(16).padStart(2, "0");
  return `#${mix(base.r, line.r)}${mix(base.g, line.g)}${mix(base.b, line.b)}`;
}

export type TableCellBox = {
  x: number;
  width: number;
  text: string;
  align: TableColumnAlign;
};

export type TableRowBox = {
  y: number;
  height: number;
  fill: string;
  cells: TableCellBox[];
};

export type TableGeometry = {
  width: number;
  height: number;
  radius: number;
  headerFill: string;
  headerInk: string;
  bodyBg: string;
  borderColor: string;
  textColor: string;
  headerFontSize: number;
  bodyFontSize: number;
  padX: number;
  colX: number[];
  colWidths: number[];
  headerRow: TableRowBox;
  bodyRows: TableRowBox[];
  borderWidth: number;
  borderColorOuter: string;
};

/**
 * Calcula las cajas exactas de columnas, encabezado y filas de datos para dibujar `table`
 * en Konva y evaluar su holgura en `qroma_medir`.
 */
export function tableGeometry(item: Pick<LayerData, "width" | "height" | "color" | "ink" | "design">): TableGeometry {
  const width = Math.max(80, item.width);
  const height = Math.max(48, item.height);
  const data = effectiveTableData(item);
  const colCount = data.headers.length;
  const rowCount = data.rows.length;

  // Normaliza pesos relativos de columna si existen; de lo contrario reparte el ancho por igual.
  const rawWeights = data.columnWidths && data.columnWidths.length === colCount
    ? data.columnWidths
    : Array.from({ length: colCount }, () => 1);
  const totalWeight = rawWeights.reduce((acc, value) => acc + value, 0) || colCount;
  const colWidths = rawWeights.map((weight) => (weight / totalWeight) * width);
  const colX: number[] = [];
  let cursorX = 0;
  for (const colWidth of colWidths) {
    colX.push(cursorX);
    cursorX += colWidth;
  }

  // Reserva un encabezado ligeramente más alto que las filas de datos para dar jerarquía clara.
  const unitHeight = height / (rowCount + 1.15);
  const headerHeight = unitHeight * 1.15;
  const rowHeight = unitHeight;

  const autoBodySize = Math.max(10, Math.min(26, Math.round(rowHeight * 0.36)));
  const bodyFontSize = item.design?.chartFontSize ?? autoBodySize;
  const headerFontSize = Math.max(11, Math.min(30, Math.round(bodyFontSize * 1.04)));
  const padX = Math.max(8, Math.min(24, Math.round(Math.min(...colWidths) * 0.08)));

  const headerFill = item.color;
  const headerInk = data.headerInk ?? autoHeaderInk(headerFill);
  const bodyBg = item.design?.endColor ?? "#ffffff";
  const borderColor = item.design?.trackColor ?? "#cbd5e1";
  const textColor = chartAxisTextColor(item);
  const useZebra = data.zebra !== false;
  const zebraBg = zebraFillColor(bodyBg, borderColor);

  const rawRadius = item.design?.cornerRadius ?? tableLimits.defaultRadius;
  const radius = Math.min(Math.max(0, rawRadius), Math.min(width, height) / 2);

  const borderWidth = Math.max(0, item.design?.badgeBorderWidth ?? 1);
  const borderColorOuter = item.design?.badgeBorderColor ?? borderColor;

  const colAlignAt = (idx: number): TableColumnAlign =>
    data.columnAligns && data.columnAligns.length === colCount ? data.columnAligns[idx] : "left";

  const headerRow: TableRowBox = {
    y: 0,
    height: headerHeight,
    fill: headerFill,
    cells: data.headers.map((text, idx) => ({
      x: colX[idx],
      width: colWidths[idx],
      text,
      align: colAlignAt(idx),
    })),
  };

  const bodyRows: TableRowBox[] = data.rows.map((row, rowIdx) => ({
    y: headerHeight + rowIdx * rowHeight,
    height: rowHeight,
    fill: useZebra && rowIdx % 2 === 1 ? zebraBg : bodyBg,
    cells: Array.from({ length: colCount }, (_, colIdx) => ({
      x: colX[colIdx],
      width: colWidths[colIdx],
      text: row[colIdx] ?? "",
      align: colAlignAt(colIdx),
    })),
  }));

  return {
    width,
    height,
    radius,
    headerFill,
    headerInk,
    bodyBg,
    borderColor,
    textColor,
    headerFontSize,
    bodyFontSize,
    padX,
    colX,
    colWidths,
    headerRow,
    bodyRows,
    borderWidth,
    borderColorOuter,
  };
}

/**
 * Valida dentro de `documentSchema` que `design.tableData` solo se guarde en gráficos `table`
 * sin imagen y que todas las filas y metadatos de columna coincidan con `headers.length`.
 */
export function validateTableDesign(item: LayerData, index: number, ctx: z.RefinementCtx): void {
  const data = item.design?.tableData;
  if (!data) return;
  if (item.kind !== "graphic" || Boolean(item.assetId) || !isTableStyle(item.style)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "tableData"],
      message: "Usa tableData solo en un gráfico con style \"table\" sin imagen",
    });
    return;
  }
  const cols = data.headers.length;
  for (let rowIdx = 0; rowIdx < data.rows.length; rowIdx += 1) {
    if (data.rows[rowIdx].length !== cols) {
      ctx.addIssue({
        code: "custom",
        path: ["layers", index, "design", "tableData", "rows", rowIdx],
        message: `La fila ${rowIdx + 1} tiene ${data.rows[rowIdx].length} celdas y headers define ${cols} columnas.`,
      });
    }
  }
  if (data.columnWidths && data.columnWidths.length !== cols) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "tableData", "columnWidths"],
      message: `columnWidths debe tener exactamente ${cols} elementos (igual que headers).`,
    });
  }
  if (data.columnAligns && data.columnAligns.length !== cols) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "tableData", "columnAligns"],
      message: `columnAligns debe tener exactamente ${cols} elementos (igual que headers).`,
    });
  }
}

/** Aviso informativo cuando las filas o columnas de una tabla quedan apretadas para su fuente. */
export type TableTightWarning = {
  code: "TABLE_TIGHT";
  severity: "info";
  layer: string;
  index: number;
  rowHeight: number;
  minColWidth: number;
  fontSize: number;
  hint: string;
};

/**
 * Revisa cada capa `table` visible del documento y emite `TABLE_TIGHT` si el alto de fila o
 * el ancho de la columna más estrecha no dan aire suficiente para leer el texto cómodamente.
 */
export function tableWarnings(doc: TemplateDocument): TableTightWarning[] {
  const warnings: TableTightWarning[] = [];
  doc.layers.forEach((item, index) => {
    if (!item.visible || item.kind !== "graphic" || item.assetId || !isTableStyle(item.style)) return;
    const geo = tableGeometry(item);
    const minRowHeight = Math.round(geo.bodyFontSize * 1.9);
    const minColWidth = Math.round(Math.min(...geo.colWidths));
    const currentRowHeight = Math.round(geo.bodyRows[0]?.height ?? 0);
    if (currentRowHeight < minRowHeight || minColWidth < Math.max(48, geo.bodyFontSize * 3.2)) {
      warnings.push({
        code: "TABLE_TIGHT",
        severity: "info",
        layer: item.name,
        index,
        rowHeight: currentRowHeight,
        minColWidth,
        fontSize: geo.bodyFontSize,
        hint: `Sube la altura/ancho de la tabla o reduce design.chartFontSize (fila actual ${currentRowHeight} px; sugerida >= ${minRowHeight} px).`,
      });
    }
  });
  return warnings;
}
