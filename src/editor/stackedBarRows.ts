import { z } from "zod";
import { chartLimits } from "./chartLimits";

/**
 * Esquema, límites y parser puro para el modo multi-fila de `stackedBar` (`design.stackedRows`).
 *
 * Permite dibujar varias comparativas 100 % apiladas (por ejemplo `1800`, `1900` y `2020`) dentro
 * de una sola capa editable, compartiendo `chartColors`, una sola leyenda (`chartLabels`) y el
 * control `chartShowLegend`, en lugar de apilar múltiples capas y leyendas manuales.
 */

/** Límites del documento v1 para las filas comparativas de `stackedBar`. */
export const stackedRowLimits = {
  minRows: 2,
  maxRows: 8,
  labelMaxLength: 24,
} as const;

/** Esquema estricto de cada fila en `design.stackedRows`. */
export const stackedRowSchema = z.strictObject({
  label: z.string().trim().min(1, "Cada fila requiere una etiqueta.").max(stackedRowLimits.labelMaxLength),
  values: z.array(z.number().finite().min(chartLimits.minValue).max(chartLimits.maxValue))
    .min(chartLimits.minItems)
    .max(chartLimits.maxItems),
});

export type StackedRowItem = z.infer<typeof stackedRowSchema>;

/** Esquema estricto de `design.stackedRows`. */
export const stackedRowsSchema = z.array(stackedRowSchema)
  .min(stackedRowLimits.minRows, `Incluye al menos ${stackedRowLimits.minRows} filas en stackedRows.`)
  .max(stackedRowLimits.maxRows, `Usa como máximo ${stackedRowLimits.maxRows} filas en stackedRows.`);

/**
 * Convierte `design.stackedRows` en líneas editables `"1800: 74, 10, 16"` para el inspector.
 */
export function formatStackedRowsInput(rows: readonly StackedRowItem[] | undefined): string {
  if (!rows?.length) return "";
  return rows.map((row) => `${row.label}: ${row.values.join(", ")}`).join("\n");
}

/**
 * Parsea texto multilínea con formato `"Etiqueta: v1, v2, v3"` en un arreglo válido de `StackedRowItem`.
 * Devuelve `{ rows }` (`[]` si se dejó vacío para volver a barra única) o `{ error }` claro en español.
 */
export function parseStackedRowsInput(raw: string): { rows: StackedRowItem[] } | { error: string } {
  const lines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return { rows: [] };
  if (lines.length < stackedRowLimits.minRows) {
    return { error: `Escribe al menos ${stackedRowLimits.minRows} filas (formato: «1800: 74, 10, 16»).` };
  }
  if (lines.length > stackedRowLimits.maxRows) {
    return { error: `Usa como máximo ${stackedRowLimits.maxRows} filas.` };
  }
  const rows: StackedRowItem[] = [];
  let expectedCount: number | null = null;
  for (let i = 0; i < lines.length; i += 1) {
    const colon = lines[i].indexOf(":");
    if (colon <= 0) {
      return { error: `Fila ${i + 1}: usa el formato «Etiqueta: v1, v2, v3».` };
    }
    const label = lines[i].slice(0, colon).trim();
    if (!label || label.length > stackedRowLimits.labelMaxLength) {
      return { error: `Fila ${i + 1}: la etiqueta debe medir de 1 a ${stackedRowLimits.labelMaxLength} caracteres.` };
    }
    const tokens = lines[i].slice(colon + 1).split(/[\s,;]+/).filter(Boolean);
    if (tokens.length < chartLimits.minItems || tokens.length > chartLimits.maxItems) {
      return { error: `Fila ${i + 1}: indica entre ${chartLimits.minItems} y ${chartLimits.maxItems} números.` };
    }
    const values: number[] = [];
    for (const token of tokens) {
      const n = Number(token);
      if (!Number.isFinite(n) || n < chartLimits.minValue || n > chartLimits.maxValue) {
        return { error: `Fila ${i + 1}: «${token}» debe ser un número entre 0 y ${chartLimits.maxValue.toLocaleString("es-MX")}.` };
      }
      values.push(n);
    }
    if (expectedCount === null) expectedCount = values.length;
    else if (values.length !== expectedCount) {
      return { error: `Fila ${i + 1}: todas las filas deben tener la misma cantidad de valores (${expectedCount}).` };
    }
    rows.push({ label, values });
  }
  return { rows };
}

/**
 * Valida coherencia interna de `stackedRows` (solo en `stackedBar` y mismo número de segmentos por fila).
 */
export function stackedRowsValidationError(
  style: string,
  stackedRows: readonly StackedRowItem[] | undefined,
): string | null {
  if (!stackedRows) return null;
  if (style !== "stackedBar") {
    return "stackedRows solo se admite en barras apiladas (stackedBar)";
  }
  const expected = stackedRows[0]?.values.length ?? 0;
  for (let i = 1; i < stackedRows.length; i += 1) {
    if (stackedRows[i].values.length !== expected) {
      return `La fila ${i + 1} de stackedRows tiene ${stackedRows[i].values.length} valores y la primera define ${expected}.`;
    }
  }
  return null;
}
