import { useEffect, useState } from "react";
import { chartValueModeLabels, chartValueModes, type ChartValueMode } from "./chartExtras";
import { DesignRange } from "./DesignFields";
import { designLimits } from "./designs";
import { chartOrientationLabels, chartOrientations, type ChartOrientation } from "./horizontalBarChart";
import type { LayerData } from "./model";
import { defaultStackedBarCut } from "./stackedBarGeometry";
import { formatStackedRowsInput, parseStackedRowsInput } from "./stackedBarRows";

/**
 * Controles del inspector exclusivos para `stackedBar`: modo comparativo multi-fila
 * (`design.stackedRows`), orientación (cuando es barra única), visibilidad de la leyenda inferior
 * (`design.chartShowLegend`) y redondeo de esquinas.
 */
export function StackedBarFields({
  item,
  change,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
}) {
  const design = item.design;
  const formattedRows = formatStackedRowsInput(design?.stackedRows);
  const [rowsDraft, setRowsDraft] = useState(formattedRows);
  const [rowsError, setRowsError] = useState<string | null>(null);

  useEffect(() => {
    setRowsDraft(formattedRows);
    setRowsError(null);
  }, [item.id, formattedRows]);

  return (
    <>
      <label>
        Filas comparativas (opcional)
        <textarea
          rows={3}
          aria-label="Filas comparativas de la barra apilada"
          value={rowsDraft}
          placeholder={"1800: 74, 10, 16\n1900: 39, 28, 33\n2020: 2, 12, 86"}
          onChange={(event) => {
            const next = event.target.value;
            setRowsDraft(next);
            const parsed = parseStackedRowsInput(next);
            if ("error" in parsed) {
              setRowsError(parsed.error);
              return;
            }
            setRowsError(null);
            const { stackedRows: _drop, ...rest } = design ?? {};
            change({
              design: parsed.rows.length
                ? { ...rest, stackedRows: parsed.rows }
                : (Object.keys(rest).length ? rest : undefined),
            });
          }}
        />
      </label>
      {rowsError && <small role="alert">{rowsError}</small>}
      {design?.stackedRows?.length ? (
        <small>Modo multi-fila: siempre horizontal y con leyenda compartida.</small>
      ) : (
        <label>
          Orientación
          <select
            aria-label="Orientación de la barra apilada"
            value={design?.chartOrientation ?? "horizontal"}
            onChange={(event) => {
              const next = event.target.value as ChartOrientation;
              const { chartOrientation: _drop, ...rest } = design ?? {};
              change({
                design: next === "horizontal"
                  ? (Object.keys(rest).length ? rest : undefined)
                  : { ...rest, chartOrientation: next },
              });
            }}
          >
            {chartOrientations.map((opt) => (
              <option key={opt} value={opt}>{chartOrientationLabels[opt]}</option>
            ))}
          </select>
        </label>
      )}
      <label className="check">
        <input
          type="checkbox"
          checked={design?.chartShowLegend !== false}
          onChange={(event) => {
            const { chartShowLegend: _drop, ...rest } = design ?? {};
            change({
              design: event.target.checked
                ? (Object.keys(rest).length ? rest : undefined)
                : { ...rest, chartShowLegend: false },
            });
          }}
        />
        Mostrar leyenda
      </label>
      <label>
        Etiqueta en segmentos
        <select
          aria-label="Etiqueta en segmentos de la barra apilada"
          value={design?.chartValueMode ?? "percent"}
          onChange={(event) => {
            const next = event.target.value as ChartValueMode;
            const { chartValueMode: _drop, ...rest } = design ?? {};
            change({
              design: next === "percent"
                ? (Object.keys(rest).length ? rest : undefined)
                : { ...rest, chartValueMode: next },
            });
          }}
        >
          {chartValueModes.map((mode) => (
            <option key={mode} value={mode}>{chartValueModeLabels[mode]}</option>
          ))}
        </select>
      </label>
      <DesignRange
        label="Esquinas redondeadas"
        min={0}
        max={designLimits.frameCut.max}
        value={design?.frameCut ?? defaultStackedBarCut}
        unit=" %"
        onChange={(frameCut) => change({ design: { ...design, frameCut } })}
      />
    </>
  );
}
