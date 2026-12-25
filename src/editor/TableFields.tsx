import { BrandColorChoices } from "./BrandColorChoices";
import { defaultChartLabelColor } from "./chartExtras";
import { cornerRadiusLimits } from "./cornerRadius";
import { DesignRange } from "./DesignFields";
import type { LayerData, PaletteAgreement } from "./model";
import {
  effectiveTableData,
  isTableStyle,
  tableColumnAlignLabels,
  tableColumnAligns,
  tableLimits,
  type TableColumnAlign,
  type TableData,
} from "./tableGeometry";

/**
 * Controles del inspector para la forma paramétrica `table`:
 * colores de encabezado/fondo/bordes/texto, radio fijo de esquina, filas zebra y
 * editor interactivo de columnas (2 a 8) y filas (1 a 12).
 */
export function TableFields({
  item,
  change,
  palette,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
}) {
  if (!isTableStyle(item.style)) return null;
  const design = item.design;
  const data = effectiveTableData(item);
  const bodyBg = design?.endColor ?? "#ffffff";
  const borderColor = design?.trackColor ?? "#cbd5e1";
  const textColor = design?.chartLabelColor ?? defaultChartLabelColor;
  const colCount = data.headers.length;

  /** Guarda una copia actualizada de `design.tableData`. */
  function commitData(next: TableData) {
    change({ design: { ...design, tableData: next } });
  }

  /** Cambia el texto de un encabezado concreto. */
  function updateHeader(colIdx: number, value: string) {
    const headers = data.headers.map((entry, idx) => (idx === colIdx ? value : entry));
    commitData({ ...data, headers });
  }

  /** Cambia el texto de una celda concreta en una fila de datos. */
  function updateCell(rowIdx: number, colIdx: number, value: string) {
    const rows = data.rows.map((row, r) =>
      r === rowIdx ? row.map((cell, c) => (c === colIdx ? value : cell)) : row,
    );
    commitData({ ...data, rows });
  }

  /** Actualiza la alineación horizontal de una columna. */
  function updateAlign(colIdx: number, align: TableColumnAlign) {
    const aligns = data.columnAligns && data.columnAligns.length === colCount
      ? [...data.columnAligns]
      : Array.from({ length: colCount }, () => "left" as TableColumnAlign);
    aligns[colIdx] = align;
    commitData({ ...data, columnAligns: aligns });
  }

  /** Actualiza el peso relativo de ancho de una columna para igualar el control con `columnWidths` de la receta. */
  function updateColumnWidth(colIdx: number, weight: number) {
    const widths = data.columnWidths && data.columnWidths.length === colCount
      ? [...data.columnWidths]
      : Array.from({ length: colCount }, () => 1);
    widths[colIdx] = Math.min(tableLimits.maxColWeight, Math.max(0.5, Math.round(weight * 2) / 2));
    commitData({ ...data, columnWidths: widths });
  }

  /** Agrega una columna nueva al final respetando el tope `tableLimits.maxCols`. */
  function addColumn() {
    if (colCount >= tableLimits.maxCols) return;
    commitData({
      ...data,
      headers: [...data.headers, `Col ${colCount + 1}`],
      rows: data.rows.map((row) => [...row, "—"]),
      ...(data.columnWidths && data.columnWidths.length === colCount ? { columnWidths: [...data.columnWidths, 1] } : {}),
      ...(data.columnAligns && data.columnAligns.length === colCount ? { columnAligns: [...data.columnAligns, "left"] } : {}),
    });
  }

  /** Elimina la última columna respetando el mínimo `tableLimits.minCols`. */
  function removeColumn() {
    if (colCount <= tableLimits.minCols) return;
    commitData({
      ...data,
      headers: data.headers.slice(0, -1),
      rows: data.rows.map((row) => row.slice(0, -1)),
      ...(data.columnWidths && data.columnWidths.length === colCount ? { columnWidths: data.columnWidths.slice(0, -1) } : {}),
      ...(data.columnAligns && data.columnAligns.length === colCount ? { columnAligns: data.columnAligns.slice(0, -1) } : {}),
    });
  }

  /** Agrega una fila vacía al final respetando el tope `tableLimits.maxRows`. */
  function addRow() {
    if (data.rows.length >= tableLimits.maxRows) return;
    commitData({ ...data, rows: [...data.rows, Array.from({ length: colCount }, () => "—")] });
  }

  /** Elimina la última fila respetando el mínimo `tableLimits.minRows`. */
  function removeRow() {
    if (data.rows.length <= tableLimits.minRows) return;
    commitData({ ...data, rows: data.rows.slice(0, -1) });
  }

  return (
    <>
      <label className="color-line">
        Fondo de filas
        <input
          type="color"
          aria-label="Fondo de filas"
          value={bodyBg}
          onChange={(event) => change({ design: { ...design, endColor: event.target.value } })}
        />
      </label>
      <BrandColorChoices value={bodyBg} palette={palette} onPick={(endColor) => change({ design: { ...design, endColor } })} />
      <label className="color-line">
        Bordes y líneas
        <input
          type="color"
          aria-label="Bordes y líneas"
          value={borderColor}
          onChange={(event) => change({ design: { ...design, trackColor: event.target.value } })}
        />
      </label>
      <BrandColorChoices value={borderColor} palette={palette} onPick={(trackColor) => change({ design: { ...design, trackColor } })} />
      <label className="color-line">
        Color de texto de tabla
        <input
          type="color"
          aria-label="Color de texto de tabla"
          value={textColor}
          onChange={(event) => change({ design: { ...design, chartLabelColor: event.target.value } })}
        />
      </label>
      <BrandColorChoices value={textColor} palette={palette} onPick={(chartLabelColor) => change({ design: { ...design, chartLabelColor } })} />
      <DesignRange
        label="Tamaño de texto de tabla"
        min={10}
        max={36}
        value={design?.chartFontSize ?? 16}
        unit=" px"
        onChange={(chartFontSize) => change({ design: { ...design, chartFontSize } })}
      />
      <DesignRange
        label="Radio de esquina de tabla"
        min={cornerRadiusLimits.min}
        max={Math.min(cornerRadiusLimits.max, Math.max(1, Math.round(Math.min(item.width, item.height) / 2)))}
        value={design?.cornerRadius ?? tableLimits.defaultRadius}
        unit=" px"
        onChange={(cornerRadius) => change({ design: { ...design, cornerRadius } })}
      />
      <label className="check">
        <input
          type="checkbox"
          checked={data.zebra !== false}
          onChange={(event) => commitData({ ...data, zebra: event.target.checked })}
        />
        Filas alternas (zebra)
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={Boolean(data.headerInk)}
          onChange={(event) => {
            const { headerInk: _drop, ...rest } = data;
            commitData(event.target.checked ? { ...rest, headerInk: "#ffffff" } : rest);
          }}
        />
        Color fijo en texto de encabezado
      </label>
      {data.headerInk && (
        <>
          <label className="color-line">
            Color texto de encabezado
            <input
              type="color"
              aria-label="Color texto de encabezado"
              value={data.headerInk}
              onChange={(event) => commitData({ ...data, headerInk: event.target.value })}
            />
          </label>
          <BrandColorChoices value={data.headerInk} palette={palette} onPick={(headerInk) => commitData({ ...data, headerInk })} />
        </>
      )}

      <div className="fields">
        <button type="button" disabled={colCount >= tableLimits.maxCols} onClick={addColumn}>Agregar columna</button>
        <button type="button" disabled={colCount <= tableLimits.minCols} onClick={removeColumn}>Quitar columna</button>
      </div>
      <div className="fields">
        <button type="button" disabled={data.rows.length >= tableLimits.maxRows} onClick={addRow}>Agregar fila</button>
        <button type="button" disabled={data.rows.length <= tableLimits.minRows} onClick={removeRow}>Quitar fila</button>
      </div>

      {data.headers.map((header, colIdx) => (
        <fieldset key={`col-${colIdx}`}>
          <legend>Columna {colIdx + 1}</legend>
          <label>
            Encabezado
            <input
              type="text"
              aria-label={`Encabezado columna ${colIdx + 1}`}
              maxLength={tableLimits.headerMaxLength}
              value={header}
              onChange={(event) => updateHeader(colIdx, event.target.value)}
            />
          </label>
          <label>
            Alineación
            <select
              aria-label={`Alineación columna ${colIdx + 1}`}
              value={data.columnAligns?.[colIdx] ?? "left"}
              onChange={(event) => updateAlign(colIdx, event.target.value as TableColumnAlign)}
            >
              {tableColumnAligns.map((opt) => (
                <option key={opt} value={opt}>{tableColumnAlignLabels[opt]}</option>
              ))}
            </select>
          </label>
          <DesignRange
            label={`Ancho relativo col. ${colIdx + 1}`}
            min={0.5}
            max={6}
            step={0.5}
            value={data.columnWidths?.[colIdx] ?? 1}
            unit="×"
            onChange={(weight) => updateColumnWidth(colIdx, weight)}
          />
        </fieldset>
      ))}

      {data.rows.map((row, rowIdx) => (
        <fieldset key={`row-${rowIdx}`}>
          <legend>Fila {rowIdx + 1}</legend>
          {row.map((cell, colIdx) => (
            <label key={`cell-${rowIdx}-${colIdx}`}>
              {data.headers[colIdx] || `Col ${colIdx + 1}`}
              <input
                type="text"
                aria-label={`Fila ${rowIdx + 1} columna ${colIdx + 1}`}
                maxLength={tableLimits.cellMaxLength}
                value={cell}
                onChange={(event) => updateCell(rowIdx, colIdx, event.target.value)}
              />
            </label>
          ))}
        </fieldset>
      ))}
    </>
  );
}
