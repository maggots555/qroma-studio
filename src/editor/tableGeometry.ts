import { z } from "zod";
import { resolveHighlightIndex, resolveTableHighlightPalette, type TableHighlightPalette } from "./tableHighlight";
import { contrastRatio } from "./readability";
import type { LayerData, TemplateDocument } from "./model";

/**
 * Geometría, esquema y validación pura para la forma paramétrica `table` (tabla nativa editable
 * del grupo `Infografía`).
 *
 * Permite componer tablas limpias (encabezado, filas alternas zebra, bordes, alineación, ancho
 * relativo, negrita y fuente por columna, insignias de estado tipo pastilla, esquinas redondeadas
 * con `design.cornerRadius` y detección real de recorte en celdas) en una sola capa compartida
 * entre el lienzo Konva, el inspector, recetas JSON, `aiAgent.ts`, `qroma_medir`, CLI y MCP.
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
  maxBadges: 12,
  badgeMatchMaxLength: 40,
  defaultRadius: 12,
} as const;

/** Regla de insignia de estado tipo pastilla para celdas del cuerpo que coincidan con `match`. */
export const tableBadgeSchema = z.strictObject({
  match: z.string().trim().min(1).max(tableLimits.badgeMatchMaxLength),
  color: hex,
  ink: hex.optional(),
});
export type TableBadgeRule = z.infer<typeof tableBadgeSchema>;

