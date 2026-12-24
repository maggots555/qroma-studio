/**
 * Cálculo puro de distribución en filas para leyendas horizontales bajo gráficas paramétricas
 * (`donutChart`, `stackedBar`, `pictogramChart`).
 *
 * Elige automáticamente 1, 2, 3 o más filas según el ancho real estimado de las etiquetas para
 * evitar truncados agresivos en cajas estrechas (por ejemplo, una `stackedBar` vertical de 220 px).
 */

export type ChartLegendLayout = {
  fontSize: number;
  swatchSize: number;
  rows: number;
  perRow: number;
  rowHeight: number;
  bandHeight: number;
};

/** Calcula el número de filas, ancho de celda y altura total reservada para una leyenda horizontal. */
export function chartLegendLayout(
  labels: readonly string[],
  containerWidth: number,
  fontSize: number,
  extraBottomPad = 12,
): ChartLegendLayout {
  const count = labels.length;
  if (!count || fontSize <= 0) {
    return { fontSize: 0, swatchSize: 0, rows: 0, perRow: 1, rowHeight: 0, bandHeight: 0 };
  }
  const swatchSize = Math.max(8, Math.round(fontSize * 0.72));
  const estMaxItemW = Math.max(
    ...labels.map((txt) => txt.length * fontSize * 0.56 + swatchSize + 20),
  );
  // Estima cuántas columnas caben realmente lado a lado sin recortar las etiquetas más largas.
  const maxColsInOneRow = Math.max(1, Math.floor(Math.max(1, containerWidth) / Math.max(1, estMaxItemW)));
  const rows = Math.min(count, Math.max(1, Math.ceil(count / maxColsInOneRow)));
  const perRow = Math.max(1, Math.ceil(count / rows));
  const rowHeight = Math.round(fontSize * 1.6);
  const bandHeight = rows * rowHeight + extraBottomPad;
  return { fontSize, swatchSize, rows, perRow, rowHeight, bandHeight };
}
