import { RotateCcw } from "lucide-react";
import { motionSpeedLimits, resolveLayerSpeed, type DocumentMotion } from "./documentMotion";
import {
  groupMotionDelayMs,
  groupMotionEntrances,
  groupMotionIdles,
  groupMotionStaggers,
  isActiveGroupMotion,
  patchGroupMotion,
  type GroupMotion,
  type GroupMotionEntrance,
  type GroupMotionIdle,
  type GroupMotionStagger,
} from "./groupMotion";
import { groupMotionStaggerLabels } from "./groupMotionStagger";
import { motionExits, motionStepLimits, type MotionExit } from "./motionRules";
import "./MotionFields.css";

/** Etiquetas en español para las entradas rígidas disponibles en grupos. */
const entranceLabels: Record<GroupMotionEntrance, string> = {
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
};

/** Etiquetas en español para el movimiento continuo rígido de un grupo. */
const idleLabels: Record<GroupMotionIdle, string> = {
  none: "Quieto",
  float: "Flotar suave",
  pulse: "Pulso suave",
  sway: "Vaivén suave",
  spinSlow: "Giro lento 360°",
  shimmer: "Destello sutil",
  nudge: "Guiño periódico",
};

/** Etiquetas en español para las salidas de grupo al cierre de la lámina. */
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

/**
 * Controles del Inspector para configurar `group.motion` en un grupo guardado.
 * Todas las capas del grupo se transforman como una sola pieza rígida alrededor del centro común.
 */
export function GroupMotionFields({
  motion,
  docMotion,
  disabled,
  blockedReason,
  onChange,
}: {
  motion?: GroupMotion;
  docMotion?: DocumentMotion;
  disabled: boolean;
  /** Aviso explicativo cuando el grupo no puede animarse (por ejemplo, si contiene la capa de fondo). */
  blockedReason?: string;
  onChange: (patch: Partial<GroupMotion> | null) => void;
}) {
  const active = isActiveGroupMotion(motion);
  const entrance: GroupMotionEntrance = motion?.entrance ?? "none";
  const stagger: GroupMotionStagger = motion?.stagger ?? "none";
  const idle: GroupMotionIdle = motion?.idle ?? "none";
  const exit: MotionExit = motion?.exit ?? "none";
  const step = motion?.step ?? 0;
  const delayMs = Math.round(groupMotionDelayMs(motion, docMotion));
  const speed = resolveLayerSpeed(motion?.speed);

  /** Aplica un ajuste parcial sobre `group.motion` limpiando valores neutros. */
  function update(patch: Partial<GroupMotion> | null) {
    // Permite quitar una animación heredada incluso si el grupo quedó bloqueado por contener fondo.
    if (disabled && !(patch === null && blockedReason)) return;
    onChange(patchGroupMotion(motion, patch) ?? null);
  }

  return (
    <>
      {blockedReason && <p className="layer-layout-hint">{blockedReason}</p>}
      <fieldset className="motion-fields" disabled={disabled}>
      <label>
        Entrada del grupo
        <select
          aria-label="Entrada de animación del grupo"
          value={entrance}
          onChange={(event) => update({ entrance: event.target.value as GroupMotionEntrance })}
        >
          {groupMotionEntrances.map((option) => (
            <option key={option} value={option}>{entranceLabels[option]}</option>
          ))}
        </select>
      </label>

      {entrance !== "none" && (
        <label>
          Cascada de capas
          <select
            aria-label="Cascada de capas del grupo"
            value={stagger}
            onChange={(event) => update({ stagger: event.target.value as GroupMotionStagger })}
          >
            {groupMotionStaggers.map((option) => (
              <option key={option} value={option}>{groupMotionStaggerLabels[option]}</option>
            ))}
          </select>
        </label>
      )}

      <label>
        Movimiento continuo
        <select
          aria-label="Movimiento continuo del grupo"
          value={idle}
          onChange={(event) => update({ idle: event.target.value as GroupMotionIdle })}
        >
          {groupMotionIdles.map((option) => (
            <option key={option} value={option}>{idleLabels[option]}</option>
          ))}
        </select>
      </label>

      <label>
        Salida del grupo
        <select
          aria-label="Salida de animación del grupo"
          value={exit}
          onChange={(event) => update({ exit: event.target.value as MotionExit })}
        >
          {motionExits.map((option) => (
            <option key={option} value={option}>{exitLabels[option]}</option>
          ))}
        </select>
      </label>

      {active && (
        <>
          <div className="range-title">
            <span>Orden en secuencia</span>
            <span>Paso {step} ({delayMs === 0 ? "0 ms" : `+${delayMs} ms`})</span>
          </div>
          <input
            type="range"
            aria-label="Orden de animación del grupo"
            min={motionStepLimits.min}
            max={motionStepLimits.max}
            step={1}
            value={step}
            onChange={(event) => update({ step: event.target.valueAsNumber })}
          />

          <div className="range-title">
            <span>Velocidad del grupo</span>
            <span>{speed.toFixed(2).replace(/\.00$/, "")}×</span>
          </div>
          <input
            type="range"
            aria-label="Velocidad de animación del grupo"
            min={motionSpeedLimits.min}
            max={motionSpeedLimits.max}
            step={0.05}
            value={speed}
            onChange={(event) => update({ speed: event.target.valueAsNumber })}
          />

          <button type="button" className="full" onClick={() => update(null)}>
            <RotateCcw size={14} /> Quitar animación del grupo
          </button>
        </>
      )}
      </fieldset>
    </>
  );
}