/** Esquema estricto de los datos y estilo por columna de `design.tableData`. */
export const tableDataSchema = z.strictObject({
  headers: z.array(z.string().max(tableLimits.headerMaxLength)).min(tableLimits.minCols).max(tableLimits.maxCols),
  rows: z.array(
    z.array(z.string().max(tableLimits.cellMaxLength)).min(tableLimits.minCols).max(tableLimits.maxCols),
  ).min(tableLimits.minRows).max(tableLimits.maxRows),
  columnWidths: z.array(z.number().positive().max(tableLimits.maxColWeight)).min(tableLimits.minCols).max(tableLimits.maxCols).optional(),
  columnAligns: z.array(z.enum(tableColumnAligns)).min(tableLimits.minCols).max(tableLimits.maxCols).optional(),
  columnBold: z.array(z.boolean()).min(tableLimits.minCols).max(tableLimits.maxCols).optional(),
  columnFonts: z.array(z.string().min(1).max(64)).min(tableLimits.minCols).max(tableLimits.maxCols).optional(),
  badges: z.array(tableBadgeSchema).max(tableLimits.maxBadges).optional(),
  zebra: z.boolean().optional(),
  headerInk: hex.optional(),
  highlightColumn: z.number().int().min(0).max(tableLimits.maxCols - 1).optional(),
  highlightRow: z.number().int().min(0).max(tableLimits.maxRows - 1).optional(),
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

/**
 * Reúne las familias tipográficas únicas usadas por una capa `table` (la fuente base más las
 * definidas por columna en `tableData.columnFonts`), para cargarlas antes de dibujar o medir.
 */
export function tableFontNames(
  item: Pick<LayerData, "font" | "design">,
  allowedFonts?: readonly string[],
): LayerData["font"][] {
  const fonts = new Set<LayerData["font"]>([item.font]);
  const colFonts = item.design?.tableData?.columnFonts;
  if (colFonts) {
    for (const fontName of colFonts) {
      if (!allowedFonts || allowedFonts.includes(fontName)) {
        fonts.add(fontName as LayerData["font"]);
      }
    }
  }
  return [...fonts];
}

/** Convierte un color hexadecimal `#rrggbb` en canales RGB (0 a 255), o `null` si el formato no es válido. */
function parseHexRgb(value: string): { r: number; g: number; b: number } | null {
  if (!/^#[0-9a-f]{6}$/i.test(value)) return null;
  const n = Number.parseInt(value.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/**
 * Elige automáticamente tinta blanca u oscura para maximizar el contraste frente a un fondo sólido.
 * Se reutiliza tanto en el encabezado de la tabla como en las insignias de estado (`badges`).
 */
export function autoTableInk(backgroundHex: string): string {
  const bg = parseHexRgb(backgroundHex);
  if (!bg) return "#ffffff";
  const whiteRatio = contrastRatio({ r: 255, g: 255, b: 255 }, bg);
  const darkRatio = contrastRatio({ r: 15, g: 23, b: 42 }, bg);
  return whiteRatio >= darkRatio ? "#ffffff" : "#0f172a";
}

/** Busca si el texto de una celda coincide (sin distinguir mayúsculas ni bordes) con alguna insignia. */
export function matchTableBadge(
  text: string,
  badges: readonly TableBadgeRule[] | undefined,
): { color: string; ink: string } | undefined {
  if (!badges?.length) return undefined;
  const needle = text.trim().toLowerCase();
  if (!needle) return undefined;
  const rule = badges.find((entry) => entry.match.trim().toLowerCase() === needle);
  if (!rule) return undefined;
  return {
    color: rule.color,
    ink: rule.ink ?? autoTableInk(rule.color),
  };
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
  bold: boolean;
  font: LayerData["font"];
  badge?: { color: string; ink: string };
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
  hasExplicitBorder: boolean;
  highlightColumn: number | null;
  highlightRow: number | null;
  highlightPalette: TableHighlightPalette | null;
};

/**
 * Calcula las cajas exactas de columnas, encabezado y filas de datos para dibujar `table`
 * en Konva y evaluar su holgura y truncamiento en `qroma_medir`.
 */
export function tableGeometry(item: Pick<LayerData, "width" | "height" | "color" | "ink" | "font" | "design">): TableGeometry {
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
  const headerInk = data.headerInk ?? autoTableInk(headerFill);
  const bodyBg = item.design?.endColor ?? "#ffffff";
  const borderColor = item.design?.trackColor ?? "#cbd5e1";
  // Si no se fijó un color de texto explícito, elige tinta blanca u oscura según el fondo real del cuerpo.
  const textColor = item.design?.chartLabelColor ?? autoTableInk(bodyBg);
  const useZebra = data.zebra !== false;
  const zebraBg = zebraFillColor(bodyBg, borderColor);

  const rawRadius = item.design?.cornerRadius ?? tableLimits.defaultRadius;
  const radius = Math.min(Math.max(0, rawRadius), Math.min(width, height) / 2);

  const hasExplicitBorder = item.design?.badgeBorderWidth !== undefined;
  const borderWidth = Math.max(0, item.design?.badgeBorderWidth ?? 1);
  const borderColorOuter = item.design?.badgeBorderColor ?? borderColor;

  const colAlignAt = (idx: number): TableColumnAlign =>
    data.columnAligns && data.columnAligns.length === colCount ? data.columnAligns[idx] : "left";
  const colBoldAt = (idx: number): boolean =>
    Boolean(data.columnBold && data.columnBold.length === colCount && data.columnBold[idx]);
  const colFontAt = (idx: number): LayerData["font"] =>
    data.columnFonts && data.columnFonts.length === colCount
      ? (data.columnFonts[idx] as LayerData["font"])
      : item.font;

  const headerRow: TableRowBox = {
    y: 0,
    height: headerHeight,
    fill: headerFill,
    cells: data.headers.map((text, idx) => ({
      x: colX[idx],
      width: colWidths[idx],
      text,
      align: colAlignAt(idx),
      bold: true,
      font: colFontAt(idx),
    })),
  };

  const bodyRows: TableRowBox[] = data.rows.map((row, rowIdx) => ({
    y: headerHeight + rowIdx * rowHeight,
    height: rowHeight,
    fill: useZebra && rowIdx % 2 === 1 ? zebraBg : bodyBg,
    cells: Array.from({ length: colCount }, (_, colIdx) => {
      const text = row[colIdx] ?? "";
      const badge = matchTableBadge(text, data.badges);
      return {
        x: colX[colIdx],
        width: colWidths[colIdx],
        text,
        align: colAlignAt(colIdx),
        bold: colBoldAt(colIdx) || Boolean(badge),
        font: colFontAt(colIdx),
        ...(badge ? { badge } : {}),
      };
    }),
  }));

  const highlightColumn = resolveHighlightIndex(data.highlightColumn, colCount);
  const highlightRow = resolveHighlightIndex(data.highlightRow, rowCount);
  const highlightPalette = highlightColumn !== null || highlightRow !== null
    ? resolveTableHighlightPalette(headerFill, bodyBg, borderColor)
    : null;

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
    hasExplicitBorder,
    highlightColumn,
    highlightRow,
    highlightPalette,
  };
}

/**
 * Valida dentro de `documentSchema` que `design.tableData` solo se guarde en gráficos `table`
 * sin imagen y que filas, pesos, alineaciones, negrita y fuentes coincidan con `headers.length`.
 */
export function validateTableDesign(
  item: LayerData,
  index: number,
  ctx: z.RefinementCtx,
  allowedFonts?: readonly string[],
): void {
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
  if (data.columnBold && data.columnBold.length !== cols) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "tableData", "columnBold"],
      message: `columnBold debe tener exactamente ${cols} elementos (igual que headers).`,
    });
  }
  if (data.columnFonts) {
    if (data.columnFonts.length !== cols) {
      ctx.addIssue({
        code: "custom",
        path: ["layers", index, "design", "tableData", "columnFonts"],
        message: `columnFonts debe tener exactamente ${cols} elementos (igual que headers).`,
      });
    } else if (allowedFonts) {
      for (let colIdx = 0; colIdx < data.columnFonts.length; colIdx += 1) {
        if (!allowedFonts.includes(data.columnFonts[colIdx])) {
          ctx.addIssue({
            code: "custom",
            path: ["layers", index, "design", "tableData", "columnFonts", colIdx],
            message: `Fuente desconocida en columnFonts[${colIdx}]: "${data.columnFonts[colIdx]}". Usa una fuente del catálogo.`,
          });
        }
      }
    }
  }
}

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
  truncatedCells?: Array<{ row: number; col: number; text: string; requiredWidth: number; availableWidth: number }>;
  hint: string;
};

