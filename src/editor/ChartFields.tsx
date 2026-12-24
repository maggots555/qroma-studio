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
import { donutCenterSubtextMaxLength, donutCenterTextMaxLength } from "./chartExtras";
import { defaultGradientEnd, designLimits } from "./designs";
import { defaultDonutThickness } from "./donutChartGeometry";
import { chartOrientationLabels, chartOrientations, type ChartOrientation } from "./horizontalBarChart";
import type { LayerData, PaletteAgreement } from "./model";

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
  const design = item.design;
  const values = effectiveChartValues(item);
  const formatted = formatChartValuesInput(values);
  const [draft, setDraft] = useState(formatted);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(formatted);
    setError(null);
  }, [item.id, formatted]);

  const trackColor = design?.trackColor ?? defaultChartTrackColor;
  const highlightIndex = design?.chartHighlightIndex;
  const highlightColor = design?.endColor ?? defaultGradientEnd;
  const isBar = isBarChartStyle(item.style);
  const isSpark = isSparklineStyle(item.style);
  const isDonut = isDonutChartStyle(item.style);
  const trackLabel = isBar ? "Color de pistas y base" : isDonut ? "Color de pista" : "Color de guías";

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
            const { chartHighlightIndex: _drop, ...rest } = design ?? {};
            change({ design: { ...rest, ...keepHighlight, chartValues: parsed.values } });
          }}
        />
      </label>
      {error && <small role="alert">{error}</small>}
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
        </>
      )}
      {isSpark && (
        <>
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
