import { safeAreaForDocument, type SafeArea } from "./safeArea";

/**
 * Cálculo puro de rejilla editorial de 12 columnas (`layoutGrid`) dentro de la zona segura
 * (`safeAreaForDocument`) del anuncio o diapositiva.
 *
 * Lo comparten la guía visual superpuesta del lienzo (`CanvasGuides.tsx`), la barra de vista
 * (`EditorWorkspace.tsx`) y la medición de `qroma_medir` (`agentRender.ts`) para que personas,
 * recetas e IA alineen tarjetas, fotos y columnas con la misma geometría exacta en píxeles.
 */

/** Configuración estándar de la rejilla editorial. */
export const layoutGridDefaults = {
  columns: 12,
  gutter: 24,
} as const;

/** Caja horizontal individual (px) de una columna de la rejilla. */
export type LayoutGridColumn = {
  index: number;
  x: number;
  width: number;
  right: number;
};

/** Descripción completa de la rejilla calculada para un lienzo concreto. */
export type LayoutGrid = {
  columns: number;
  gutter: number;
  columnWidth: number;
  area: SafeArea;
  items: LayoutGridColumn[];
};

/** Resumen compacto para incluir en el informe JSON de `qroma_medir`. */
export type LayoutGridSummary = Omit<LayoutGrid, "items">;

/**
 * Calcula la rejilla editorial de `columns` columnas (por defecto 12) dentro de la zona segura.
 * En lienzos compactos sin `safeArea`, utiliza el lienzo completo con un medianil proporcional.
 */
export function layoutGridForDocument(
  doc: { width: number; height: number },
  options?: { columns?: number; gutter?: number },
): LayoutGrid {
  const columns = Math.max(1, Math.min(24, Math.round(options?.columns ?? layoutGridDefaults.columns)));
  const area = safeAreaForDocument(doc) ?? { x: 0, y: 0, width: Math.max(1, doc.width), height: Math.max(1, doc.height) };
  const autoGutter = doc.width < 640
    ? Math.max(4, Math.min(layoutGridDefaults.gutter, Math.round(area.width * 0.02)))
    : layoutGridDefaults.gutter;
  const maxGutter = columns > 1 ? Math.max(0, Math.floor((area.width - columns) / (columns - 1))) : 0;
  const gutter = Math.max(0, Math.min(maxGutter, Math.round(options?.gutter ?? autoGutter)));
  const totalGutters = gutter * Math.max(0, columns - 1);
  const columnWidth = Math.max(1, (area.width - totalGutters) / columns);

  const items: LayoutGridColumn[] = Array.from({ length: columns }, (_, i) => {
    const x = area.x + i * (columnWidth + gutter);
    return {
      index: i + 1,
      x: Number(x.toFixed(2)),
      width: Number(columnWidth.toFixed(2)),
      right: Number((x + columnWidth).toFixed(2)),
    };
  });

  return {
    columns,
    gutter,
    columnWidth: Number(columnWidth.toFixed(2)),
    area,
    items,
  };
}

/**
 * Devuelve la posición `x` y el ancho `width` (px) de un bloque que empieza en la columna `col`
 * (base 1) y abarca `span` columnas (incluidos los medianiles interiores entre ellas).
 */
export function gridSpanBox(
  doc: { width: number; height: number },
  col: number,
  span: number,
  options?: { columns?: number; gutter?: number },
): { x: number; width: number } {
  const grid = layoutGridForDocument(doc, options);
  const start = Math.round(col);
  const count = Math.round(span);
  if (start < 1 || start > grid.columns) {
    throw Error(`La columna inicial (${start}) debe estar entre 1 y ${grid.columns}.`);
  }
  if (count < 1 || start + count - 1 > grid.columns) {
    throw Error(`El ancho de ${count} columnas desde la columna ${start} supera el límite de ${grid.columns}.`);
  }
  const first = grid.items[start - 1];
  const last = grid.items[start + count - 2];
  return {
    x: first.x,
    width: Number((last.right - first.x).toFixed(2)),
  };
}

/** Devuelve una vista compacta de la rejilla (`columns`, `gutter`, `columnWidth`, `area`) para JSON. */
export function formatLayoutGridSummary(grid: LayoutGrid): LayoutGridSummary {
  return {
    columns: grid.columns,
    gutter: grid.gutter,
    columnWidth: grid.columnWidth,
    area: grid.area,
  };
}
