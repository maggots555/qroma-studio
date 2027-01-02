import { useEffect, useMemo, useRef, useState } from "react";
import { resolveSlideDurationMs } from "./exportMotion";
import { summarizeDocumentMotion } from "./layerMotion";
import {
  planMotionPlayback,
  playbackSceneTimeMs,
  type MotionPlaybackState,
} from "./motionPlaybackPlan";
import type { TemplateDocument } from "./model";

/**
 * Hook que controla la vista previa en tiempo real (`requestAnimationFrame`) sobre el mismo
 * reloj determinista `timeMs` del lienzo Konva, respetando `doc.series.autoAdvanceSeconds`
 * para coincidir con la exportación y la vista previa de serie.
 *
 * Regresa automáticamente al estado `idle` (`sceneTimeMs = undefined`) en cuanto se edita
 * cualquier capa o grupo del documento o se abre otro, evitando editar una capa desplazada.
 */
export function useMotionPlayer(doc: TemplateDocument, blocked = false) {
  const rawSummary = useMemo(() => summarizeDocumentMotion(doc), [doc]);
  const summary = useMemo(() => {
    if (rawSummary.totalDurationMs <= 0) return rawSummary;
    const effectiveDurationMs = resolveSlideDurationMs(rawSummary, doc.series?.autoAdvanceSeconds);
    if (effectiveDurationMs === rawSummary.totalDurationMs) return rawSummary;
    return {
      ...rawSummary,
      holdMs: Math.max(0, rawSummary.holdMs + (effectiveDurationMs - rawSummary.totalDurationMs)),
      totalDurationMs: effectiveDurationMs,
    };
  }, [rawSummary, doc.series?.autoAdvanceSeconds]);
  const [state, setState] = useState<MotionPlaybackState>({ status: "idle", timeMs: 0 });
  const prevDocId = useRef(doc.id);
  const prevLayers = useRef(doc.layers);
  const prevGroups = useRef(doc.groups);

  // Al cambiar de documento o editar cualquier capa o grupo, vuelve a reposo editable de inmediato.
  useEffect(() => {
    if (prevDocId.current !== doc.id) {
      prevDocId.current = doc.id;
      prevLayers.current = doc.layers;
      prevGroups.current = doc.groups;
      setState((current) => planMotionPlayback(current, { type: "documentChanged" }, summary.totalDurationMs));
      return;
    }
    if (prevLayers.current !== doc.layers || prevGroups.current !== doc.groups) {
      prevLayers.current = doc.layers;
      prevGroups.current = doc.groups;
      setState((current) => planMotionPlayback(current, { type: "documentEdited" }, summary.totalDurationMs));
    }
  }, [doc.id, doc.layers, doc.groups, summary.totalDurationMs]);

  // Si se eliminó la última animación o se bloqueó el lienzo (p. ej. IA trabajando), regresa a reposo.
  // Si el ritmo global acortó la duración durante una vista previa pausada, acota `timeMs` al nuevo límite.
  useEffect(() => {
    if ((summary.totalDurationMs <= 0 || blocked) && state.status !== "idle") {
      setState({ status: "idle", timeMs: 0 });
      return;
    }
    if (state.status !== "idle" && state.timeMs > summary.totalDurationMs) {
      setState((current) => ({ ...current, timeMs: summary.totalDurationMs }));
    }
  }, [summary.totalDurationMs, blocked, state.status, state.timeMs]);

  // Bucle `requestAnimationFrame` solo mientras el reproductor está en reproducción activa.
  useEffect(() => {
    if (state.status !== "playing" || summary.totalDurationMs <= 0) return;
    let frameId = 0;
    const originPerf = performance.now() - state.timeMs;

    const step = (now: number) => {
      const elapsed = Math.max(0, now - originPerf);
      if (elapsed >= summary.totalDurationMs) {
        setState((current) => planMotionPlayback(current, { type: "tick", timeMs: summary.totalDurationMs }, summary.totalDurationMs));
        return;
      }
      setState((current) => planMotionPlayback(current, { type: "tick", timeMs: elapsed }, summary.totalDurationMs));
      frameId = window.requestAnimationFrame(step);
    };

    frameId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frameId);
    // Se reinicia solo al entrar o salir de `playing` o si cambia la duración total.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status, summary.totalDurationMs]);

  return {
    summary,
    status: state.status,
    timeMs: state.timeMs,
    sceneTimeMs: playbackSceneTimeMs(state),
    play: () => setState((current) => planMotionPlayback(current, { type: "play" }, summary.totalDurationMs)),
    pause: () => setState((current) => planMotionPlayback(current, { type: "pause" }, summary.totalDurationMs)),
    stop: () => setState((current) => planMotionPlayback(current, { type: "stop" }, summary.totalDurationMs)),
    seek: (timeMs: number) => setState((current) => planMotionPlayback(current, { type: "seek", timeMs }, summary.totalDurationMs)),
  };
}
