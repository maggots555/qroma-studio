import { useEffect, useState } from "react";
import { chartLimits } from "./chartLimits";
import type { LayerData } from "./model";

/**
 * Control compartido del inspector para fijar un límite inferior explícito (`design.chartMin`)
 * en gráficas de líneas (`sparkline` y `multiLine`).
 *
 * Mantenerlo en un componente hermano evita duplicar estado y validación entre `ChartExtraFields`
 * y `MultiSeriesFields`, y garantiza que el usuario no introduzca un piso superior al menor dato visible.
 */
export function ChartMinField({
  item,
  minDataValue,
  change,
}: {
  item: LayerData;
  /** Menor valor numérico presente en la serie (incluido `chartRefValue` si existe). */
  minDataValue: number;
  change: (patch: Partial<LayerData>) => void;
}) {
  const design = item.design;
  const active = design?.chartMin !== undefined;
  const [draft, setDraft] = useState(active ? String(design.chartMin) : "");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(design?.chartMin !== undefined ? String(design.chartMin) : "");
    setError(null);
  }, [item.id, design?.chartMin]);

  return (
    <>
      <label className="check">
        <input
          type="checkbox"
          checked={active}
          onChange={(event) => {
            const { chartMin: _drop, ...rest } = design ?? {};
            if (!event.target.checked) {
              setError(null);
              change({ design: Object.keys(rest).length ? rest : undefined });
              return;
            }
            const suggested = Math.max(0, Math.floor(minDataValue));
            setError(null);
            change({ design: { ...rest, chartMin: suggested } });
          }}
        />
        Mínimo fijo del eje Y
      </label>
      {active && (
        <label>
          Valor mínimo (eje Y)
          <input
            type="number"
            aria-label="Valor mínimo del eje Y"
            min={chartLimits.minValue}
            max={minDataValue}
            step="any"
            value={draft}
            onChange={(event) => {
              const raw = event.target.value;
              setDraft(raw);
              const parsed = Number(raw);
              if (raw.trim() === "" || !Number.isFinite(parsed) || parsed < chartLimits.minValue || parsed > chartLimits.maxValue) {
                setError(`Usa un número entre ${chartLimits.minValue} y ${chartLimits.maxValue.toLocaleString("es-MX")}.`);
                return;
              }
              if (parsed > minDataValue) {
                setError(`El mínimo (${parsed}) supera el menor dato de la gráfica (${minDataValue}).`);
                return;
              }
              setError(null);
              change({ design: { ...design, chartMin: parsed } });
            }}
          />
        </label>
      )}
      {error && <small role="alert">{error}</small>}
    </>
  );
}
