import { RotateCcw } from "lucide-react";
import { motionSpeedLimits, resolveLayerSpeed, type DocumentMotion } from "./documentMotion";
import {
  acceptsCountUp,
  acceptsDataReveal,
  acceptsDrawStroke,
  acceptsLayerMotion,
  isActiveMotion,
  layerMotionDelayMs,
  motionExits,
  motionStepLimits,
  patchLayerMotion,
  type LayerMotion,
  type MotionEntrance,
  type MotionExit,
  type MotionIdle,
} from "./layerMotion";
import { hasCountableNumber } from "./motionCountUp";
import type { LayerData } from "./model";
import "./MotionFields.css";

/** Etiquetas en español para las entradas editoriales del selector en el inspector. */
const entranceLabels: Record<MotionEntrance, string> = {
  none: "Sin entrada",
  fade: "Desvanecer",
  fadeUp: "Subida suave",
  fadeDown: "Bajada suave",
  fadeLeft: "Entrada izquierda",
  fadeRight: "Entrada derecha",
  popScale: "Escala pop",
  drawStroke: "Trazar línea",
};

/** Etiquetas en español para el movimiento ambiental continuo después de aparecer. */
const idleLabels: Record<MotionIdle, string> = {
  none: "Quieto",
  float: "Flotar suave",
  pulse: "Pulso suave",
};

/** Etiquetas en español para las animaciones de salida al cierre de la lámina. */
const exitLabels: Record<MotionExit, string> = {
  none: "Sin salida",
  fade: "Desvanecer",
  fadeUp: "Subida suave",
  fadeDown: "Bajada suave",
  fadeLeft: "Salida izquierda",
  fadeRight: "Salida derecha",
  popScale: "Escala pop",
};

/**
 * Controles del Inspector para configurar `layer.motion` en cualquier capa encima del fondo.
 * Expone exactamente los mismos campos del documento v1 que usan las recetas, el chat BYOK y el MCP:
 * entrada, revelado progresivo de datos (solo en gráficas compatibles), orden `step` y movimiento `idle`.
 */
export function MotionFields({
  item,
  docMotion,
  change,
}: {
  item: LayerData;
  docMotion?: DocumentMotion;
  change: (patch: Partial<LayerData>) => void;
}) {
  if (!acceptsLayerMotion(item)) return null;

  const motion = item.motion;
  const active = isActiveMotion(motion);
  const canStroke = acceptsDrawStroke(item);
  const canReveal = acceptsDataReveal(item);
  const canCountUp = acceptsCountUp(item) && (hasCountableNumber(item.text) || Boolean(motion?.countUp));
  const entrance: MotionEntrance = motion?.entrance ?? "none";
  const idle: MotionIdle = motion?.idle ?? "none";
  const exit: MotionExit = motion?.exit ?? "none";
  const step = motion?.step ?? 0;
  const delayMs = Math.round(layerMotionDelayMs(motion, docMotion));
  const layerSpeed = resolveLayerSpeed(motion?.speed);

  /** Aplica un ajuste parcial sobre `layer.motion` limpiando valores neutros antes de guardar. */
  function updateMotion(patch: Partial<LayerMotion> | null) {
    change({ motion: patchLayerMotion(motion, patch) });
  }

  const entranceOptions: MotionEntrance[] = canStroke
    ? ["none", "fade", "fadeUp", "fadeDown", "fadeLeft", "fadeRight", "popScale", "drawStroke"]
    : ["none", "fade", "fadeUp", "fadeDown", "fadeLeft", "fadeRight", "popScale"];

  return (
    <div className="motion-fields">
      <label>
        Entrada
        <select
          aria-label="Entrada de animación"
          value={entrance}
          onChange={(event) => updateMotion({ entrance: event.target.value as MotionEntrance })}
        >
          {entranceOptions.map((option) => (
            <option key={option} value={option}>{entranceLabels[option]}</option>
          ))}
        </select>
      </label>

      {canReveal && (
        <label className="check">
          <input
            type="checkbox"
            checked={Boolean(motion?.dataReveal)}
            onChange={(event) => updateMotion({ dataReveal: event.target.checked })}
          />
          Revelar datos desde cero
        </label>
      )}

      {canCountUp && (
        <label className="check">
          <input
            type="checkbox"
            checked={Boolean(motion?.countUp)}
            onChange={(event) => updateMotion({ countUp: event.target.checked })}
          />
          Contar cifras desde cero
        </label>
      )}

      <label>
        Movimiento continuo
        <select
          aria-label="Movimiento continuo"
          value={idle}
          onChange={(event) => updateMotion({ idle: event.target.value as MotionIdle })}
        >
          {(["none", "float", "pulse"] as const).map((option) => (
            <option key={option} value={option}>{idleLabels[option]}</option>
          ))}
        </select>
      </label>

      <label>
        Salida
        <select
          aria-label="Salida de animación"
          value={exit}
          onChange={(event) => updateMotion({ exit: event.target.value as MotionExit })}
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
            aria-label="Orden en secuencia"
            type="range"
            min={motionStepLimits.min}
            max={motionStepLimits.max}
            step={1}
            value={step}
            onChange={(event) => updateMotion({ step: Number(event.target.value) })}
          />
          <div className="range-title">
            <span>Velocidad de la capa</span>
            <span>{Number(layerSpeed.toFixed(2))}×{Math.abs(layerSpeed - 1) < 1e-4 ? " (normal)" : ""}</span>
          </div>
          <input
            aria-label="Velocidad de la capa"
            type="range"
            min={motionSpeedLimits.min}
            max={motionSpeedLimits.max}
            step={motionSpeedLimits.step}
            value={layerSpeed}
            onChange={(event) => updateMotion({ speed: Number(event.target.value) })}
          />
          <button
            type="button"
            className="motion-reset-btn"
            onClick={() => updateMotion(null)}
          >
            <RotateCcw size={13} aria-hidden="true" />
            Quitar animación
          </button>
        </>
      )}
    </div>
  );
}
