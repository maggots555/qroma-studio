import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Pause, Play, Square } from "lucide-react";
import {
  clampMotionHoldSeconds,
  clampMotionSpeed,
  motionHoldLimits,
  motionSpeedPresets,
  resolveDocumentHoldMs,
  resolveDocumentSpeed,
  type DocumentMotion,
} from "./documentMotion";
import type { DocumentMotionSummary } from "./layerMotion";
import type { MotionPlaybackState } from "./motionPlaybackPlan";
import { MotionTimelineDrawer } from "./MotionTimelineDrawer";
import type { GroupMotion } from "./groupMotion";
import { buildMotionTimelineTracks, type TimelineLayerLike } from "./motionTimelinePlan";
import "./MotionPreviewBar.css";

/** Formatea milisegundos como segundos legibles con un decimal (p. ej. `1.4 s`). */
function formatSeconds(ms: number): string {
  return `${(Math.max(0, ms) / 1000).toFixed(1)} s`;
}

/** Formatea un factor de velocidad con sufijo legible (p. ej. `0.75×`, `1×`, `1.25×`). */
function formatSpeed(speed: number): string {
  return `${Number(speed.toFixed(2))}×`;
}

/**
 * Barra compacta de vista previa de animaciones sobre el pie del área de trabajo.
 * Solo se muestra cuando el documento tiene al menos una capa visible animada,
 * manteniendo limpio el lienzo en diseños completamente estáticos.
 * También aloja los ajustes globales del documento (`doc.motion.speed` y `holdSeconds`).
 */
