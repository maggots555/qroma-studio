import { useEffect, useState } from "react";
import { chartTickStepLimits } from "./chartExtras";
import { chartLimits } from "./chartLimits";
import type { LayerData } from "./model";

/**
 * Control del inspector para fijar un límite superior explícito (`design.chartMax`)
 * en gráficas de barras (`barChart`, vertical u horizontal).
 *
 * Espejo de `ChartMinField`: mantiene estado y validación en un componente hermano para evitar
 * duplicar lógica en `ChartExtraFields` y asegurar que el techo no sea menor al dato más alto.
 */
export function ChartMaxField({
  item,
  maxDataValue,
  change,
}: {
  item: LayerData;
  /** Mayor valor numérico presente en la serie (incluido `chartRefValue` si existe). */
  maxDataValue: number;
  change: (patch: Partial<LayerData>) => void;
}) {
  const design = item.design;
  const active = design?.chartMax !== undefined;
  const [draft, setDraft] = useState(active ? String(design.chartMax) : "");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(design?.chartMax !== undefined ? String(design.chartMax) : "");
    setError(null);
  }, [item.id, design?.chartMax]);

  return (
    <>
      <label className="check">
        <input
          type="checkbox"
          checked={active}
          onChange={(event) => {
            const { chartMax: _drop, ...rest } = design ?? {};
            if (!event.target.checked) {
              setError(null);
              change({ design: Object.keys(rest).length ? rest : undefined });
              return;
            }
            const suggested = Math.max(1, Math.ceil(maxDataValue));
            setError(null);
            change({ design: { ...rest, chartMax: suggested } });
          }}
        />
        Máximo fijo del eje
      </label>
      {active && (
        <label>
          Valor máximo (eje)
          <input
            type="number"
            aria-label="Valor máximo del eje"
            min={Math.max(1, maxDataValue)}
            max={chartLimits.maxValue}
            step="any"
            value={draft}
            onChange={(event) => {
              const raw = event.target.value;
              setDraft(raw);
              const parsed = Number(raw);
              if (raw.trim() === "" || !Number.isFinite(parsed) || parsed <= 0 || parsed > chartLimits.maxValue) {
                setError(`Usa un número mayor que 0 y hasta ${chartLimits.maxValue.toLocaleString("es-MX")}.`);
                return;
              }
              if (parsed < maxDataValue) {
                setError(`El máximo (${parsed}) es menor que el dato más alto de la gráfica (${maxDataValue}).`);
                return;
              }
              setError(null);
              change({ design: { ...design, chartMax: parsed } });
            }}
          />
        </label>
      )}
      {error && <small role="alert">{error}</small>}
      <label>
        Paso de eje (opcional)
        <input
          type="number"
          aria-label="Paso entre marcas del eje"
          min={chartTickStepLimits.min}
          max={chartTickStepLimits.max}
          step="any"
          placeholder="Automático"
          value={design?.chartTickStep ?? ""}
          onChange={(event) => {
            const raw = event.target.value;
            const { chartTickStep: _drop, ...rest } = design ?? {};
            if (!raw.trim()) {
              change({ design: Object.keys(rest).length ? rest : undefined });
              return;
            }
            const parsed = Number(raw);
            if (!Number.isFinite(parsed) || parsed < chartTickStepLimits.min || parsed > chartTickStepLimits.max) return;
            change({ design: { ...rest, chartTickStep: parsed } });
          }}
        />
      </label>
    </>
  );
}
