import { useRef, useState, type PointerEvent } from "react";
import { resolveDocumentSpeed, type DocumentMotion } from "./documentMotion";
import { motionTiming } from "./layerMotion";
import { stepFromTimelineDrag, type MotionTimelineTrack } from "./motionTimelinePlan";
import "./MotionTimelineDrawer.css";

/** Formatea milisegundos como segundos compactos para la regla superior (`0 s`, `1.5 s`). */
function formatTick(ms: number): string {
  const sec = Math.max(0, ms) / 1000;
  return `${Number(sec.toFixed(1))} s`;
}

/**
 * Mini línea de tiempo visual plegable por capa encima de `MotionPreviewBar`.
 * Muestra Entrada/Revelado, Permanencia/Idle y Salida de cada capa animada sincronizadas con
 * el cabezal actual; permite seleccionar capas y arrastrar una barra para ajustar su `step`.
 */
export function MotionTimelineDrawer({
  tracks,
  totalDurationMs,
  currentTimeMs,
  docMotion,
  selectedIds = [],
  disabled = false,
  onSeek,
  onSelectLayer,
  onStepChange,
}: {
  tracks: readonly MotionTimelineTrack[];
  totalDurationMs: number;
  currentTimeMs: number;
  docMotion?: DocumentMotion;
  selectedIds?: readonly string[];
  disabled?: boolean;
  onSeek: (timeMs: number) => void;
  onSelectLayer?: (id: string) => void;
  onStepChange?: (id: string, step: number) => void;
}) {
  const [dragPreview, setDragPreview] = useState<{ id: string; step: number } | null>(null);
  const dragState = useRef<{
    id: string;
    initialStep: number;
    startX: number;
    laneWidth: number;
    latestStep: number;
  } | null>(null);

  if (tracks.length === 0 || totalDurationMs <= 0) return null;

  const safeTotal = Math.max(1, totalDurationMs);
  const headPct = Math.max(0, Math.min(100, (currentTimeMs / safeTotal) * 100));
  const selectedSet = new Set(selectedIds);

  // Construye 5 marcas legibles en la regla superior (0 %, 25 %, 50 %, 75 %, 100 %).
  const rulerTicks = [0, 0.25, 0.5, 0.75, 1].map((frac) => ({
    pct: frac * 100,
    label: formatTick(safeTotal * frac),
  }));

  /** Permite hacer clic en la regla superior para mover el cabezal al instante exacto. */
  function handleRulerClick(event: React.MouseEvent<HTMLDivElement>) {
    if (disabled) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const frac = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    onSeek(Math.round(frac * safeTotal));
  }

  /** Inicia el arrastre horizontal de una barra para reordenar su `step` con 1 solo paso de historial. */
  function beginDrag(track: MotionTimelineTrack, event: PointerEvent<HTMLDivElement>) {
    if (disabled || track.locked || !onStepChange) return;
    const lane = event.currentTarget.parentElement;
    if (!lane) return;
    const laneWidth = lane.getBoundingClientRect().width;
    if (laneWidth <= 1) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragState.current = {
      id: track.id,
      initialStep: track.step,
      startX: event.clientX,
      laneWidth,
      latestStep: track.step,
    };
    setDragPreview({ id: track.id, step: track.step });
    onSelectLayer?.(track.id);
  }

  /** Actualiza la vista previa local del paso mientras la persona arrastra la barra. */
  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const active = dragState.current;
    if (!active) return;
    const nextStep = stepFromTimelineDrag(
      active.initialStep,
      event.clientX - active.startX,
      active.laneWidth,
      safeTotal,
      docMotion,
    );
    if (nextStep !== active.latestStep) {
      active.latestStep = nextStep;
      setDragPreview({ id: active.id, step: nextStep });
    }
  }

  /** Confirma el nuevo `step` al soltar el puntero (un solo cambio reversible con Deshacer). */
  function endDrag() {
    const active = dragState.current;
    dragState.current = null;
    setDragPreview(null);
    if (active && active.latestStep !== active.initialStep) {
      onStepChange?.(active.id, active.latestStep);
    }
  }

  return (
    <div className="motion-timeline-drawer" role="region" aria-label="Línea de tiempo por capa">
      <div className="motion-timeline-header">
        <span className="motion-timeline-col-label">Capas animadas ({tracks.length})</span>
        <div
          className="motion-timeline-ruler"
          onClick={handleRulerClick}
          title="Haz clic para mover el cabezal de reproducción"
        >
          {rulerTicks.map((tick) => (
            <span key={tick.pct} className="motion-timeline-tick" style={{ left: `${tick.pct}%` }}>
              {tick.label}
            </span>
          ))}
        </div>
      </div>

      <div className="motion-timeline-rows">
        {tracks.map((track) => {
          const isSelected = selectedSet.has(track.id);
          const isDragging = dragPreview?.id === track.id;
          const displayStep = isDragging ? dragPreview.step : track.step;
          const stepShiftMs = isDragging
            ? (displayStep - track.step) * (motionTiming.staggerMs / resolveDocumentSpeed(docMotion))
            : 0;
          const delayMs = Math.max(0, Math.min(safeTotal, track.delayMs + stepShiftMs));
          const entranceDurMs = Math.max(0, track.entranceEndMs - track.delayMs);
          const entranceEndMs = Math.min(safeTotal, delayMs + entranceDurMs);
          const exitStartMs = track.exitStartMs;
          const exitEndMs = track.exitEndMs;

          const startPct = (delayMs / safeTotal) * 100;
          const entranceWidthPct = Math.max(1.5, ((entranceEndMs - delayMs) / safeTotal) * 100);
          const holdEndMs = exitStartMs !== null ? exitStartMs : safeTotal;
          const holdLeftPct = (entranceEndMs / safeTotal) * 100;
          const holdWidthPct = Math.max(0, ((holdEndMs - entranceEndMs) / safeTotal) * 100);
          const exitLeftPct = exitStartMs !== null ? (exitStartMs / safeTotal) * 100 : 0;
          const exitWidthPct = exitStartMs !== null && exitEndMs !== null
            ? Math.max(1.5, ((exitEndMs - exitStartMs) / safeTotal) * 100)
            : 0;

          return (
            <div
              key={track.id}
              className={isSelected ? "motion-timeline-row is-selected" : "motion-timeline-row"}
            >
              <button
                type="button"
                className="motion-timeline-name"
                disabled={disabled}
                onClick={() => onSelectLayer?.(track.id)}
                title={`${track.name} · Paso ${displayStep} (${track.tags.join(", ")})`}
              >
                <span className="motion-timeline-step-pill">P{displayStep}</span>
                <span className="motion-timeline-layer-title">{track.name}</span>
              </button>

              <div className="motion-timeline-lane" onClick={handleRulerClick}>
                {holdWidthPct > 0.5 && (
                  <div
                    className={track.hasContinuous ? "motion-bar-hold is-continuous" : "motion-bar-hold"}
                    style={{ left: `${holdLeftPct}%`, width: `${holdWidthPct}%` }}
                  />
                )}
                <div
                  className={isDragging ? "motion-bar-entrance is-dragging" : "motion-bar-entrance"}
                  style={{ left: `${startPct}%`, width: `${entranceWidthPct}%` }}
                  title={track.locked ? "Capa bloqueada" : `Arrastra para cambiar el paso (actual: P${displayStep})`}
                  onClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => beginDrag(track, e)}
                  onPointerMove={moveDrag}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                >
                  <span className="motion-bar-tag">{track.tags[0] ?? "motion"}</span>
                </div>
                {exitWidthPct > 0 && (
                  <div
                    className="motion-bar-exit"
                    style={{ left: `${exitLeftPct}%`, width: `${exitWidthPct}%` }}
                  />
                )}
                <div className="motion-timeline-head" style={{ left: `${headPct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
