import { useEffect, useState } from "react";
import { BrandColorChoices } from "./BrandColorChoices";
import { ChartCalloutsFields } from "./ChartCalloutsFields";
import { ChartMaxField } from "./ChartMaxField";
import { ChartMinField } from "./ChartMinField";
import {
  chartAffixMaxLength,
  chartAxisTextColor,
  chartFontSizeLimits,
  chartFormatLabels,
  chartFormats,
  chartRefLabelMaxLength,
  customChartColors,
  defaultChartRefColor,
  formatChartLabelsInput,
  hasChartTextAnnotations,
  parseChartLabelsInput,
  seedChartColorsForSeries,
  type ChartFormat,
} from "./chartExtras";
import { effectiveChartValues, isBarChartStyle, isDonutChartStyle, isSparklineStyle } from "./chartGeometry";
import { isFunnelChartStyle } from "./funnelChartGeometry";
import { isStackedBarStyle } from "./stackedBarGeometry";
import { isWaffleChartStyle } from "./waffleChartGeometry";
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
  const formattedValueLabels = formatChartLabelsInput(design?.chartValueLabels);
  const [valueLabelsDraft, setValueLabelsDraft] = useState(formattedValueLabels);
  const [valueLabelsError, setValueLabelsError] = useState<string | null>(null);

  useEffect(() => {
    setLabelsDraft(formattedLabels);
    setLabelsError(null);
  }, [item.id, formattedLabels]);

  useEffect(() => {
    setValueLabelsDraft(formattedValueLabels);
    setValueLabelsError(null);
  }, [item.id, formattedValueLabels]);

  const seriesColors = customChartColors(item);
  const usesCustomColors = seriesColors !== null;
  const showAnnotations = hasChartTextAnnotations(item);
  const labelColor = chartAxisTextColor(item);
  const isAxisChart = isBarChartStyle(item.style) || isSparklineStyle(item.style) || isFunnelChartStyle(item.style);
  const supportsCallouts = isBarChartStyle(item.style) || isSparklineStyle(item.style);
  const isDonutOrStacked = isDonutChartStyle(item.style) || isStackedBarStyle(item.style) || isWaffleChartStyle(item.style);
  const stackedUsesValues = isStackedBarStyle(item.style) && (design?.chartValueMode === "value" || design?.chartValueMode === "both");
  const stackedShowsBoth = isStackedBarStyle(item.style) && design?.chartValueMode === "both";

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
          {design?.chartShowValues && !isAxisChart && !stackedUsesValues && (
            <label className="check">
              <input
                type="checkbox"
                checked={Boolean(design?.chartPercentSpace)}
                onChange={(event) => {
                  const { chartPercentSpace: _drop, ...rest } = design ?? {};
                  change({
                    design: event.target.checked
                      ? { ...rest, chartPercentSpace: true }
                      : (Object.keys(rest).length ? rest : undefined),
                  });
                }}
              />
              Espacio antes de % (40 %)
            </label>
          )}
          {design?.chartShowValues && isDonutOrStacked && !stackedUsesValues && (
            <label>
              Decimales
              <select
                aria-label="Decimales de porcentajes"
                value={design?.chartDecimals === undefined ? "0" : String(design.chartDecimals)}
                onChange={(event) => {
                  const raw = event.target.value;
                  const { chartDecimals: _drop, ...rest } = design ?? {};
                  change({
                    design: raw === "0"
                      ? (Object.keys(rest).length ? rest : undefined)
                      : { ...rest, chartDecimals: Number(raw) },
                  });
                }}
              >
                <option value="0">0 decimales (86%)</option>
                <option value="1">1 decimal (85.5%)</option>
                <option value="2">2 decimales (85.50%)</option>
              </select>
            </label>
          )}
          {design?.chartShowValues && (isAxisChart || stackedUsesValues) && (
            <>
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
              {(design?.chartFormat === "percent" || stackedShowsBoth) && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={Boolean(design?.chartPercentSpace)}
                    onChange={(event) => {
                      const { chartPercentSpace: _drop, ...rest } = design ?? {};
                      change({
                        design: event.target.checked
                          ? { ...rest, chartPercentSpace: true }
                          : (Object.keys(rest).length ? rest : undefined),
                      });
                    }}
                  />
                  Espacio antes de % (40 %)
                </label>
              )}
              <label>
                Decimales
                <select
                  aria-label="Decimales"
                  value={design?.chartDecimals === undefined ? "auto" : String(design.chartDecimals)}
                  onChange={(event) => {
                    const raw = event.target.value;
                    const { chartDecimals: _drop, ...rest } = design ?? {};
                    if (raw === "auto") {
                      change({ design: Object.keys(rest).length ? rest : undefined });
                      return;
                    }
                    change({ design: { ...rest, chartDecimals: Number(raw) } });
                  }}
                >
                  <option value="auto">Automático</option>
                  <option value="0">0 decimales</option>
                  <option value="1">1 decimal</option>
                  <option value="2">2 decimales</option>
                </select>
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={design?.chartCompact !== false}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    const { chartCompact: _drop, ...rest } = design ?? {};
                    change({
                      design: checked
                        ? (Object.keys(rest).length ? rest : undefined)
                        : { ...rest, chartCompact: false },
                    });
                  }}
                />
                Abreviar miles (1k / 1M)
              </label>
              <div className="chart-affix-row">
                <label>
                  Prefijo
                  <input
                    type="text"
                    aria-label="Prefijo de valores"
                    maxLength={chartAffixMaxLength}
                    value={design?.chartPrefix ?? ""}
                    placeholder="+ o ~"
                    onChange={(event) => {
                      const next = event.target.value;
                      const { chartPrefix: _drop, ...rest } = design ?? {};
                      if (!next) {
                        change({ design: Object.keys(rest).length ? rest : undefined });
                        return;
                      }
                      change({ design: { ...rest, chartPrefix: next } });
                    }}
                  />
                </label>
                <label>
                  Sufijo
                  <input
                    type="text"
                    aria-label="Sufijo de valores"
                    maxLength={chartAffixMaxLength}
                    value={design?.chartSuffix ?? ""}
                    placeholder=" °C o pts"
                    onChange={(event) => {
                      const next = event.target.value;
                      const { chartSuffix: _drop, ...rest } = design ?? {};
                      if (!next) {
                        change({ design: Object.keys(rest).length ? rest : undefined });
                        return;
                      }
                      change({ design: { ...rest, chartSuffix: next } });
                    }}
                  />
                </label>
              </div>
              {isAxisChart && (
                <>
                  <label>
                    Textos de valor (opcional)
                    <input
                      type="text"
                      aria-label="Textos de valor personalizados"
                      value={valueLabelsDraft}
                      placeholder="75 años, 16 años, 7 años, 2 meses"
                      onChange={(event) => {
                        const next = event.target.value;
                        setValueLabelsDraft(next);
                        const parsed = parseChartLabelsInput(next);
                        if ("error" in parsed) {
                          setValueLabelsError(parsed.error);
                          return;
                        }
                        setValueLabelsError(null);
                        const { chartValueLabels: _drop, ...rest } = design ?? {};
                        change({
                          design: parsed.labels.length
                            ? { ...rest, chartValueLabels: parsed.labels }
                            : (Object.keys(rest).length ? rest : undefined),
                        });
                      }}
                    />
                  </label>
                  {valueLabelsError && <p className="field-error" role="alert">{valueLabelsError}</p>}
                </>
              )}
            </>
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
      {supportsCallouts && (
        <ChartCalloutsFields item={item} maxIndex={Math.max(0, values.length - 1)} change={change} />
      )}
      {(isBarChartStyle(item.style) || isSparklineStyle(item.style)) && (
        <>
          {isBarChartStyle(item.style) && (
            <ChartMaxField
              item={item}
              maxDataValue={Math.max(
                ...values,
                ...(design?.chartRefValue !== undefined ? [design.chartRefValue] : []),
              )}
              change={change}
            />
          )}
          {isSparklineStyle(item.style) && (
            <ChartMinField
              item={item}
              minDataValue={Math.min(
                ...values,
                ...(design?.chartRefValue !== undefined ? [design.chartRefValue] : []),
              )}
              change={change}
            />
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={design?.chartRefValue !== undefined}
              onChange={(event) => {
                const { chartRefValue: _rv, chartRefLabel: _rl, chartRefColor: _rc, ...rest } = design ?? {};
                if (!event.target.checked) {
                  change({ design: Object.keys(rest).length ? rest : undefined });
                  return;
                }
                const suggested = Math.max(...values, 1);
                change({ design: { ...rest, chartRefValue: suggested } });
              }}
            />
            Línea de referencia
          </label>
          {design?.chartRefValue !== undefined && (
            <>
              <div className="chart-affix-row">
                <label>
                  Valor ref.
                  <input
                    type="number"
                    aria-label="Valor de referencia"
                    min={0}
                    max={1000000}
                    step="any"
                    value={design.chartRefValue}
                    onChange={(event) => {
                      const next = Number(event.target.value);
                      if (!Number.isFinite(next) || next < 0 || next > 1000000) return;
                      // Si chartMax está activo y la referencia lo supera, sube chartMax para mantener válido el documento.
                      const nextMax = design.chartMax !== undefined && next > design.chartMax ? { chartMax: Math.ceil(next) } : {};
                      change({ design: { ...design, chartRefValue: next, ...nextMax } });
                    }}
                  />
                </label>
                <label className="color-line">
                  Color ref.
                  <input
                    type="color"
                    aria-label="Color de referencia"
                    value={design.chartRefColor ?? defaultChartRefColor}
                    onChange={(event) => change({ design: { ...design, chartRefColor: event.target.value } })}
                  />
                </label>
              </div>
              <label>
                Etiqueta de referencia
                <input
                  type="text"
                  aria-label="Etiqueta de referencia"
                  maxLength={chartRefLabelMaxLength}
                  value={design.chartRefLabel ?? ""}
                  placeholder="Límite +1.5 °C"
                  onChange={(event) => {
                    const next = event.target.value;
                    const { chartRefLabel: _drop, ...rest } = design;
                    if (!next) {
                      change({ design: Object.keys(rest).length ? rest : undefined });
                      return;
                    }
                    change({ design: { ...rest, chartRefLabel: next } });
                  }}
                />
              </label>
            </>
          )}
        </>
      )}
    </>
  );
}
