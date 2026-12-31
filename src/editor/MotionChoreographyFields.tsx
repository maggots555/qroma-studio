import { useState } from "react";
import { ChevronDown, Clock, RotateCcw, Sparkles } from "lucide-react";
import { hasCompatibleAmbientBackgroundLayer } from "./ambientBackgroundMotion";
import {
  clampMotionHoldSeconds,
  motionAmbientBackgrounds,
  motionFeelMeta,
  motionFeels,
  motionHoldLimits,
  motionHoldPresets,
  resolveDocumentAmbientBackground,
  resolveDocumentFeel,
  resolveDocumentHoldMs,
  resolveDocumentLoop,
  type DocumentMotion,
  type MotionAmbientBackground,
  type MotionFeel,
} from "./documentMotion";
import type { LayerData, TemplateDocument } from "./model";
import {
  buildChoreographyPatches,
  choreographyPresetMeta,
  planDocumentChoreography,
  type ChoreographyPreset,
} from "./motionChoreography";
import { estimateSlideReadingPace } from "./motionReadingPace";
import "./MotionChoreographyFields.css";

const applyPresets: readonly Exclude<ChoreographyPreset, "limpiar">[] = ["editorial", "dinamico", "datos"];

/** Etiquetas en español para el movimiento ambiental del fondo (`doc.motion.ambientBackground`). */
const ambientBackgroundLabels: Record<MotionAmbientBackground, string> = {
  none: "Quieto",
  breathe: "Respirar suave",
  drift: "Órbita lenta",
  flow: "Flujo continuo",
};

/**
 * Acordeón de coreografía de 1 clic a nivel de lámina dentro del Inspector.
 * Permite animar todas las capas elegibles con un preset editorial coherente (y salidas opcionales)
 * y configurar el fondo vivo (`doc.motion.ambientBackground`) en acciones reversibles con Deshacer/Rehacer.
 */
