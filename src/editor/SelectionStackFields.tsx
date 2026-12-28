import { useState } from "react";
import type { LayerLayoutAction } from "./layerLayout";
import type { LayerData } from "./model";
import { planSelectionStack } from "./selectionStackPlan";

const stackAlignOptions = [
  { value: "", label: "Sin alinear" },
  { value: "0", label: "Inicio" },
  { value: "0.5", label: "Centro" },
  { value: "1", label: "Fin" },
] as const;

/**
 * Controles del inspector para apilar 2 o más capas seleccionadas en columna o fila
 * con separación fija (`gap` en px) y alineación perpendicular opcional.
 */
export function SelectionStackFields({
  selectedLayers,
  onArrange,
}: {
  selectedLayers: readonly LayerData[];
  onArrange: (action: LayerLayoutAction) => void;
}) {
  const [axis, setAxis] = useState<"y" | "x">("y");
  const [gap, setGap] = useState(16);
  const [align, setAlign] = useState<"" | "0" | "0.5" | "1">("0");
  const plan = planSelectionStack(selectedLayers);
  if (!plan.visible) return null;

  /** Aplica la acción `stack` con los parámetros elegidos en el panel. */
  function applyStack() {
    if (!plan.enabled) return;
    const alignFraction = align === "" ? undefined : (Number(align) as 0 | 0.5 | 1);
    onArrange({
      kind: "stack",
      axis,
      gap: Math.max(0, Number.isFinite(gap) ? gap : 0),
      ...(alignFraction !== undefined ? { align: alignFraction } : {}),
    });
  }

  return (
    <section className="section" aria-labelledby="stack-layers-heading">
      <h3 id="stack-layers-heading">Apilar</h3>
      <div className="section-body">
        <div className="fields">
          <label>
            Dirección
            <select aria-label="Dirección de apilado" value={axis} onChange={(e) => setAxis(e.target.value as "y" | "x")}>
              <option value="y">Vertical</option>
              <option value="x">Horizontal</option>
            </select>
          </label>
          <label>
            Separación (px)
            <input
              type="number"
              aria-label="Separación de apilado en píxeles"
              min={0}
              max={400}
              value={gap}
              onChange={(e) => setGap(Math.max(0, Number(e.target.value) || 0))}
            />
          </label>
        </div>
        <label>
          Alineación perpendicular
          <select aria-label="Alineación de apilado" value={align} onChange={(e) => setAlign(e.target.value as "" | "0" | "0.5" | "1")}>
            {stackAlignOptions.map((opt) => <option key={opt.label} value={opt.value}>{opt.label}</option>)}
          </select>
        </label>
        <button type="button" disabled={!plan.enabled} onClick={applyStack}>
          Apilar selección
        </button>
        {plan.reason && <p className="layer-layout-hint">{plan.reason}</p>}
      </div>
    </section>
  );
}
