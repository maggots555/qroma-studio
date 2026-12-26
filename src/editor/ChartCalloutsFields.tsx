import { useEffect, useState } from "react";
import { formatChartCalloutsInput, parseChartCalloutsInput } from "./chartCallouts";
import type { LayerData } from "./model";

/**
 * Control compacto del inspector para anotaciones nativas (`design.chartCallouts`)
 * en `barChart`, `sparkline` y `multiLine`.
 * Usa formato multilínea `"índice: etiqueta"` (o `"serie.índice: etiqueta"` en `multiLine`).
 */
export function ChartCalloutsFields({
  item,
  maxIndex,
  allowSeries = false,
  change,
}: {
  item: LayerData;
  /** Mayor índice de punto válido (cantidad de datos - 1). */
  maxIndex: number;
  /** Habilita el prefijo `serie.` para apuntar a una línea concreta en `multiLine`. */
  allowSeries?: boolean;
  change: (patch: Partial<LayerData>) => void;
}) {
  const design = item.design;
  const formatted = formatChartCalloutsInput(design?.chartCallouts);
  const [draft, setDraft] = useState(formatted);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(formatted);
    setError(null);
  }, [item.id, formatted]);

  return (
    <>
      <label>
        Anotaciones en datos (opcional)
        <textarea
          rows={2}
          aria-label="Anotaciones en datos"
          value={draft}
          placeholder={allowSeries ? "1.2: Primer hijo\n0.5: +18 %" : "2: Hito clave"}
          onChange={(event) => {
            const next = event.target.value;
            setDraft(next);
            const parsed = parseChartCalloutsInput(next, maxIndex, allowSeries);
            if ("error" in parsed) {
              setError(parsed.error);
              return;
            }
            setError(null);
            // Conserva `color` y `side` fijados por receta o MCP cuando la persona solo edita el texto.
            const prevByKey = new Map(
              (design?.chartCallouts ?? []).map((entry) => [`${entry.seriesIndex ?? ""}.${entry.index}`, entry]),
            );
            const merged = parsed.callouts.map((entry) => {
              const prev = prevByKey.get(`${entry.seriesIndex ?? ""}.${entry.index}`);
              return {
                ...entry,
                ...(prev?.color ? { color: prev.color } : {}),
                ...(prev?.side ? { side: prev.side } : {}),
              };
            });
            const { chartCallouts: _drop, ...rest } = design ?? {};
            change({
              design: merged.length
                ? { ...rest, chartCallouts: merged }
                : (Object.keys(rest).length ? rest : undefined),
            });
          }}
        />
      </label>
      {error && <small role="alert">{error}</small>}
    </>
  );
}
