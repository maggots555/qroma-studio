import { useMemo } from "react";
import { fitContainerGroupPatches, planGroupCardFit } from "./containerGroupFit";
import type { LayerData } from "./model";
import { localMeasuredTextBounds } from "./textMeasure";

/**
 * Control del inspector de selección múltiple para tarjetas rectangulares `plain` o globos gemelos:
 * ajusta cada contenedor a su contenido real e iguala la altura de todos al más alto en un solo paso.
 */
export function SelectionCardFit({
  selectedLayers,
  layers,
  fontsReady = false,
  patchLayers,
}: {
  selectedLayers: readonly LayerData[];
  layers: readonly LayerData[];
  fontsReady?: boolean;
  patchLayers: (updates: ReadonlyArray<{ id: string; patch: Partial<LayerData> }>) => void;
}) {
  const measureChild = fontsReady ? localMeasuredTextBounds : undefined;
  const plan = useMemo(
    () => planGroupCardFit(selectedLayers, layers, measureChild),
    [selectedLayers, layers, measureChild],
  );

  if (!plan.visible) return null;

  /** Aplica el ajuste grupal con altura igualada en un único paso deshacible del historial. */
  function matchHeights() {
    if (plan.disabled) return;
    const updates = fitContainerGroupPatches(plan.targets, layers, {
      axis: "height",
      match: "height",
      align: "top",
      measureChild,
    });
    patchLayers(updates);
  }

  return (
    <section className="section" aria-labelledby="group-cards-heading">
      <h3 id="group-cards-heading">Contenedores</h3>
      <div className="section-body">
        <button type="button" className="full" disabled={plan.disabled} onClick={matchHeights}>
          Igualar alto al contenido
        </button>
        <small>
          {plan.reason ?? "Ajusta cada tarjeta a su contenido e iguala la altura de todas a la más alta."}
        </small>
      </div>
    </section>
  );
}
