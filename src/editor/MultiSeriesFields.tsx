import { useEffect, useState } from "react";
import { BrandColorChoices } from "./BrandColorChoices";
import { ChartCalloutsFields } from "./ChartCalloutsFields";
import { ChartMinField } from "./ChartMinField";
import { chartLegendTextColor } from "./chartExtras";
import { chartScaleLabels, chartScales, type ChartScale } from "./chartScale";
import { isDumbbellChartStyle } from "./dumbbellChartGeometry";
import { DesignRange } from "./DesignFields";
import { designLimits } from "./designs";
import type { LayerData, PaletteAgreement } from "./model";
import {
  effectiveMultiSeries,
  formatChartSeriesInput,
  isGroupedBarStyle,
  parseChartSeriesInput,
} from "./multiSeriesChart";

/**
 * Controles del inspector para las gráficas multi-serie `groupedBar`, `multiLine` y `dumbbellChart`.
 * Permite editar varias series en formato `"Nombre: v1, v2, v3"`, elegir escala cuando corresponde,
 * controlar la leyenda compartida y mostrar únicamente los ajustes válidos para cada estilo.
 */
export function MultiSeriesFields({
  item,
  change,
  palette,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
}) {
  const design = item.design;
  const series = effectiveMultiSeries(item);
  const formattedSeries = formatChartSeriesInput(series);
  const [seriesDraft, setSeriesDraft] = useState(formattedSeries);
  const [seriesError, setSeriesError] = useState<string | null>(null);
  const isGrouped = isGroupedBarStyle(item.style);
  const isDumbbell = isDumbbellChartStyle(item.style);

  useEffect(() => {
    setSeriesDraft(formattedSeries);
    setSeriesError(null);
  }, [item.id, formattedSeries]);

  return (
    <>
      <label>
        {isDumbbell ? "Series (exactamente 2, una por línea)" : "Series (una por línea)"}
        <textarea
          rows={3}
          aria-label="Series de la gráfica multi-serie"
          value={seriesDraft}
          placeholder={isDumbbell ? "Mujeres: 22.5, 60.5, 94.9\nHombres: 77.5, 81.2, 95.8" : "2020: 32, 48, 41, 64\n2026: 45, 72, 68, 92"}
          onChange={(event) => {
            const next = event.target.value;
            setSeriesDraft(next);
            const parsed = parseChartSeriesInput(next, design?.chartSeries, isDumbbell ? 2 : undefined);
            if ("error" in parsed) {
              setSeriesError(parsed.error);
              return;
            }
            setSeriesError(null);
            change({ design: { ...design, chartSeries: parsed.series } });
          }}
        />
      </label>
      {seriesError && <small role="alert">{seriesError}</small>}
      {!isDumbbell && (
        <label>
          Escala
          <select
            aria-label="Escala de la gráfica"
            value={design?.chartScale ?? "linear"}
            onChange={(event) => {
              const next = event.target.value as ChartScale;
              const { chartScale: _drop, ...rest } = design ?? {};
              change({
                design: next === "linear"
                  ? (Object.keys(rest).length ? rest : undefined)
                  : { ...rest, chartScale: next },
              });
            }}
          >
            {chartScales.map((opt) => (
              <option key={opt} value={opt}>{chartScaleLabels[opt]}</option>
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
      {design?.chartShowLegend !== false && (
        <>
          <label className="color-line">
            Color de leyenda
            <input
              type="color"
              aria-label="Color de leyenda de la gráfica"
              value={chartLegendTextColor(item)}
              onChange={(event) => change({ design: { ...design, chartLegendColor: event.target.value } })}
            />
          </label>
          <BrandColorChoices
            value={chartLegendTextColor(item)}
            palette={palette}
            onPick={(chartLegendColor) => change({ design: { ...design, chartLegendColor } })}
          />
        </>
      )}
      <label className="check">
        <input
          type="checkbox"
          checked={Boolean(design?.chartShowGridLabels)}
          onChange={(event) => {
            const { chartShowGridLabels: _drop, ...rest } = design ?? {};
            change({
              design: event.target.checked
                ? { ...rest, chartShowGrid: true, chartShowGridLabels: true }
                : (Object.keys(rest).length ? rest : undefined),
            });
          }}
        />
        Números de escala en las guías
      </label>
      {isDumbbell ? (
        <>
          <label className="check">
            <input
              type="checkbox"
              checked={Boolean(design?.chartShowValues)}
              onChange={(event) => {
                const { chartShowValues: _drop, ...rest } = design ?? {};
                change({
                  design: event.target.checked
                    ? { ...rest, chartShowValues: true }
                    : (Object.keys(rest).length ? rest : undefined),
                });
              }}
            />
            Mostrar valores y brecha Δ
          </label>
          <ChartMinField
            item={item}
            minDataValue={Math.min(...series.slice(0, 2).flatMap((entry) => entry.values))}
            change={change}
          />
        </>
      ) : isGrouped ? (
        <>
          <label className="check">
            <input
              type="checkbox"
              checked={Boolean(design?.chartShowValues)}
              onChange={(event) => {
                const { chartShowValues: _drop, ...rest } = design ?? {};
                change({
                  design: event.target.checked
                    ? { ...rest, chartShowValues: true }
                    : (Object.keys(rest).length ? rest : undefined),
                });
              }}
            />
            Mostrar valores
          </label>
          <DesignRange
            label="Esquinas redondeadas"
            min={0}
            max={designLimits.frameCut.max}
            value={design?.frameCut ?? 14}
            unit=" %"
            onChange={(frameCut) => change({ design: { ...design, frameCut } })}
          />
        </>
      ) : (
        <>
          <ChartMinField
            item={item}
            minDataValue={Math.min(
              ...series.flatMap((entry) => entry.values),
              ...(design?.chartRefValue !== undefined ? [design.chartRefValue] : []),
            )}
            change={change}
          />
          <label className="check">
            <input
              type="checkbox"
              checked={design?.chartSmooth ?? true}
              onChange={(event) => change({ design: { ...design, chartSmooth: event.target.checked } })}
            />
            Curvas suaves
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={design?.chartShowDots ?? true}
              onChange={(event) => change({ design: { ...design, chartShowDots: event.target.checked } })}
            />
            Mostrar puntos
          </label>
          <DesignRange
            label="Grosor de línea"
            {...designLimits.stroke}
            value={design?.stroke ?? 100}
            unit=" %"
            onChange={(stroke) => change({ design: { ...design, stroke } })}
          />
          <ChartCalloutsFields
            item={item}
            maxIndex={Math.max(0, (series[0]?.values.length ?? 1) - 1)}
            allowSeries
            change={change}
          />
        </>
      )}
    </>
  );
}
