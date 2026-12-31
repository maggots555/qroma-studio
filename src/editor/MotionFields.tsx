import { useSyncExternalStore } from "react";
import { ClipboardPaste, Copy, RotateCcw } from "lucide-react";
import { motionSpeedLimits, resolveLayerSpeed, type DocumentMotion } from "./documentMotion";
import {
  adaptMotionForLayer,
  copyLayerMotion,
  readCopiedLayerMotion,
  subscribeMotionClipboard,
} from "./motionClipboard";
import { motionEmphasisLabels } from "./motionEmphasis";
import { acceptsProgressSync, motionProgressSyncLabels, motionProgressSyncs, type MotionProgressSync } from "./motionProgressBar";
import {
  acceptsCamera,
  acceptsCountUp,
  acceptsDataReveal,
  acceptsDrawStroke,
  acceptsLayerMotion,
  acceptsMarqueeMotion,
  acceptsTextReveal,
  isActiveMotion,
  layerMotionDelayMs,
  motionCameras,
  motionCameraIntensities,
  motionEmphases,
  motionEntrances,
  motionExits,
  motionIdles,
  motionStepLimits,
  motionTextReveals,
  patchLayerMotion,
  type LayerMotion,
  type MotionCamera,
  type MotionCameraIntensity,
  type MotionEmphasis,
  type MotionEntrance,
  type MotionExit,
  type MotionIdle,
  type MotionTextReveal,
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

/** Etiquetas en español para el movimiento ambiental continuo después de aparecer. */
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

/** Etiquetas en español para las animaciones de salida al cierre de la lámina. */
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

/** Etiquetas en español para el revelado tipográfico cinético (`textReveal`). */
const textRevealLabels: Record<MotionTextReveal, string> = {
  none: "Sin revelado",
  words: "Palabra por palabra",
  lines: "Renglón por renglón",
  highlight: "Barrido de resaltado",
  maskUp: "Subida desde máscara",
  typewriter: "Máquina de escribir",
};

/** Etiquetas en español para la cámara fotográfica Ken Burns (`camera`). */
const cameraLabels: Record<MotionCamera, string> = {
  none: "Sin cámara",
  zoomIn: "Acercamiento suave",
  zoomOut: "Alejamiento suave",
  panLeft: "Paneo izquierda",
  panRight: "Paneo derecha",
  panUp: "Paneo arriba",
  panDown: "Paneo abajo",
  zoomPan: "Acercamiento + paneo",
};

/** Etiquetas en español para la intensidad del recorrido de cámara Ken Burns (`cameraIntensity`). */
const cameraIntensityLabels: Record<MotionCameraIntensity, string> = {
  subtle: "Sutil (bordes seguros)",
  normal: "Normal",
  strong: "Expresiva",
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
  const copied = useSyncExternalStore(subscribeMotionClipboard, readCopiedLayerMotion, () => null);
  const adaptedPaste = copied ? adaptMotionForLayer(copied, item) : undefined;
  const canStroke = acceptsDrawStroke(item);
  const canMarquee = acceptsMarqueeMotion(item);
  const canReveal = acceptsDataReveal(item);
  const canCountUp = acceptsCountUp(item) && (hasCountableNumber(item.text) || Boolean(motion?.countUp));
  const canTextReveal = acceptsTextReveal(item);
  const canCamera = acceptsCamera(item);
  const canProgressSync = acceptsProgressSync(item);
  const entrance: MotionEntrance = motion?.entrance ?? "none";
  const textReveal: MotionTextReveal = motion?.textReveal ?? "none";
  const camera: MotionCamera = motion?.camera ?? "none";
  const cameraIntensity: MotionCameraIntensity = motion?.cameraIntensity ?? "normal";
  const idle: MotionIdle = motion?.idle ?? "none";
  const progressSync: MotionProgressSync = motion?.progressSync ?? "none";
  const emphasis: MotionEmphasis = motion?.emphasis ?? "none";
  const emphasisStep = motion?.emphasisStep ?? 0;
  const exit: MotionExit = motion?.exit ?? "none";
  const step = motion?.step ?? 0;
  const delayMs = Math.round(layerMotionDelayMs(motion, docMotion));
  const emphasisDelayMs = Math.round(layerMotionDelayMs({ step: emphasisStep }, docMotion));
  const layerSpeed = resolveLayerSpeed(motion?.speed);

  /** Aplica un ajuste parcial sobre `layer.motion` limpiando valores neutros antes de guardar. */
  function updateMotion(patch: Partial<LayerMotion> | null) {
    change({ motion: patchLayerMotion(motion, patch) });
  }

  const entranceOptions: readonly MotionEntrance[] = canStroke
    ? motionEntrances
    : motionEntrances.filter((option) => option !== "drawStroke");
  const idleOptions: readonly MotionIdle[] = canMarquee
    ? motionIdles
    : motionIdles.filter((option) => option !== "marquee");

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

      {canProgressSync && (
        <label>
          Progreso en tiempo real
          <select
            aria-label="Sincronizar barra con duración del video"
            value={progressSync}
            onChange={(event) => updateMotion({ progressSync: event.target.value as MotionProgressSync })}
          >
            {motionProgressSyncs.map((option) => (
              <option key={option} value={option}>{motionProgressSyncLabels[option]}</option>
            ))}
          </select>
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

      {canTextReveal && (
        <label>
          Revelado de texto
          <select
            aria-label="Revelado de texto"
            value={textReveal}
            onChange={(event) => updateMotion({ textReveal: event.target.value as MotionTextReveal })}
          >
            {motionTextReveals.map((option) => (
              <option key={option} value={option}>{textRevealLabels[option]}</option>
            ))}
          </select>
        </label>
      )}

      {canCamera && (
        <>
          <label>
            Cámara en foto
            <select
              aria-label="Cámara en foto"
              value={camera}
              onChange={(event) => updateMotion({ camera: event.target.value as MotionCamera })}
            >
              {motionCameras.map((option) => (
                <option key={option} value={option}>{cameraLabels[option]}</option>
              ))}
            </select>
          </label>
          {camera !== "none" && (
            <label>
              Intensidad de cámara
              <select
                aria-label="Intensidad de cámara"
                value={cameraIntensity}
                onChange={(event) => updateMotion({ cameraIntensity: event.target.value as MotionCameraIntensity })}
              >
                {motionCameraIntensities.map((option) => (
                  <option key={option} value={option}>{cameraIntensityLabels[option]}</option>
                ))}
              </select>
            </label>
          )}
        </>
      )}

      <label>
        Movimiento continuo
        <select
          aria-label="Movimiento continuo"
          value={idle}
          onChange={(event) => updateMotion({ idle: event.target.value as MotionIdle })}
        >
          {idleOptions.map((option) => (
            <option key={option} value={option}>{idleLabels[option]}</option>
          ))}
        </select>
      </label>

      <label>
        Énfasis puntual
        <select
          aria-label="Énfasis puntual"
          value={emphasis}
          onChange={(event) => updateMotion({ emphasis: event.target.value as MotionEmphasis })}
        >
          {motionEmphases.map((option) => (
            <option key={option} value={option}>{motionEmphasisLabels[option]}</option>
          ))}
        </select>
      </label>

      {emphasis !== "none" && (
        <>
          <div className="range-title">
            <span>Paso de énfasis</span>
            <span>Paso {emphasisStep} ({emphasisDelayMs === 0 ? "tras entrar" : `+${emphasisDelayMs} ms`})</span>
          </div>
          <input
            aria-label="Paso de énfasis"
            type="range"
            min={motionStepLimits.min}
            max={motionStepLimits.max}
            step={1}
            value={emphasisStep}
            onChange={(event) => updateMotion({ emphasisStep: Number(event.target.value) })}
          />
        </>
      )}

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
      {(active || adaptedPaste) && (
        <div className="motion-clipboard-row" style={{ display: "flex", gap: "6px", marginTop: "6px" }}>
          {active && (
            <button
              type="button"
              className="motion-reset-btn"
              style={{ flex: 1 }}
              onClick={() => copyLayerMotion(motion)}
              title="Copiar animación de esta capa"
            >
              <Copy size={13} aria-hidden="true" />
              Copiar
            </button>
          )}
          {adaptedPaste && (
            <button
              type="button"
              className="motion-reset-btn"
              style={{ flex: 1 }}
              onClick={() => change({ motion: adaptedPaste })}
              title="Pegar animación copiada adaptándola a esta capa"
            >
              <ClipboardPaste size={13} aria-hidden="true" />
              Pegar
            </button>
          )}
        </div>
      )}
    </div>
  );
}
