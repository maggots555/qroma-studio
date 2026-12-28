import { acceptsChartAxisTitles, chartAxisTitleMaxLength } from "./chartAxisTitles";
import { acceptsChartFootnote, chartFootnoteMaxLength } from "./chartFootnote";
import type { LayerData } from "./model";

/**
 * Controles del inspector para editar los títulos nativos de ejes (`design.chartXTitle`,
 * `design.chartYTitle`) y la nota al pie o fuente (`design.chartFootnote`) en gráficas de datos.
 */
export function ChartFootnoteField({
  item,
  change,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
}) {
  const showAxes = acceptsChartAxisTitles(item);
  const showFootnote = acceptsChartFootnote(item);
  if (!showAxes && !showFootnote) return null;
  const design = item.design;

  /** Actualiza o borra un campo de texto opcional dentro de `design`. */
  function setTextField(key: "chartXTitle" | "chartYTitle" | "chartFootnote", raw: string) {
    const rest = { ...(design ?? {}) };
    if (raw.trim()) rest[key] = raw;
    else delete rest[key];
    change({ design: Object.keys(rest).length ? rest : undefined });
  }

  return (
    <>
      {showAxes && (
        <>
          <label>
            Título eje X
            <input
              type="text"
              aria-label="Título del eje X"
              maxLength={chartAxisTitleMaxLength}
              placeholder="Ej. Tiempo →"
              value={design?.chartXTitle ?? ""}
              onChange={(event) => setTextField("chartXTitle", event.target.value)}
            />
          </label>
          <label>
            Título eje Y
            <input
              type="text"
              aria-label="Título del eje Y"
              maxLength={chartAxisTitleMaxLength}
              placeholder="Ej. Nivel (%)"
              value={design?.chartYTitle ?? ""}
              onChange={(event) => setTextField("chartYTitle", event.target.value)}
            />
          </label>
        </>
      )}
      {showFootnote && (
        <label>
          Nota al pie / fuente
          <input
            type="text"
            aria-label="Nota al pie de la gráfica"
            maxLength={chartFootnoteMaxLength}
            placeholder="Ej. Fuente: INEGI 2026 · Datos ilustrativos"
            value={design?.chartFootnote ?? ""}
            onChange={(event) => setTextField("chartFootnote", event.target.value)}
          />
        </label>
      )}
    </>
  );
}
