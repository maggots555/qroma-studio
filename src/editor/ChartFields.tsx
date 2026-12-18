import { useEffect, useState } from "react";
import { BrandColorChoices } from "./BrandColorChoices";
import { DesignRange } from "./DesignFields";
import {
  defaultBarChartCut,
  defaultChartTrackColor,
  effectiveChartValues,
  formatChartValuesInput,
  isBarChartStyle,
  isChartStyle,
  isSparklineStyle,
  parseChartValuesInput,
} from "./chartGeometry";
import { defaultGradientEnd, designLimits } from "./designs";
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
        {isBar ? "Color de pistas y base" : "Color de guías"}
        <input
          type="color"
          aria-label={isBar ? "Color de pistas y base" : "Color de guías"}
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
        <DesignRange
          label="Esquinas redondeadas"
          min={0}
          max={designLimits.frameCut.max}
          value={design?.frameCut ?? defaultBarChartCut}
          unit=" %"
          onChange={(frameCut) => change({ design: { ...design, frameCut } })}
        />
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
        </>
      )}
    </>
  );
}
