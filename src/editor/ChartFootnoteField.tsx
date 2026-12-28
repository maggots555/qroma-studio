import { acceptsChartFootnote, chartFootnoteMaxLength } from "./chartFootnote";
import type { LayerData } from "./model";

/**
 * Control del inspector para editar la nota al pie o fuente de datos (`design.chartFootnote`)
 * en cualquiera de las 11 gráficas paramétricas de Qroma.
 */
export function ChartFootnoteField({
  item,
  change,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
}) {
  if (!acceptsChartFootnote(item)) return null;
  const design = item.design;
  const value = design?.chartFootnote ?? "";

  return (
    <label>
      Nota al pie / fuente
      <input
        type="text"
        aria-label="Nota al pie de la gráfica"
        maxLength={chartFootnoteMaxLength}
        placeholder="Ej. Fuente: INEGI 2026 · Datos ilustrativos"
        value={value}
        onChange={(event) => {
          const next = event.target.value;
          const { chartFootnote: _drop, ...rest } = design ?? {};
          change({
            design: next.trim()
              ? { ...rest, chartFootnote: next }
              : (Object.keys(rest).length ? rest : undefined),
          });
        }}
      />
    </label>
  );
}
