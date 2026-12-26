import { z } from "zod";

/**
 * Esquema, parser y utilidades puras para el formato enriquecido por celda (`tableData.cellStyles`)
 * en la forma paramétrica `table`.
 *
 * Permite destacar una o varias celdas concretas con color de fondo, tinta y negrita propios sin
 * dividir la tabla ni apilar rectángulos encima. Se comparte entre `tableGeometry.ts`,
 * `TableArtwork.tsx`, `TableCellStylesFields.tsx`, `paletteAgreement.ts` y `documentSchema`.
 */

const hexPattern = /^#[0-9a-f]{6}$/i;
const hex = z.string().regex(hexPattern);

/** Límites compartidos para los estilos por celda en `tableData.cellStyles`. */
export const tableCellStyleLimits = {
  maxItems: 96,
  maxRowIndex: 11,
  maxColIndex: 7,
} as const;

/** Esquema estricto de cada entrada de estilo por celda dentro de `tableData.cellStyles`. */
export const tableCellStyleSchema = z.strictObject({
  row: z.number().int().min(0).max(tableCellStyleLimits.maxRowIndex),
  col: z.number().int().min(0).max(tableCellStyleLimits.maxColIndex),
  color: hex.optional(),
  ink: hex.optional(),
  bold: z.boolean().optional(),
});
export type TableCellStyle = z.infer<typeof tableCellStyleSchema>;

/** Esquema estricto del arreglo opcional `tableData.cellStyles`. */
export const tableCellStylesSchema = z.array(tableCellStyleSchema).max(tableCellStyleLimits.maxItems);

/** Busca el estilo explícito de la celda `(row, col)` (índices base 0 dentro de `tableData.rows`). */
export function resolveTableCellStyle(
  styles: readonly TableCellStyle[] | undefined,
  row: number,
  col: number,
): TableCellStyle | undefined {
  if (!styles?.length) return undefined;
  return styles.find((entry) => entry.row === row && entry.col === col);
}

/**
 * Valida que cada entrada de `cellStyles` apunte a una celda real dentro de `rowCount × colCount`.
 * Devuelve `{ index, field, message }` en español si encuentra un índice fuera de rango.
 */
export function findInvalidTableCellStyle(
  styles: readonly TableCellStyle[] | undefined,
  rowCount: number,
  colCount: number,
): { index: number; field: "row" | "col"; message: string } | null {
  if (!styles?.length) return null;
  for (let i = 0; i < styles.length; i += 1) {
    const entry = styles[i];
    if (entry.row >= rowCount) {
      return {
        index: i,
        field: "row",
        message: `cellStyles[${i}].row (${entry.row}) supera las ${rowCount} filas de la tabla.`,
      };
    }
    if (entry.col >= colCount) {
      return {
        index: i,
        field: "col",
        message: `cellStyles[${i}].col (${entry.col}) supera las ${colCount} columnas de la tabla.`,
      };
    }
  }
  return null;
}

/**
 * Convierte `tableData.cellStyles` en líneas editables para el inspector, por ejemplo:
 * `"0.1: #fef3c7 #92400e bold"`.
 */
export function formatTableCellStylesInput(styles: readonly TableCellStyle[] | undefined): string {
  if (!styles?.length) return "";
  return styles.map((entry) => {
    const tokens: string[] = [];
    if (entry.color) tokens.push(entry.color);
    if (entry.ink) tokens.push(entry.ink);
    if (entry.bold !== undefined) tokens.push(entry.bold ? "bold" : "normal");
    return `${entry.row}.${entry.col}: ${tokens.join(" ")}`.trim();
  }).join("\n");
}

/**
 * Parsea líneas `"fila.col: #fondo [#tinta] [bold|normal]"` (índices base 0) para el inspector.
 * Devuelve `{ cellStyles }` (`[]` si está vacío) o `{ error }` en español.
 */
export function parseTableCellStylesInput(
  raw: string,
  rowCount: number,
  colCount: number,
): { cellStyles: TableCellStyle[] } | { error: string } {
  const lines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return { cellStyles: [] };
  if (lines.length > tableCellStyleLimits.maxItems) {
    return { error: `Usa como máximo ${tableCellStyleLimits.maxItems} celdas estilizadas.` };
  }
  const cellStyles: TableCellStyle[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const colon = lines[i].indexOf(":");
    if (colon <= 0) {
      return { error: `Línea ${i + 1}: usa el formato «fila.col: #fondo [#tinta] [bold]».` };
    }
    const keyPart = lines[i].slice(0, colon).trim();
    const parts = keyPart.split(".");
    if (parts.length !== 2) {
      return { error: `Línea ${i + 1}: indica fila y columna separadas por punto (ej. 0.1).` };
    }
    const row = Number(parts[0]);
    const col = Number(parts[1]);
    if (!Number.isInteger(row) || row < 0 || row >= rowCount) {
      return { error: `Línea ${i + 1}: fila debe estar entre 0 y ${Math.max(0, rowCount - 1)}.` };
    }
    if (!Number.isInteger(col) || col < 0 || col >= colCount) {
      return { error: `Línea ${i + 1}: columna debe estar entre 0 y ${Math.max(0, colCount - 1)}.` };
    }
    const tokens = lines[i].slice(colon + 1).trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) {
      return { error: `Línea ${i + 1}: agrega al menos un color hex, bold o normal.` };
    }
    const entry: TableCellStyle = { row, col };
    let colorCount = 0;
    for (const token of tokens) {
      const lower = token.toLowerCase();
      if (lower === "bold" || lower === "negrita") {
        entry.bold = true;
      } else if (lower === "normal") {
        entry.bold = false;
      } else if (hexPattern.test(token)) {
        if (colorCount === 0) entry.color = token;
        else if (colorCount === 1) entry.ink = token;
        else return { error: `Línea ${i + 1}: usa máximo dos colores hex (fondo y tinta).` };
        colorCount += 1;
      } else {
        return { error: `Línea ${i + 1}: valor no reconocido «${token}». Usa #rrggbb, bold o normal.` };
      }
    }
    cellStyles.push(entry);
  }
  return { cellStyles };
}
