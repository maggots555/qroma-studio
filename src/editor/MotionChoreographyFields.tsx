import { useState } from "react";
import { ChevronDown, RotateCcw, Sparkles } from "lucide-react";
import type { LayerData, TemplateDocument } from "./model";
import {
  buildChoreographyPatches,
  choreographyPresetMeta,
  planDocumentChoreography,
  type ChoreographyPreset,
} from "./motionChoreography";
import "./MotionChoreographyFields.css";

const applyPresets: readonly Exclude<ChoreographyPreset, "limpiar">[] = ["editorial", "dinamico", "datos"];

/**
 * Acordeón de coreografía de 1 clic a nivel de lámina dentro del Inspector.
 * Permite animar todas las capas elegibles con un preset editorial coherente (y salidas opcionales)
 * en una sola acción reversible con Deshacer/Rehacer.
 */
export function MotionChoreographyFields({
  doc,
  patchLayers,
}: {
  doc: TemplateDocument;
  patchLayers: (updates: ReadonlyArray<{ id: string; patch: Partial<LayerData> }>) => void;
}) {
  const [withExit, setWithExit] = useState(false);
  const plan = planDocumentChoreography(doc.layers);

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
      </div>
    </details>
  );
}
