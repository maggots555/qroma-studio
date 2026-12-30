import { useState } from "react";
import { ChevronDown, RotateCcw, Sparkles } from "lucide-react";
import { hasCompatibleAmbientBackgroundLayer } from "./ambientBackgroundMotion";
import {
  motionAmbientBackgrounds,
  motionFeelMeta,
  motionFeels,
  resolveDocumentAmbientBackground,
  resolveDocumentFeel,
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

  /** Aplica el preset elegido sobre todas las capas visibles y desbloqueadas encima del fondo. */
  function applyPreset(preset: ChoreographyPreset) {
    if (preset === "limpiar" ? !plan.canClear : !plan.canApply) return;
    const updates = buildChoreographyPatches(doc.layers, {
      preset,
      withExit,
      canvasWidth: doc.width,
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
      </div>
    </details>
  );
}
