import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { resolveDocumentFeel, resolveDocumentSpeed, type DocumentMotion } from "./documentMotion";
import { motionStepLimits, motionTiming } from "./layerMotion";
import { motionFeelProfile } from "./layerMotionMath";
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
  activeGroupId,
  disabled = false,
  onSeek,
  onSelectLayer,
  onSelectGroup,
  onStepChange,
  onGroupStepChange,
}: {
  tracks: readonly MotionTimelineTrack[];
  totalDurationMs: number;
  currentTimeMs: number;
  docMotion?: DocumentMotion;
  selectedIds?: readonly string[];
  activeGroupId?: string;
  disabled?: boolean;
  onSeek: (timeMs: number) => void;
  onSelectLayer?: (id: string) => void;
  onSelectGroup?: (groupId: string) => void;
  onStepChange?: (id: string, step: number) => void;
  onGroupStepChange?: (groupId: string, step: number) => void;
}) {
  const [dragPreview, setDragPreview] = useState<{ id: string; step: number } | null>(null);
  const dragState = useRef<{
    id: string;
    isGroup: boolean;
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

  /** Selecciona la capa o el grupo correspondiente al pulsar una pista de la línea de tiempo. */
  function selectTrack(track: MotionTimelineTrack) {
    if (track.isGroup) onSelectGroup?.(track.id);
    else onSelectLayer?.(track.id);
  }

  /** Aplica el cambio de paso `step` sobre una capa o un grupo según el tipo de pista. */
  function commitTrackStep(id: string, isGroup: boolean, step: number) {
    if (isGroup) onGroupStepChange?.(id, step);
    else onStepChange?.(id, step);
  }

  /** Inicia el arrastre horizontal de una barra para reordenar su `step` con 1 solo paso de historial. */
  function beginDrag(track: MotionTimelineTrack, event: PointerEvent<HTMLDivElement>) {
    const hasHandler = track.isGroup ? Boolean(onGroupStepChange) : Boolean(onStepChange);
    if (disabled || track.locked || !hasHandler) return;
    const lane = event.currentTarget.parentElement;
    if (!lane) return;
    const laneWidth = lane.getBoundingClientRect().width;
    if (laneWidth <= 1) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragState.current = {
      id: track.id,
      isGroup: Boolean(track.isGroup),
      initialStep: track.step,
      startX: event.clientX,
      laneWidth,
      latestStep: track.step,
    };
    setDragPreview({ id: track.id, step: track.step });
    selectTrack(track);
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
      commitTrackStep(active.id, active.isGroup, active.latestStep);
    }
  }

  /** Descarta el arrastre si el sistema cancela el puntero (`onPointerCancel`) o se pulsa Escape. */
  function cancelDrag() {
    dragState.current = null;
    setDragPreview(null);
  }

  /** Permite ajustar el paso `step` de la capa o grupo desde el teclado con flechas, Inicio, Fin y Escape. */
  function handleBarKeyDown(track: MotionTimelineTrack, event: KeyboardEvent<HTMLDivElement>) {
    const hasHandler = track.isGroup ? Boolean(onGroupStepChange) : Boolean(onStepChange);
    if (disabled || track.locked || !hasHandler) return;
    if (event.key === "Escape") {
      cancelDrag();
      return;
    }
    let nextStep: number | null = null;
    if (event.key === "ArrowLeft") nextStep = Math.max(motionStepLimits.min, track.step - 1);
    else if (event.key === "ArrowRight") nextStep = Math.min(motionStepLimits.max, track.step + 1);
    else if (event.key === "Home") nextStep = motionStepLimits.min;
    else if (event.key === "End") nextStep = motionStepLimits.max;
    if (nextStep !== null) {
      event.preventDefault();
      event.stopPropagation();
      selectTrack(track);
      if (nextStep !== track.step) commitTrackStep(track.id, Boolean(track.isGroup), nextStep);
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
          const isSelected = track.isGroup ? activeGroupId === track.id : selectedSet.has(track.id);
          const isDragging = dragPreview?.id === track.id;
          const displayStep = isDragging ? dragPreview.step : track.step;
          const feelScale = motionFeelProfile(resolveDocumentFeel(docMotion)).staggerScale;
          const stepShiftMs = isDragging
            ? (displayStep - track.step) * ((motionTiming.staggerMs * feelScale) / resolveDocumentSpeed(docMotion))
            : 0;
          const delayMs = Math.max(0, Math.min(safeTotal, track.delayMs + stepShiftMs));
          const entranceDurMs = Math.max(0, track.entranceEndMs - track.delayMs);
          const entranceEndMs = Math.min(safeTotal, delayMs + entranceDurMs);
          const exitStartMs = track.exitStartMs;
          const exitEndMs = track.exitEndMs;

          const hasEntrance = entranceDurMs > 0;
          const hasStepHandler = track.isGroup ? Boolean(onGroupStepChange) : Boolean(onStepChange);
          const canDragStep = !disabled && !track.locked && hasStepHandler && (hasEntrance || track.hasContinuous);
          // Acota el inicio visual a `96 %` para que barras al borde derecho no queden recortadas por `overflow: hidden`.
          const startPct = Math.min(96, (delayMs / safeTotal) * 100);
          const entranceWidthPct = hasEntrance
            ? Math.max(4, Math.min(100 - startPct, ((entranceEndMs - delayMs) / safeTotal) * 100))
            : 0;
          const holdEndMs = exitStartMs !== null ? exitStartMs : safeTotal;
          const holdLeftPct = (entranceEndMs / safeTotal) * 100;
          const holdWidthPct = Math.max(0, ((holdEndMs - entranceEndMs) / safeTotal) * 100);
          const exitLeftPct = exitStartMs !== null ? (exitStartMs / safeTotal) * 100 : 0;
          const exitWidthPct = exitStartMs !== null && exitEndMs !== null
            ? Math.max(4, ((exitEndMs - exitStartMs) / safeTotal) * 100)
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
                onClick={() => selectTrack(track)}
                title={`${track.name} · Paso ${displayStep} (${track.tags.join(", ")})`}
              >
                <span className="motion-timeline-step-pill">P{displayStep}</span>
                <span className="motion-timeline-layer-title">{track.name}</span>
              </button>

              <div className="motion-timeline-lane" onClick={handleRulerClick}>
                {holdWidthPct > 0.5 && (
                  <div
                    className={[
                      "motion-bar-hold",
                      track.hasContinuous ? "is-continuous" : "",
                      !hasEntrance && isDragging ? "is-dragging" : "",
                      !hasEntrance && !canDragStep ? "is-locked" : "",
                    ].filter(Boolean).join(" ")}
                    style={{ left: `${holdLeftPct}%`, width: `${holdWidthPct}%` }}
                    {...(!hasEntrance && canDragStep ? {
                      role: "slider",
                      tabIndex: 0,
                      "aria-label": `Paso de ${track.name}`,
                      "aria-valuemin": motionStepLimits.min,
                      "aria-valuemax": motionStepLimits.max,
                      "aria-valuenow": displayStep,
                      onClick: (e) => e.stopPropagation(),
                      onPointerDown: (e) => beginDrag(track, e),
                      onPointerMove: moveDrag,
                      onPointerUp: endDrag,
                      onPointerCancel: cancelDrag,
                      onKeyDown: (e) => handleBarKeyDown(track, e),
                    } : {})}
                  >
                    {!hasEntrance && track.hasContinuous && (
                      <span className="motion-bar-tag">{track.tags[0] ?? "idle"}</span>
                    )}
                  </div>
                )}
                {hasEntrance && (
                  <div
                    className={[
                      "motion-bar-entrance",
                      isDragging ? "is-dragging" : "",
                      !canDragStep ? "is-locked" : "",
                    ].filter(Boolean).join(" ")}
                    style={{ left: `${startPct}%`, width: `${entranceWidthPct}%` }}
                    role={canDragStep ? "slider" : undefined}
                    tabIndex={canDragStep ? 0 : undefined}
                    aria-label={canDragStep ? `Paso de ${track.name}` : undefined}
                    aria-valuemin={canDragStep ? motionStepLimits.min : undefined}
                    aria-valuemax={canDragStep ? motionStepLimits.max : undefined}
                    aria-valuenow={canDragStep ? displayStep : undefined}
                    title={track.locked ? "Capa bloqueada" : `Arrastra o usa flechas ←/→ para cambiar el paso (actual: P${displayStep})`}
                    onClick={(e) => e.stopPropagation()}
                    onPointerDown={(e) => beginDrag(track, e)}
                    onPointerMove={moveDrag}
                    onPointerUp={endDrag}
                    onPointerCancel={cancelDrag}
                    onKeyDown={(e) => handleBarKeyDown(track, e)}
                  >
                    <span className="motion-bar-tag">{track.tags[0] ?? "motion"}</span>
                  </div>
                )}
                {exitWidthPct > 0 && (
                  <div
                    className="motion-bar-exit"
                    style={{ left: `${exitLeftPct}%`, width: `${exitWidthPct}%` }}
                  >
                    {!hasEntrance && !track.hasContinuous && (
                      <span className="motion-bar-tag">{track.tags[0] ?? "exit"}</span>
                    )}
                  </div>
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
