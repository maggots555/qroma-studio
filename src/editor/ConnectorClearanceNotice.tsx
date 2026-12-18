import { useMemo } from "react";
import { planConnectorClearance } from "./connectorClearance";
import type { LayerData } from "./model";

/**
 * Muestra en `ConnectorFields` si el conector seleccionado cruza o roza una capa vecina
 * y ofrece el botón «Buscar ruta con más aire» usando el mismo optimizador que `connect` (`avoidObstacles: true`).
 */
export function ConnectorClearanceNotice({
  item,
  layers,
  change,
}: {
  item: LayerData;
  layers: readonly LayerData[];
  change: (patch: Partial<LayerData>) => void;
}) {
  const plan = useMemo(() => planConnectorClearance(item, layers), [item, layers]);
  if (!plan.visible) return null;

  return (
    <>
      {plan.canOptimize && plan.suggestedPatch && (
        <button
          type="button"
          className="full"
          disabled={item.locked}
          onClick={() => change(plan.suggestedPatch!)}
        >
          Buscar ruta con más aire
        </button>
      )}
      {plan.summary && <small>{plan.summary}</small>}
    </>
  );
}
