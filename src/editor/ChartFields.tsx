import { useEffect, useState } from "react";
import { arcLimits } from "./arcGeometry";
import { BrandColorChoices } from "./BrandColorChoices";
import { ChartExtraFields } from "./ChartExtraFields";
import { DesignRange } from "./DesignFields";
import {
  defaultBarChartCut,
  defaultChartTrackColor,
  effectiveChartValues,
  formatChartValuesInput,
  isBarChartStyle,
  isChartStyle,
  isDonutChartStyle,
  isSparklineStyle,
  parseChartValuesInput,
} from "./chartGeometry";
import { chartLegendTextColor, donutCenterSubtextMaxLength, donutCenterTextMaxLength } from "./chartExtras";
import { defaultGradientEnd, designLimits } from "./designs";
import { defaultDonutThickness } from "./donutChartGeometry";
import { isFunnelChartStyle } from "./funnelChartGeometry";
import { chartScaleLabels, chartScales, type ChartScale } from "./chartScale";
import { chartOrientationLabels, chartOrientations, type ChartOrientation } from "./horizontalBarChart";
import type { LayerData, PaletteAgreement } from "./model";
import {
  defaultPictogramCount,
  isPictogramChartStyle,
  pictogramShapeLabels,
  pictogramShapes,
  type PictogramShape,
} from "./pictogramChartGeometry";
import { parseSparklineXValuesInput } from "./sparklineScale";
import { isMultiSeriesStyle } from "./multiSeriesChart";
import { MultiSeriesFields } from "./MultiSeriesFields";
import { ProgressRingFields } from "./ProgressRingFields";
import { isProgressRingStyle } from "./progressRingGeometry";
import { isStackedBarStyle } from "./stackedBarGeometry";
import { StackedBarFields } from "./StackedBarFields";

/**
 * Controles del inspector para las gráficas paramétricas con datos reales (`barChart` y `sparkline`).
 * Permite editar la serie numérica (2 a 12 valores), elegir una barra o punto destacado,
 * ajustar guías/pistas y configurar los acabados propios de cada tipo de gráfica.
 */
export function ChartFields({
  item,
  change,
  palette,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
}) {
  if (!isChartStyle(item.style)) return null;
  if (isMultiSeriesStyle(item.style)) {
    return <MultiSeriesFields item={item} change={change} palette={palette} />;
  }
  if (isProgressRingStyle(item.style)) {
    return <ProgressRingFields item={item} change={change} palette={palette} />;
  }
  return <SingleSeriesChartFields item={item} change={change} palette={palette} />;
}