export function MotionPreviewBar({
  summary,
  status,
  timeMs,
  docMotion,
  layers,
  groups,
  selectedIds,
  activeGroupId,
  seriesCount = 0,
  disabled = false,
  onPlay,
  onPause,
  onStop,
  onSeek,
  onMotion,
  onApplyToSeries,
  onSelectLayer,
  onSelectGroup,
  onLayerStepChange,
  onGroupStepChange,
}: {
  summary: DocumentMotionSummary;
  status: MotionPlaybackState["status"];
  timeMs: number;
  docMotion?: DocumentMotion;
  layers?: readonly TimelineLayerLike[];
  groups?: readonly { id: string; name: string; layerIds: readonly string[]; motion?: GroupMotion }[];
  selectedIds?: readonly string[];
  activeGroupId?: string;
  seriesCount?: number;
  disabled?: boolean;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onSeek: (timeMs: number) => void;
  onMotion?: (next: DocumentMotion | null) => void;
  onApplyToSeries?: () => void;
  onSelectLayer?: (id: string) => void;
  onSelectGroup?: (groupId: string) => void;
  onLayerStepChange?: (id: string, step: number) => void;
  onGroupStepChange?: (groupId: string, step: number) => void;
}) {
  const currentSpeed = resolveDocumentSpeed(docMotion);
  const currentHoldSeconds = Number((resolveDocumentHoldMs(docMotion) / 1000).toFixed(1));
  // Borrador de texto y estado plegable declarados antes del retorno temprano para cumplir las reglas de Hooks.
  const [holdDraft, setHoldDraft] = useState(String(currentHoldSeconds));
  const [timelineOpen, setTimelineOpen] = useState(false);
  useEffect(() => {
    setHoldDraft(String(currentHoldSeconds));
  }, [currentHoldSeconds]);

  const tracks = useMemo(
    () => (layers ? buildMotionTimelineTracks({ layers, groups, motion: docMotion }, summary) : []),
    [layers, groups, docMotion, summary],
  );

  if (summary.totalDurationMs <= 0) return null;

  const isPlaying = status === "playing";
  const isPreviewing = status !== "idle";
  const displayTime = isPreviewing ? timeMs : summary.totalDurationMs;
  // Incluye el valor actual en el selector si el `.qroma` fue ajustado con un valor fuera de los atajos rápidos.
  const speedChoices = motionSpeedPresets.includes(currentSpeed as (typeof motionSpeedPresets)[number])
    ? [...motionSpeedPresets]
    : [...motionSpeedPresets, currentSpeed].sort((a, b) => a - b);

  /** Actualiza parcialmente `doc.motion` conservando el otro campo configurado. */
  function patchDocMotion(patch: Partial<DocumentMotion>) {
    if (!onMotion) return;
    onMotion({ ...docMotion, ...patch });
  }

  /** Confirma el borrador de pausa final al salir del campo o pulsar Enter, acotándolo al rango válido. */
  function commitHoldDraft() {
    const trimmed = holdDraft.trim();
    if (!trimmed) {
      setHoldDraft(String(currentHoldSeconds));
      return;
    }
    const raw = Number(trimmed);
    if (!Number.isFinite(raw)) {
      setHoldDraft(String(currentHoldSeconds));
      return;
    }
    const clamped = clampMotionHoldSeconds(raw);
    setHoldDraft(String(clamped));
    if (Math.abs(clamped - currentHoldSeconds) >= 1e-4) {
      patchDocMotion({ holdSeconds: clamped });
    }
  }

  return (
    <>
      {timelineOpen && tracks.length > 0 && (
        <MotionTimelineDrawer
          tracks={tracks}
          totalDurationMs={summary.totalDurationMs}
          currentTimeMs={displayTime}
          docMotion={docMotion}
          selectedIds={selectedIds}
          activeGroupId={activeGroupId}
          disabled={disabled}
          onSeek={onSeek}
          onSelectLayer={onSelectLayer}
          onSelectGroup={onSelectGroup}
          onStepChange={onLayerStepChange}
          onGroupStepChange={onGroupStepChange}
        />
      )}
      <div className="motion-preview-bar" role="region" aria-label="Vista previa de animación">
      <button
        type="button"
        className={isPlaying ? "motion-play-btn is-active" : "motion-play-btn"}
        disabled={disabled}
        onClick={isPlaying ? onPause : onPlay}
        title={isPlaying ? "Pausar vista previa" : "Reproducir animación"}
        aria-label={isPlaying ? "Pausar vista previa" : "Reproducir animación"}
      >
        {isPlaying ? <Pause size={14} /> : <Play size={14} />}
        <span>{isPlaying ? "Pausar" : "Animar"}</span>
      </button>

      {isPreviewing && (
        <button
          type="button"
          className="motion-stop-btn"
          disabled={disabled}
          onClick={onStop}
          title="Detener y volver a editar"
          aria-label="Detener y volver a editar"
        >
          <Square size={12} />
        </button>
      )}

      <input
        className="motion-scrubber"
        type="range"
        aria-label="Línea de tiempo de la animación"
        disabled={disabled}
        min={0}
        max={summary.totalDurationMs}
        step={16}
        value={Math.min(summary.totalDurationMs, Math.round(displayTime))}
        onChange={(event) => onSeek(Number(event.target.value))}
      />

      <span className="motion-time-readout">
        {formatSeconds(displayTime)} / {formatSeconds(summary.totalDurationMs)}
      </span>

      {tracks.length > 0 && (
        <button
          type="button"
          className={timelineOpen ? "motion-series-btn is-active" : "motion-series-btn"}
          disabled={disabled}
          aria-expanded={timelineOpen}
          onClick={() => setTimelineOpen((open) => !open)}
          title={timelineOpen ? "Ocultar línea de tiempo por capa" : "Mostrar línea de tiempo por capa"}
        >
          {timelineOpen ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
          <span>Línea de tiempo</span>
        </button>
      )}

      {onMotion && (
        <div className="motion-global-controls" role="group" aria-label="Ritmo global de la lámina">
          <label className="motion-global-field" title="Ritmo global de toda la lámina">
            <span>Ritmo</span>
            <select
              aria-label="Ritmo global de animación"
              disabled={disabled}
              value={String(currentSpeed)}
              onChange={(event) => patchDocMotion({ speed: clampMotionSpeed(Number(event.target.value)) })}
            >
              {speedChoices.map((preset) => (
                <option key={preset} value={String(preset)}>
                  {formatSpeed(preset)}
                </option>
              ))}
            </select>
          </label>
          {!summary.loopable && (
            <label className="motion-global-field" title="Pausa final de lectura tras terminar las entradas">
              <span>Pausa</span>
              <input
                aria-label="Pausa final en segundos"
                type="number"
                disabled={disabled}
                min={motionHoldLimits.min}
                max={motionHoldLimits.max}
                step={motionHoldLimits.step}
                value={holdDraft}
                onChange={(event) => {
                  const text = event.target.value;
                  setHoldDraft(text);
                  const trimmed = text.trim();
                  if (!trimmed) return;
                  const raw = Number(trimmed);
                  if (Number.isFinite(raw) && raw >= motionHoldLimits.min && raw <= motionHoldLimits.max) {
                    patchDocMotion({ holdSeconds: clampMotionHoldSeconds(raw) });
                  }
                }}
                onBlur={commitHoldDraft}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    commitHoldDraft();
                    event.currentTarget.blur();
                  }
                }}
              />
              <span className="motion-unit">s</span>
            </label>
          )}
          {onApplyToSeries && seriesCount > 1 && (
            <button
              type="button"
              className="motion-series-btn"
              disabled={disabled}
              onClick={onApplyToSeries}
              title={`Aplicar este ritmo y pausa a las ${seriesCount} láminas de la serie`}
            >
              A toda la serie ({seriesCount})
            </button>
          )}
        </div>
      )}
      </div>
    </>
  );
}
