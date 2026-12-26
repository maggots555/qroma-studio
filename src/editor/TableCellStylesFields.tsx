import { useEffect, useState } from "react";
import {
  formatTableCellStylesInput,
  parseTableCellStylesInput,
  type TableCellStyle,
} from "./tableCellStyles";

/**
 * Control compacto del inspector para estilizar celdas individuales (`tableData.cellStyles`)
 * usando el formato multilínea `"fila.col: #fondo [#tinta] [bold|normal]"` (índices base 0).
 */
export function TableCellStylesFields({
  itemId,
  cellStyles,
  rowCount,
  colCount,
  onChange,
}: {
  itemId: string;
  cellStyles: readonly TableCellStyle[] | undefined;
  rowCount: number;
  colCount: number;
  onChange: (next: TableCellStyle[] | undefined) => void;
}) {
  const formatted = formatTableCellStylesInput(cellStyles);
  const [draft, setDraft] = useState(formatted);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(formatted);
    setError(null);
  }, [itemId, formatted]);

  return (
    <fieldset>
      <legend>Celdas destacadas</legend>
      <label>
        Estilos por celda (fila.col base 0)
        <textarea
          rows={2}
          aria-label="Estilos por celda de tabla"
          value={draft}
          placeholder={"0.1: #fef3c7 #92400e bold\n2.0: #fee2e2"}
          onChange={(event) => {
            const next = event.target.value;
            setDraft(next);
            const parsed = parseTableCellStylesInput(next, rowCount, colCount);
            if ("error" in parsed) {
              setError(parsed.error);
              return;
            }
            setError(null);
            onChange(parsed.cellStyles.length ? parsed.cellStyles : undefined);
          }}
        />
      </label>
      {error && <small role="alert">{error}</small>}
    </fieldset>
  );
}