/** Controles del inspector para las gráficas de una sola serie (`barChart`, `sparkline`, `donutChart`, `stackedBar`, `pictogramChart`). */
function SingleSeriesChartFields({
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
  const formatted = formatChartValuesInput(values);
  const formattedXs = item.design?.chartXValues?.length ? formatChartValuesInput(item.design.chartXValues) : "";
  const [draft, setDraft] = useState(formatted);
  const [error, setError] = useState<string | null>(null);
  const [xDraft, setXDraft] = useState(formattedXs);
  const [xError, setXError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(formatted);
    setError(null);
  }, [item.id, formatted]);

  useEffect(() => {
    setXDraft(formattedXs);
    setXError(null);
  }, [item.id, formattedXs]);

  const trackColor = design?.trackColor ?? defaultChartTrackColor;
  const highlightIndex = design?.chartHighlightIndex;
  const highlightColor = design?.endColor ?? defaultGradientEnd;
  const isBar = isBarChartStyle(item.style);
  const isSpark = isSparklineStyle(item.style);
  const isDonut = isDonutChartStyle(item.style);
  const isStacked = isStackedBarStyle(item.style);
  const isPictogram = isPictogramChartStyle(item.style);
  const isFunnel = isFunnelChartStyle(item.style);
  const trackLabel = isBar
    ? "Color de pistas y base"
    : isDonut
      ? "Color de pista"
      : isPictogram
        ? "Color secundario"
        : "Color de guías";

  return (
    <>
      <label>
        Valores de datos
        <input
          type="text"
          aria-label="Valores de datos"
          value={draft}
          placeholder="38, 62, 50, 84, 72, 96"
          onChange={(event) => {
            const next = event.target.value;
            setDraft(next);
            const parsed = parseChartValuesInput(next);
            if ("error" in parsed) {
              setError(parsed.error);
              return;
            }
            setError(null);
            // Si la nueva serie es más corta que el índice destacado previo, limpia el destaque fuera de rango.
            const keepHighlight = highlightIndex !== undefined && highlightIndex < parsed.values.length
              ? { chartHighlightIndex: highlightIndex }
              : {};
            // Si `chartMax` está fijo y un nuevo valor lo supera, lo eleva para evitar un estado inválido.
            const newMaxData = Math.max(...parsed.values, ...(design?.chartRefValue !== undefined ? [design.chartRefValue] : []));
            const keepChartMax = design?.chartMax !== undefined && newMaxData > design.chartMax
              ? { chartMax: Math.ceil(newMaxData) }
              : {};
            const { chartHighlightIndex: _drop, ...rest } = design ?? {};
            change({ design: { ...rest, ...keepHighlight, ...keepChartMax, chartValues: parsed.values } });
          }}
        />
      </label>
      {error && <small role="alert">{error}</small>}
      {(isBar || isSpark || isFunnel) && (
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
      <ChartExtraFields item={item} change={change} palette={palette} />
      <label>
        Dato destacado
        <select
          aria-label="Dato destacado"
          value={highlightIndex !== undefined ? String(highlightIndex) : ""}
          onChange={(event) => {
            const raw = event.target.value;
            const { chartHighlightIndex: _removed, ...rest } = design ?? {};
            if (!raw) {
              change({ design: Object.keys(rest).length ? rest : undefined });
              return;
            }
            change({ design: { ...rest, chartHighlightIndex: Number(raw) } });
          }}
        >
          <option value="">Ninguno</option>
          {values.map((val, idx) => (
            <option key={idx} value={String(idx)}>#{idx + 1} ({val})</option>
          ))}
        </select>
      </label>
      {highlightIndex !== undefined && !design?.gradientFill && (
        <>
          <label className="color-line">
            Color destacado
            <input
              type="color"
              aria-label="Color destacado"
              value={highlightColor}
              onChange={(event) => change({ design: { ...design, endColor: event.target.value } })}
            />
          </label>
          <BrandColorChoices
            value={highlightColor}
            palette={palette}
            onPick={(endColor) => change({ design: { ...design, endColor } })}
          />
        </>
      )}
      {!isStacked && (
        <>
          <label className="color-line">
            {trackLabel}
            <input
              type="color"
              aria-label={trackLabel}
              value={trackColor}
              onChange={(event) => change({ design: { ...design, trackColor: event.target.value } })}
            />
          </label>
          <BrandColorChoices
            value={trackColor}
            palette={palette}
            onPick={(nextTrack) => change({ design: { ...design, trackColor: nextTrack } })}
          />
        </>
      )}
      {isStacked && <StackedBarFields item={item} change={change} />}
      {isPictogram && (
        <>
          <label>
            Figura del pictograma
            <select
              aria-label="Figura del pictograma"
              value={design?.pictogramShape ?? "person"}
              onChange={(event) => change({ design: { ...design, pictogramShape: event.target.value as PictogramShape } })}
            >
              {pictogramShapes.map((shape) => (
                <option key={shape} value={shape}>{pictogramShapeLabels[shape]}</option>
              ))}
            </select>
          </label>
          <DesignRange
            label="Cantidad de íconos"
            min={4}
            max={50}
            step={1}
            value={Math.round(design?.density ?? defaultPictogramCount)}
            onChange={(density) => change({ design: { ...design, density } })}
          />
        </>
      )}
      {isBar && (
        <>
          <label>
            Orientación
            <select
              aria-label="Orientación de la gráfica"
              value={design?.chartOrientation ?? "vertical"}
              onChange={(event) => {
                const next = event.target.value as ChartOrientation;
                const { chartOrientation: _drop, ...rest } = design ?? {};
                change({
                  design: next === "vertical"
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
          <DesignRange
            label="Esquinas redondeadas"
            min={0}
            max={designLimits.frameCut.max}
            value={design?.frameCut ?? defaultBarChartCut}
            unit=" %"
            onChange={(frameCut) => change({ design: { ...design, frameCut } })}
          />
          <label className="check">
            <input
              type="checkbox"
              checked={Boolean(design?.patternFill)}
              onChange={(event) => {
                const { patternFill: _drop, ...rest } = design ?? {};
                change({
                  design: event.target.checked
                    ? { ...rest, patternFill: true }
                    : (Object.keys(rest).length ? rest : undefined),
                });
              }}
            />
            Rayado diagonal en barras
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={Boolean(design?.chartShowGrid)}
              onChange={(event) => {
                const { chartShowGrid: _drop, chartShowGridLabels: _dropLabels, ...rest } = design ?? {};
                change({
                  design: event.target.checked
                    ? { ...rest, chartShowGrid: true }
                    : (Object.keys(rest).length ? rest : undefined),
                });
              }}
            />
            Líneas guía discretas (25/50/75/100 %)
          </label>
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
        </>
      )}
      {isDonut && (
        <>
          <label>
            Texto central
            <input
              type="text"
              aria-label="Texto central de la dona"
              maxLength={donutCenterTextMaxLength}
              value={design?.chartCenterText ?? ""}
              placeholder="67 %"
              onChange={(event) => {
                const next = event.target.value;
                const { chartCenterText: _drop, ...rest } = design ?? {};
                change({
                  design: next
                    ? { ...rest, chartCenterText: next }
                    : (Object.keys(rest).length ? rest : undefined),
                });
              }}
            />
          </label>
          <label>
            Subtítulo central
            <input
              type="text"
              aria-label="Subtítulo central de la dona"
              maxLength={donutCenterSubtextMaxLength}
              value={design?.chartCenterSubtext ?? ""}
              placeholder="del día"
              onChange={(event) => {
                const next = event.target.value;
                const { chartCenterSubtext: _drop, ...rest } = design ?? {};
                change({
                  design: next
                    ? { ...rest, chartCenterSubtext: next }
                    : (Object.keys(rest).length ? rest : undefined),
                });
              }}
            />
          </label>
          <DesignRange
            label="Grosor del anillo"
            min={8}
            max={arcLimits.arcThickness.max}
            step={1}
            value={Math.round(design?.arcThickness ?? defaultDonutThickness)}
            unit=" %"
            onChange={(arcThickness) => change({ design: { ...design, arcThickness } })}
          />
          <DesignRange
            label="Ángulo inicial"
            {...designLimits.angle}
            step={1}
            value={Math.round(design?.angle ?? 0)}
            unit="°"
            onChange={(angle) => change({ design: { ...design, angle } })}
          />
          <label className="check">
            <input
              type="checkbox"
              checked={Boolean(design?.chartShowLegend)}
              onChange={(event) => {
                const { chartShowLegend: _drop, ...rest } = design ?? {};
                change({
                  design: event.target.checked
                    ? { ...rest, chartShowLegend: true }
                    : (Object.keys(rest).length ? rest : undefined),
                });
              }}
            />
            Mostrar leyenda
          </label>
        </>
      )}
      {((isDonut && Boolean(design?.chartShowLegend)) || (isStacked && design?.chartShowLegend !== false) || isPictogram) && (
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
      {isSpark && (
        <>
          <label>
            Valores eje X (proporcional)
            <input
              type="text"
              aria-label="Valores eje X"
              value={xDraft}
              placeholder="2004, 2012, 2026"
              onChange={(event) => {
                const next = event.target.value;
                setXDraft(next);
                const parsed = parseSparklineXValuesInput(next, values.length);
                if ("error" in parsed) {
                  setXError(parsed.error);
                  return;
                }
                setXError(null);
                const { chartXValues: _drop, ...rest } = design ?? {};
                change({
                  design: parsed.xValues.length
                    ? { ...rest, chartXValues: parsed.xValues }
                    : (Object.keys(rest).length ? rest : undefined),
                });
              }}
            />
          </label>
          {xError && <small role="alert">{xError}</small>}
          <DesignRange
            label="Grosor de línea"
            {...designLimits.stroke}
            value={design?.stroke ?? 100}
            unit=" %"
            onChange={(stroke) => change({ design: { ...design, stroke } })}
          />
          <label className="check">
            <input
              type="checkbox"
              checked={design?.chartShowArea ?? true}
              onChange={(event) => change({ design: { ...design, chartShowArea: event.target.checked } })}
            />
            Mostrar área bajo la curva
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={design?.chartShowDots ?? true}
              onChange={(event) => change({ design: { ...design, chartShowDots: event.target.checked } })}
            />
            Mostrar puntos
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={design?.chartSmooth ?? true}
              onChange={(event) => change({ design: { ...design, chartSmooth: event.target.checked } })}
            />
            Curva suave
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={Boolean(design?.chartShowPeaks)}
              onChange={(event) => {
                const { chartShowPeaks: _drop, ...rest } = design ?? {};
                change({
                  design: event.target.checked
                    ? { ...rest, chartShowPeaks: true }
                    : (Object.keys(rest).length ? rest : undefined),
                });
              }}
            />
            Destacar pico y mínimo
          </label>
        </>
      )}
    </>
  );
}
