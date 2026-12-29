import { Pause, Play, Square } from "lucide-react";
import type { DocumentMotionSummary } from "./layerMotion";
import type { MotionPlaybackState } from "./motionPlaybackPlan";
import "./MotionPreviewBar.css";

/** Formatea milisegundos como segundos legibles con un decimal (p. ej. `1.4 s`). */
function formatSeconds(ms: number): string {
  return `${(Math.max(0, ms) / 1000).toFixed(1)} s`;
}

/**
 * Barra compacta de vista previa de animaciones sobre el pie del área de trabajo.
 * Solo se muestra cuando el documento tiene al menos una capa visible animada,
 * manteniendo limpio el lienzo en diseños completamente estáticos.
 */
export function MotionPreviewBar({
  summary,
  status,
  timeMs,
  disabled = false,
  onPlay,
  onPause,
  onStop,
  onSeek,
}: {
  summary: DocumentMotionSummary;
  status: MotionPlaybackState["status"];
  timeMs: number;
  disabled?: boolean;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onSeek: (timeMs: number) => void;
}) {
  if (summary.animatedLayers <= 0 || summary.totalDurationMs <= 0) return null;

  const isPlaying = status === "playing";
  const isPreviewing = status !== "idle";
  const displayTime = isPreviewing ? timeMs : summary.totalDurationMs;

  return (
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
    </div>
  );
}