export function MotionChoreographyFields({
  doc,
  patchLayers,
  onDocMotion,
}: {
  doc: TemplateDocument;
  patchLayers: (updates: ReadonlyArray<{ id: string; patch: Partial<LayerData> }>) => void;
  onDocMotion?: (motion: DocumentMotion | null) => void;
}) {
  const [withExit, setWithExit] = useState(false);
  const plan = planDocumentChoreography(doc.layers);
  const canAmbientBg = Boolean(onDocMotion) && hasCompatibleAmbientBackgroundLayer(doc.layers);
  const ambientBg = resolveDocumentAmbientBackground(doc.motion);
  const feel = resolveDocumentFeel(doc.motion);
  const seamlessLoop = resolveDocumentLoop(doc.motion);
  const currentHoldSeconds = Math.round((resolveDocumentHoldMs(doc.motion) / 1000) * 10) / 10;
  const readingPace = estimateSlideReadingPace(doc, "normal");
  const relaxedPace = estimateSlideReadingPace(doc, "pausado");
  const presentationPace = estimateSlideReadingPace(doc, "presentacion");
  const showHoldSuggestion =
    Boolean(onDocMotion) &&
    Math.abs(currentHoldSeconds - readingPace.recommendedHoldSeconds) >= 0.2;
  const showRelaxedSuggestion =
    Boolean(onDocMotion) &&
    Math.abs(currentHoldSeconds - relaxedPace.recommendedHoldSeconds) >= 0.2 &&
    Math.abs(relaxedPace.recommendedHoldSeconds - readingPace.recommendedHoldSeconds) >= 0.3;
  const showPresentationSuggestion =
    Boolean(onDocMotion) &&
    Math.abs(currentHoldSeconds - presentationPace.recommendedHoldSeconds) >= 0.2;

  /** Aplica el preset elegido sobre todas las capas visibles y desbloqueadas encima del fondo. */
  function applyPreset(preset: ChoreographyPreset) {
    if (preset === "limpiar" ? !plan.canClear : !plan.canApply) return;
    const updates = buildChoreographyPatches(doc.layers, {
      preset,
      withExit,
      canvasWidth: doc.width,
      canvasHeight: doc.height,
    });
    if (updates.length) patchLayers(updates);
  }

  return (
    <details className="section choreography-section">
      <summary>
        Coreografía de animación
        <ChevronDown size={14} />
      </summary>
      <div className="section-body choreography-body">
        <p className="choreography-hint">
          {plan.reason ?? "Anima toda la lámina en 1 clic ordenando bloques, gráficas y cifras KPI."}
        </p>
        <div className="choreography-presets" role="group" aria-label="Presets de coreografía">
          {applyPresets.map((preset) => (
            <button
              key={preset}
              type="button"
              className="choreography-preset-btn"
              disabled={!plan.canApply}
              title={choreographyPresetMeta[preset].hint}
              onClick={() => applyPreset(preset)}
            >
              <Sparkles size={13} aria-hidden="true" />
              <span>{choreographyPresetMeta[preset].label}</span>
            </button>
          ))}
        </div>
        <label className="check">
          <input
            type="checkbox"
            disabled={!plan.canApply}
            checked={withExit}
            onChange={(event) => setWithExit(event.target.checked)}
          />
          Incluir salidas al cierre
        </label>
        <button
          type="button"
          className="choreography-clear-btn"
          disabled={!plan.canClear}
          onClick={() => applyPreset("limpiar")}
        >
          <RotateCcw size={13} aria-hidden="true" />
          Quitar animaciones de la lámina
        </button>
        {onDocMotion && (
          <label>
            Carácter del movimiento
            <select
              aria-label="Carácter del movimiento"
              value={feel}
              title={motionFeelMeta[feel].hint}
              onChange={(event) => {
                const nextFeel = event.target.value as MotionFeel;
                onDocMotion({ ...doc.motion, feel: nextFeel });
              }}
            >
              {motionFeels.map((option) => (
                <option key={option} value={option}>{motionFeelMeta[option].label}</option>
              ))}
            </select>
          </label>
        )}
        {onDocMotion && (
          <div className="choreography-hold-block">
            <label>
              Pausa de lectura (s)
              <input
                type="number"
                aria-label="Pausa de lectura en segundos"
                min={motionHoldLimits.min}
                max={motionHoldLimits.max}
                step={motionHoldLimits.step}
                value={currentHoldSeconds}
                onChange={(event) => {
                  const parsed = Number(event.target.value);
                  if (!Number.isFinite(parsed)) return;
                  onDocMotion({ ...doc.motion, holdSeconds: clampMotionHoldSeconds(parsed) });
                }}
              />
            </label>
            <div className="choreography-hold-presets" role="group" aria-label="Presets holgados de pausa">
              {motionHoldPresets.map((seconds) => {
                const active = Math.abs(currentHoldSeconds - seconds) < 0.05;
                return (
                  <button
                    key={seconds}
                    type="button"
                    className={active ? "choreography-hold-chip is-active" : "choreography-hold-chip"}
                    aria-pressed={active}
                    title={`Fijar pausa final de ${seconds} s (ideal para presentaciones en MP4)`}
                    onClick={() => onDocMotion({ ...doc.motion, holdSeconds: seconds })}
                  >
                    {seconds} s
                  </button>
                );
              })}
            </div>
            {(showHoldSuggestion || showRelaxedSuggestion || showPresentationSuggestion) && (
              <div className="choreography-pace-actions">
                {showHoldSuggestion && (
                  <button
                    type="button"
                    className="choreography-pace-btn"
                    title={`Estimado editorial para ~${readingPace.visibleWords} palabras visibles${readingPace.dataLayers > 0 ? ` y ${readingPace.dataLayers} gráficas/tablas` : ""}.`}
                    onClick={() => onDocMotion({ ...doc.motion, holdSeconds: readingPace.recommendedHoldSeconds })}
                  >
                    <Clock size={13} aria-hidden="true" />
                    <span>Ajustar a lectura ({readingPace.recommendedHoldSeconds.toFixed(1)} s)</span>
                  </button>
                )}
                {showRelaxedSuggestion && (
                  <button
                    type="button"
                    className="choreography-pace-btn is-relaxed"
                    title="Lectura tranquila y pausada (hasta 12 s), ideal para carruseles educativos o láminas con tablas y gráficas."
                    onClick={() => onDocMotion({ ...doc.motion, holdSeconds: relaxedPace.recommendedHoldSeconds })}
                  >
                    <Clock size={13} aria-hidden="true" />
                    <span>Lectura pausada ({relaxedPace.recommendedHoldSeconds.toFixed(1)} s)</span>
                  </button>
                )}
                {showPresentationSuggestion && (
                  <button
                    type="button"
                    className="choreography-pace-btn is-relaxed"
                    title="Pausa holgada (10–20 s) pensada para presentaciones narradas exportadas a MP4."
                    onClick={() => onDocMotion({ ...doc.motion, holdSeconds: presentationPace.recommendedHoldSeconds })}
                  >
                    <Clock size={13} aria-hidden="true" />
                    <span>Presentación ({presentationPace.recommendedHoldSeconds.toFixed(1)} s)</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {canAmbientBg && onDocMotion && (
          <label>
            Fondo vivo
            <select
              aria-label="Fondo vivo"
              value={ambientBg}
              onChange={(event) => {
                const nextMode = event.target.value as MotionAmbientBackground;
                onDocMotion({ ...doc.motion, ambientBackground: nextMode });
              }}
            >
              {motionAmbientBackgrounds.map((option) => (
                <option key={option} value={option}>{ambientBackgroundLabels[option]}</option>
              ))}
            </select>
          </label>
        )}
        {onDocMotion && (
          <label
            className="check"
            title="Sincroniza las ondas continuas (idle, fondo vivo y textMarquee) para cerrar exactamente en fase al repetirse en GIF o redes."
          >
            <input
              type="checkbox"
              checked={seamlessLoop}
              onChange={(event) => onDocMotion({ ...doc.motion, loop: event.target.checked })}
            />
            Bucle perfecto (cierra en fase)
          </label>
        )}
      </div>
    </details>
  );
}
