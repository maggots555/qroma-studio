import { useMemo, useState } from "react";
import { RotateCw } from "lucide-react";
import { NumberField } from "./NumberField";
import { rotationPivotLabels, rotationPivots, type RotationPivot } from "./layerRotation";
import type { LayerData } from "./model";
import { planSelectionTransform, selectionTransformPatches } from "./selectionTransform";

/**
 * Controles del inspector de selección múltiple para escalar y girar varias capas juntas
 * alrededor de un pivote común sin necesidad de crear un grupo antes.
 * Aplica todos los cambios en una sola llamada a `patchLayers` para que `Ctrl+Z` los deshaga en bloque.
 */
export function SelectionTransformFields({
  selectedLayers,
  layers,
  patchLayers,
}: {
  selectedLayers: readonly LayerData[];
  layers: readonly LayerData[];
  patchLayers: (updates: ReadonlyArray<{ id: string; patch: Partial<LayerData> }>) => void;
}) {
  const [scalePercent, setScalePercent] = useState(100);
  const [angle, setAngle] = useState(0);
  const [pivot, setPivot] = useState<RotationPivot>("center");

  const plan = useMemo(
    () => planSelectionTransform(selectedLayers, layers),
    [selectedLayers, layers],
  );

  if (!plan.visible) return null;

  const hasChange = scalePercent !== 100 || angle !== 0;

  /** Aplica la escala proporcional y/o el giro rígido a toda la selección y reinicia los campos. */
  function applySelectionTransform() {
    if (plan.disabled || !hasChange) return;
    const scale = scalePercent / 100;
    if (!(scale > 0) || !Number.isFinite(scale) || !Number.isFinite(angle)) return;
    const updates = selectionTransformPatches(selectedLayers, layers, {
      ...(scale !== 1 && { scale }),
      ...(angle !== 0 && { angle, pivot }),
    });
    if (updates.length) patchLayers(updates);
    setScalePercent(100);
    setAngle(0);
  }

  return (
    <section className="section" aria-labelledby="selection-transform-heading">
      <h3 id="selection-transform-heading">Escala y giro</h3>
      <fieldset className="section-body" disabled={plan.disabled}>
        <NumberField
          label="Escala de selección (%)"
          min={10}
          max={400}
          value={scalePercent}
          onChange={setScalePercent}
        />
        <NumberField
          label="Girar selección (°)"
          min={-3600}
          max={3600}
          value={angle}
          onChange={setAngle}
        />
        <label>
          Pivote de selección
          <select
            aria-label="Pivote de selección"
            value={pivot}
            onChange={(event) => {
              const next = rotationPivots.find((option) => option === event.target.value);
              if (next) setPivot(next);
            }}
          >
            {rotationPivots.map((option) => (
              <option key={option} value={option}>{rotationPivotLabels[option]}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="full"
          disabled={plan.disabled || !hasChange}
          onClick={applySelectionTransform}
        >
          <RotateCw size={15} /> Aplicar transformación
        </button>
      </fieldset>
      {plan.reason && <p className="layer-layout-hint">{plan.reason}</p>}
    </section>
  );
}