/**
 * Calcula cuántos renglones ocuparía un texto envuelto por palabras dentro de `maxWidth`
 * usando la función de medición real del lienzo. También detecta palabras más anchas que la caja.
 */
function estimateWrappedLines(
  text: string,
  maxWidth: number,
  measure: (segment: string) => number,
): { lines: number; singleWordOverflow: boolean } {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { lines: 1, singleWordOverflow: false };
  let lines = 1;
  let currentLine = "";
  let singleWordOverflow = false;
  for (const word of words) {
    if (measure(word) > maxWidth + 0.5) singleWordOverflow = true;
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (currentLine && measure(candidate) > maxWidth + 0.5) {
      lines += 1;
      currentLine = word;
    } else {
      currentLine = candidate;
    }
  }
  return { lines, singleWordOverflow };
}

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
    const currentRowHeight = Math.round(geo.bodyRows[0]?.height ?? 0);
    const tightBox = currentRowHeight < minRowHeight || minColWidth < Math.max(48, geo.bodyFontSize * 3.2);

    const truncatedCells: NonNullable<TableTightWarning["truncatedCells"]> = [];
    if (measureText) {
      const checkRow = (rowIdx: number, cells: TableCellBox[], rowHeight: number, fontSize: number) => {
        const lineHeightPx = fontSize * 1.15;
        const maxLines = Math.max(1, Math.floor((rowHeight - 4) / lineHeightPx));
        cells.forEach((cell, colIdx) => {
          if (!cell.text.trim()) return;
          const badgeExtra = cell.badge ? Math.round(fontSize * 1.35) : 0;
          const availableWidth = Math.max(4, cell.width - geo.padX * 2 - badgeExtra);
          const requiredWidth = Math.ceil(measureText({ text: cell.text, font: cell.font, bold: cell.bold, fontSize }));
          if (requiredWidth <= availableWidth + 0.5) return;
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
        hints.push(`${where} ("${worst.text}") queda justo o recortado (ancho col ${worst.availableWidth} px; sugerido >= ${worst.requiredWidth} px).`);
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
