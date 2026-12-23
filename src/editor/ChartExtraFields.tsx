import { useEffect, useState } from "react";
import { BrandColorChoices } from "./BrandColorChoices";
import {
  chartAxisTextColor,
  chartFontSizeLimits,
  chartFormatLabels,
  chartFormats,
  customChartColors,
  formatChartLabelsInput,
  hasChartTextAnnotations,
  parseChartLabelsInput,
  seedChartColorsForSeries,
  type ChartFormat,
} from "./chartExtras";
import { effectiveChartValues, isDonutChartStyle } from "./chartGeometry";
import { DesignRange } from "./DesignFields";
import { defaultGradientEnd } from "./designs";
import type { LayerData, PaletteAgreement } from "./model";
import "./ChartExtraFields.css";

/**
 * Controles complementarios del inspector para gráficas paramétricas (`barChart`, `donutChart` y `sparkline`):
 * etiquetas cortas por dato (`chartLabels`), visibilidad de valores numéricos (`chartShowValues`),
 * color de texto de etiquetas (`chartLabelColor`) y paleta individual por dato (`chartColors`).
 */
export function ChartExtraFields({
  item,
  change,
  palette,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
}) {
  const design = item.design;
  const values = effectiveChartValues(item);
  const formattedLabels = formatChartLabelsInput(design?.chartLabels);
  const [labelsDraft, setLabelsDraft] = useState(formattedLabels);
  const [labelsError, setLabelsError] = useState<string | null>(null);

  useEffect(() => {
    setLabelsDraft(formattedLabels);
    setLabelsError(null);
  }, [item.id, formattedLabels]);

  const seriesColors = customChartColors(item);
  const usesCustomColors = seriesColors !== null;
  const showAnnotations = hasChartTextAnnotations(item);
  const labelColor = chartAxisTextColor(item);

  return (
    <>
      <label>
        Etiquetas de datos
        <input
          type="text"
          aria-label="Etiquetas de datos"
          value={labelsDraft}
          placeholder="Ene, Feb, Mar, Abr"
          onChange={(event) => {
            const next = event.target.value;
            setLabelsDraft(next);
            const parsed = parseChartLabelsInput(next);
            if ("error" in parsed) {
              setLabelsError(parsed.error);
              return;
            }
            setLabelsError(null);
            const { chartLabels: _drop, ...rest } = design ?? {};
            if (!parsed.labels.length) {
              change({ design: Object.keys(rest).length ? rest : undefined });
              return;
            }
            change({ design: { ...rest, chartLabels: parsed.labels } });
          }}
        />
      </label>
      {labelsError && <small role="alert">{labelsError}</small>}
      <label className="check">
        <input
          type="checkbox"
          checked={Boolean(design?.chartShowValues)}
          onChange={(event) => {
            const checked = event.target.checked;
            const { chartShowValues: _drop, ...rest } = design ?? {};
            if (!checked) {
              change({ design: Object.keys(rest).length ? rest : undefined });
              return;
            }
            change({ design: { ...rest, chartShowValues: true } });
          }}
        />
        Mostrar valores en la gráfica
      </label>
      {showAnnotations && (
        <>
          {design?.chartShowValues && !isDonutChartStyle(item.style) && (
            <label>
              Formato de valores
              <select
                aria-label="Formato de valores"
                value={design?.chartFormat ?? "number"}
                onChange={(event) => {
                  const next = event.target.value as ChartFormat;
                  const { chartFormat: _drop, ...rest } = design ?? {};
                  if (next === "number") {
                    change({ design: Object.keys(rest).length ? rest : undefined });
                    return;
                  }
                  change({ design: { ...rest, chartFormat: next } });
                }}
              >
                {chartFormats.map((fmt) => (
                  <option key={fmt} value={fmt}>{chartFormatLabels[fmt]}</option>
                ))}
              </select>
            </label>
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={design?.chartFontSize !== undefined}
              onChange={(event) => {
                const { chartFontSize: _drop, ...rest } = design ?? {};
                if (!event.target.checked) {
                  change({ design: Object.keys(rest).length ? rest : undefined });
                  return;
                }
                change({ design: { ...rest, chartFontSize: 16 } });
              }}
            />
            Tamaño fijo de etiquetas
          </label>
          {design?.chartFontSize !== undefined && (
            <DesignRange
              label="Tamaño de etiquetas"
              min={chartFontSizeLimits.min}
              max={chartFontSizeLimits.max}
              step={1}
              value={Math.round(design.chartFontSize)}
              unit=" px"
              onChange={(chartFontSize) => change({ design: { ...design, chartFontSize } })}
            />
          )}
          <label className="color-line">
            Color de etiquetas
            <input
              type="color"
              aria-label="Color de etiquetas"
              value={labelColor}
              onChange={(event) => change({ design: { ...design, chartLabelColor: event.target.value } })}
            />
          </label>
          <BrandColorChoices
            value={labelColor}
            palette={palette}
            onPick={(chartLabelColor) => change({ design: { ...design, chartLabelColor } })}
          />
        </>
      )}
      <label className="check">
        <input
          type="checkbox"
          checked={usesCustomColors}
          onChange={(event) => {
            const checked = event.target.checked;
            const { chartColors: _drop, ...rest } = design ?? {};
            if (!checked) {
              change({ design: Object.keys(rest).length ? rest : undefined });
              return;
            }
            const seeded = seedChartColorsForSeries(
              values.length,
              item.color,
              design?.endColor ?? defaultGradientEnd,
              design?.chartColors,
            );
            change({ design: { ...rest, chartColors: seeded } });
          }}
        />
        Colores por dato
      </label>
      {usesCustomColors && (
        <div className="chart-color-grid">
          {values.map((_, idx) => {
            const currentHex = seriesColors[idx % seriesColors.length];
            return (
              <label key={idx} className="chart-color-cell">
                <span>#{idx + 1}</span>
                <input
                  type="color"
                  aria-label={`Color dato #${idx + 1}`}
                  value={currentHex}
                  onChange={(event) => {
                    const nextHex = event.target.value;
                    // Ajusta la lista al tamaño actual de la serie antes de sustituir el índice elegido.
                    const nextColors = seedChartColorsForSeries(
                      values.length,
                      item.color,
                      design?.endColor ?? defaultGradientEnd,
                      seriesColors,
                    );
                    nextColors[idx] = nextHex;
                    change({ design: { ...design, chartColors: nextColors } });
                  }}
                />
              </label>
            );
          })}
        </div>
      )}
    </>
  );
}
