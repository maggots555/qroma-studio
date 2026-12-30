import { ListOrdered, RotateCcw } from "lucide-react";
import type { LayerData } from "./model";
import {
  buildSelectionMotionPatches,
  motionEntrances,
  motionExits,
  motionIdles,
  planSelectionMotion,
  sharedSelectionMotion,
} from "./motionChoreography";
import {
  acceptsDrawStroke,
  acceptsLayerMotion,
  acceptsMarqueeMotion,
  type MotionEntrance,
  type MotionExit,
  type MotionIdle,
} from "./motionRules";

const entranceLabels: Record<MotionEntrance, string> = {
  none: "Sin entrada",
  fade: "Desvanecer",
  fadeUp: "Subida suave",
  fadeDown: "Bajada suave",
  fadeLeft: "Entrada izquierda",
  fadeRight: "Entrada derecha",
  popScale: "Escala pop",
  zoomIn: "Acercamiento limpio",
  bounceIn: "Rebote elástico",
  tiltIn: "Inclinación suave",
  wipeLeft: "Cortina izquierda",
  wipeRight: "Cortina derecha",
  wipeUp: "Cortina arriba",
  wipeDown: "Cortina abajo",
  blurIn: "Enfoque suave",
  drawStroke: "Trazar línea",
};

const exitLabels: Record<MotionExit, string> = {
  none: "Sin salida",
  fade: "Desvanecer",
  fadeUp: "Subida suave",
  fadeDown: "Bajada suave",
  fadeLeft: "Salida izquierda",
  fadeRight: "Salida derecha",
  popScale: "Escala pop",
  tiltOut: "Inclinación salida",
  zoomOut: "Alejamiento suave",
  blurOut: "Desenfoque suave",
};

const idleLabels: Record<MotionIdle, string> = {
  none: "Quieto",
  float: "Flotar suave",
  pulse: "Pulso suave",
  sway: "Vaivén suave",
  spinSlow: "Giro lento 360°",
  shimmer: "Destello sutil",
  nudge: "Guiño periódico",
  marquee: "Cinta continua",
};

/**
 * Controles del Inspector para editar `layer.motion` en lote cuando hay 2 o más capas seleccionadas.
 * Los selectores derivan su valor directamente de `selectedLayers` para reflejar siempre el estado real
 * (al cambiar de selección o usar Deshacer/Rehacer) sin estados locales desfasados.
 */
export function SelectionMotionFields({
  selectedLayers,
  patchLayers,
}: {
  selectedLayers: readonly LayerData[];
  patchLayers: (updates: ReadonlyArray<{ id: string; patch: Partial<LayerData> }>) => void;
}) {
  const plan = planSelectionMotion(selectedLayers);
  if (!plan.visible) return null;
  const shared = sharedSelectionMotion(selectedLayers);
  // Filtra efectos exclusivos de trazos o marquesina cuando ninguna capa seleccionada los admite.
  const eligible = selectedLayers.filter((layer) => acceptsLayerMotion(layer) && !layer.locked);
  const allowDrawStroke = eligible.some((layer) => acceptsDrawStroke(layer)) || shared.entrance === "drawStroke";
  const allowMarquee = eligible.some((layer) => acceptsMarqueeMotion(layer)) || shared.idle === "marquee";
  const availableEntrances = motionEntrances.filter((opt) => opt !== "drawStroke" || allowDrawStroke);
  const availableIdles = motionIdles.filter((opt) => opt !== "marquee" || allowMarquee);

  /** Aplica una actualización de animación a todas las capas elegibles de la selección. */
  function runBatch(action: Parameters<typeof buildSelectionMotionPatches>[1]) {
    if (!plan.enabled) return;
    const updates = buildSelectionMotionPatches(selectedLayers, action);
    if (updates.length) patchLayers(updates);
  }

  return (
    <section className="section" aria-labelledby="batch-motion-heading">
      <h3 id="batch-motion-heading">Animación en lote</h3>
      <div className="section-body">
        <label>
          Entrada para todas
          <select
            aria-label="Entrada en lote"
            disabled={!plan.enabled}
            value={shared.entrance}
            onChange={(event) => {
              const value = event.target.value as "" | MotionEntrance;
              if (value) runBatch({ kind: "patch", patch: { entrance: value } });
            }}
          >
            {shared.entrance === "" && <option value="">Varias (elegir para igualar)…</option>}
            {availableEntrances.map((opt) => (
              <option key={opt} value={opt}>{entranceLabels[opt]}</option>
            ))}
          </select>
        </label>

        <label>
          Salida para todas
          <select
            aria-label="Salida en lote"
            disabled={!plan.enabled}
            value={shared.exit}
            onChange={(event) => {
              const value = event.target.value as "" | MotionExit;
              if (value) runBatch({ kind: "patch", patch: { exit: value } });
            }}
          >
            {shared.exit === "" && <option value="">Varias (elegir para igualar)…</option>}
            {motionExits.map((opt) => (
              <option key={opt} value={opt}>{exitLabels[opt]}</option>
            ))}
          </select>
        </label>

        <label>
          Movimiento continuo
          <select
            aria-label="Movimiento continuo en lote"
            disabled={!plan.enabled}
            value={shared.idle}
            onChange={(event) => {
              const value = event.target.value as "" | MotionIdle;
              if (value) runBatch({ kind: "patch", patch: { idle: value } });
            }}
          >
            {shared.idle === "" && <option value="">Varios (elegir para igualar)…</option>}
            {availableIdles.map((opt) => (
              <option key={opt} value={opt}>{idleLabels[opt]}</option>
            ))}
          </select>
        </label>

        <div className="fields">
          <button
            type="button"
            disabled={!plan.enabled}
            onClick={() => runBatch({ kind: "stagger" })}
            title="Asigna pasos consecutivos (0, 1, 2…) en orden de lectura"
          >
            <ListOrdered size={14} aria-hidden="true" />
            Escalonar
          </button>
          <button
            type="button"
            disabled={!plan.enabled || !shared.hasAnyMotion}
            onClick={() => runBatch({ kind: "clear" })}
            title="Quitar animación a todas las capas seleccionadas"
          >
            <RotateCcw size={14} aria-hidden="true" />
            Quitar
          </button>
        </div>

        {plan.reason && <p className="layer-layout-hint">{plan.reason}</p>}
      </div>
    </section>
  );
}
