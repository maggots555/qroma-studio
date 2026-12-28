import { connectorIsAttached } from "./connectors";
import type { LayerData } from "./model";

/** Estado puro que habilita o explica la acción "Apilar" sobre una selección múltiple. */
export type SelectionStackPlan = {
  visible: boolean;
  enabled: boolean;
  reason?: string;
};

/**
 * Decide si la acción de apilar (`stack`) está disponible para la selección actual.
 * Requiere al menos 2 capas desbloqueadas y sin conectores anclados a otra capa.
 */
export function planSelectionStack(selectedLayers: readonly LayerData[]): SelectionStackPlan {
  if (selectedLayers.length < 2) return { visible: false, enabled: false };
  if (selectedLayers.some((item) => item.locked)) {
    return { visible: true, enabled: false, reason: "Desbloquea las capas seleccionadas para apilarlas." };
  }
  if (selectedLayers.some(connectorIsAttached)) {
    return { visible: true, enabled: false, reason: "Libera los conectores fijos antes de apilar." };
  }
  return { visible: true, enabled: true };
}
