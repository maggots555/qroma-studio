import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import {
  ambientAudioPresetMeta,
  ambientAudioPresets,
  encodePcmToWavBytes,
  type AmbientAudioPreset,
} from "./ambientAudioSynth";
import { pptxTransitions } from "./deckSourcePlan";
import { motionSpeedPresets } from "./documentMotion";
import type { TemplateDocument } from "./model";
import { motionSfxMeta, motionSfxModes, type MotionSfxMode } from "./motionSfxSynth";
import { compositeSlideTransition } from "./motionTransitions";
import { surface } from "./photoRender";
import { openAnimatedScene, type OpenAnimatedSceneHandle } from "./sceneMotion";
import { buildSeriesPreviewAudioPcm } from "./seriesPreviewAudio";
import {
  buildSeriesPreviewTimeline,
  planSeriesPreviewPlayback,
  resolveSeriesPreviewAt,
  type SeriesPreviewPlaybackState,
  type SeriesPreviewTransitionChoice,
} from "./seriesPreviewPlan";
import "./SeriesPreviewPlayer.css";

const transitionLabels: Record<SeriesPreviewTransitionChoice, string> = {
  auto: "Según serie",
  none: "Corte directo",
  fade: "Fundido",
  push: "Empuje lateral",
  wipe: "Barrido",
  slideUp: "Subir (Reels)",
  slideDown: "Bajar",
  zoom: "Zoom suave",
  zoomOut: "Alejar (zoomOut)",
  fadeBlack: "Fundido a negro",
};

const transitionChoices: readonly SeriesPreviewTransitionChoice[] = ["auto", ...pptxTransitions];

/** Formatea milisegundos como segundos legibles (p. ej. `12.4 s`). */
function formatSeconds(ms: number): string {
  return `${(Math.max(0, ms) / 1000).toFixed(1)} s`;
}

/**
 * Reproductor continuo de series completas dentro del diálogo de Vista previa.
 * Monta un único escenario Konva por lámina activa y compone en vivo las transiciones
 * (`fade`, `push`, `wipe`, `slideUp`, `slideDown`, `zoom`, `zoomOut`, `fadeBlack`) sobre
 * un lienzo 2D usando exactamente el mismo motor que la exportación.
 */
export function SeriesPreviewPlayer({
  slides,
}: {
  slides: readonly TemplateDocument[];
}) {
  const [transition, setTransition] = useState<SeriesPreviewTransitionChoice>("auto");
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1);
  const [audioPreset, setAudioPreset] = useState<"" | AmbientAudioPreset>("");
  const [audioSfx, setAudioSfx] = useState<MotionSfxMode>("none");
  const [playback, setPlayback] = useState<SeriesPreviewPlaybackState>({ status: "paused", timeMs: 0 });
  const [loadingSlide, setLoadingSlide] = useState(false);
  const [error, setError] = useState("");
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  const timeline = useMemo(
    () => buildSeriesPreviewTimeline(slides, { transition, speedMultiplier: speedMultiplier !== 1 ? speedMultiplier : undefined }),
    [slides, transition, speedMultiplier],
  );
  const position = useMemo(
    () => resolveSeriesPreviewAt(timeline, playback.timeMs),
    [timeline, playback.timeMs],
  );

  // Calcula dimensiones de vista previa proporcionales acotadas a 720 px para reproducción fluida a 30 fps.
  const previewSize = useMemo(() => {
    const first = slides[0];
    if (!first) return { width: 480, height: 480 };
    const longest = Math.max(first.width, first.height);
    const scale = longest > 720 ? 720 / longest : 1;
    return {
      width: Math.max(2, Math.round(first.width * scale)),
      height: Math.max(2, Math.round(first.height * scale)),
    };
  }, [slides]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeSceneRef = useRef<{ slideIndex: number; doc: TemplateDocument; handle: OpenAnimatedSceneHandle } | null>(null);
  const prevSnapshotsRef = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const incomingBufferRef = useRef<HTMLCanvasElement | null>(null);
  const loadTokenRef = useRef(0);
  const loadingSlideRef = useRef(false);
  const positionRef = useRef(position);
  positionRef.current = position;

  // Si cambia la línea de tiempo (ritmo o transición), limpia instantáneas cacheadas y acota el tiempo actual.
  useEffect(() => {
    prevSnapshotsRef.current.clear();
    setPlayback((curr) => ({
      status: curr.status,
      timeMs: Math.min(timeline.totalDurationMs, curr.timeMs),
    }));
  }, [timeline]);

  // Libera siempre el escenario Konva activo al desmontar el reproductor.
  useEffect(() => () => {
    loadTokenRef.current += 1;
    loadingSlideRef.current = false;
    activeSceneRef.current?.handle.dispose();
    activeSceneRef.current = null;
    prevSnapshotsRef.current.clear();
  }, []);

  // Bucle `requestAnimationFrame` incremental: no se desincroniza con `jumpSlide` ni pierde transiciones mientras carga Konva.
  useEffect(() => {
    if (playback.status !== "playing" || timeline.totalDurationMs <= 0) return;
    let rafId = 0;
    let lastPerf = performance.now();
    const step = (now: number) => {
      // Acota cada paso a 80 ms para evitar saltos bruscos si la pestaña pierde foco.
      const deltaMs = Math.min(80, Math.max(0, now - lastPerf));
      lastPerf = now;
      if (!loadingSlideRef.current && deltaMs > 0) {
        setPlayback((curr) => planSeriesPreviewPlayback(curr, { type: "advance", deltaMs }, timeline));
      }
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [playback.status, timeline]);

  // Renderiza el cuadro exacto para `position` reutilizando el escenario Konva de la lámina activa.
  useEffect(() => {
    const segment = timeline.segments[position.slideIndex];
    const targetCanvas = canvasRef.current;
    if (!segment || !targetCanvas) return;

    /** Dibuja el cuadro de la lámina activa sobre el lienzo visible, mezclando la transición si aplica. */
    const paintFrame = (handle: OpenAnimatedSceneHandle, pos: typeof position) => {
      const ctx = targetCanvas.getContext("2d");
      if (!ctx) return;
      const posSegment = timeline.segments[pos.slideIndex];
      const globalTimeMs = posSegment ? posSegment.startMs + pos.slideTimeMs : pos.slideTimeMs;
      const seriesProgress = timeline.totalDurationMs > 0
        ? Math.max(0, Math.min(1, globalTimeMs / timeline.totalDurationMs))
        : undefined;
      const raw = handle.renderAt(pos.slideTimeMs, pos.slideDurationMs, seriesProgress);
      const prevSnap = pos.transition ? prevSnapshotsRef.current.get(pos.slideIndex - 1) : undefined;
      if (pos.transition && prevSnap) {
        if (
          !incomingBufferRef.current ||
          incomingBufferRef.current.width !== previewSize.width ||
          incomingBufferRef.current.height !== previewSize.height
        ) {
          incomingBufferRef.current = surface(previewSize.width, previewSize.height);
        }
        const incCtx = incomingBufferRef.current.getContext("2d");
        if (incCtx) {
          incCtx.globalAlpha = 1;
          incCtx.fillStyle = "#ffffff";
          incCtx.fillRect(0, 0, previewSize.width, previewSize.height);
          incCtx.drawImage(raw, 0, 0, previewSize.width, previewSize.height);
          compositeSlideTransition(ctx, prevSnap, incomingBufferRef.current, pos.transition, previewSize.width, previewSize.height);
          return;
        }
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, previewSize.width, previewSize.height);
      ctx.drawImage(raw, 0, 0, previewSize.width, previewSize.height);
    };

    const current = activeSceneRef.current;
    if (current && current.slideIndex === segment.slideIndex && current.doc === segment.doc) {
      paintFrame(current.handle, position);
      return;
    }

    // Antes de cambiar de lámina, guarda la instantánea final de la saliente para transiciones suaves.
    if (current) {
      const prevSegment = timeline.segments[current.slideIndex];
      if (prevSegment) {
        const snap = surface(previewSize.width, previewSize.height);
        const snapCtx = snap.getContext("2d");
        if (snapCtx) {
          const prevSeriesProgress = timeline.totalDurationMs > 0
            ? Math.max(0, Math.min(1, (prevSegment.startMs + prevSegment.durationMs) / timeline.totalDurationMs))
            : undefined;
          const endRaw = current.handle.renderAt(prevSegment.durationMs, prevSegment.durationMs, prevSeriesProgress);
          snapCtx.globalAlpha = 1;
          snapCtx.fillStyle = "#ffffff";
          snapCtx.fillRect(0, 0, previewSize.width, previewSize.height);
          snapCtx.drawImage(endRaw, 0, 0, previewSize.width, previewSize.height);
          prevSnapshotsRef.current.set(current.slideIndex, snap);
        }
      }
      current.handle.dispose();
      activeSceneRef.current = null;
    }

    const token = ++loadTokenRef.current;
    loadingSlideRef.current = true;
    setLoadingSlide(true);
    setError("");
    const scale = Math.min(previewSize.width / segment.doc.width, previewSize.height / segment.doc.height);
    void openAnimatedScene(segment.doc, {
      scale,
      initialTimeMs: position.slideTimeMs,
      initialDurationMs: position.slideDurationMs,
    }).then((handle) => {
      if (loadTokenRef.current !== token) {
        handle.dispose();
        return;
      }
      activeSceneRef.current = { slideIndex: segment.slideIndex, doc: segment.doc, handle };
      loadingSlideRef.current = false;
      setLoadingSlide(false);
      paintFrame(handle, positionRef.current);
    }).catch((err: unknown) => {
      if (loadTokenRef.current !== token) return;
      loadingSlideRef.current = false;
      setLoadingSlide(false);
      setError(err instanceof Error ? err.message : "No se pudo cargar la lámina de la serie.");
    });
  }, [position, timeline, previewSize]);

  const activeSegment = timeline.segments[position.slideIndex];
  const isPlaying = playback.status === "playing";

  // Prepara la pista WAV sintetizada en memoria (música ambiental y/o micro-SFX con auto-ducking).
  useEffect(() => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    const pcm = buildSeriesPreviewAudioPcm(timeline, { audioPreset, audioSfx });
    if (!pcm) return;
    const wav = encodePcmToWavBytes(pcm);
    const url = URL.createObjectURL(new Blob([wav.buffer as ArrayBuffer], { type: "audio/wav" }));
    audioUrlRef.current = url;
    audioElRef.current = new Audio(url);
    return () => {
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current = null;
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
    };
  }, [audioPreset, audioSfx, timeline]);

  // Sincroniza reproducción, pausa y saltos de cabezal del audio con el reloj de la serie.
  // Pausa el audio mientras se carga de forma asíncrona la siguiente lámina para evitar brincos al re-sincronizar.
  useEffect(() => {
    const el = audioElRef.current;
    if (!el) return;
    const targetSec = Math.max(0, playback.timeMs / 1000);
    // Umbral ajustado (100 ms) para mantener sincronizados micro-SFX cortos tras cargas de lámina.
    if (Math.abs(el.currentTime - targetSec) > 0.1) {
      el.currentTime = targetSec;
    }
    if (isPlaying && !loadingSlide) {
      if (el.paused) void el.play().catch(() => {});
    } else if (!el.paused) {
      el.pause();
    }
  }, [isPlaying, loadingSlide, playback.timeMs, audioPreset, audioSfx, timeline]);

  return (
    <div className="series-preview-player" role="region" aria-label="Reproductor continuo de la serie">
      <div className="series-preview-meta">
        <span>
          Lámina <strong>{position.slideIndex + 1}</strong> de {timeline.segments.length}
          {activeSegment ? ` · ${activeSegment.name}` : ""}
        </span>
        {loadingSlide && <span className="series-preview-loading">Cargando lámina…</span>}
      </div>

      <div className="series-preview-stage">
        <canvas
          ref={canvasRef}
          width={previewSize.width}
          height={previewSize.height}
          className="series-preview-canvas"
          aria-label="Vista previa continua de la serie"
        />
      </div>

      {error && <p className="series-preview-error" role="alert">{error}</p>}

      <div className="series-preview-controls">
        <button
          type="button"
          className={isPlaying ? "series-preview-play is-active" : "series-preview-play"}
          onClick={() => setPlayback((curr) => planSeriesPreviewPlayback(curr, { type: isPlaying ? "pause" : "play" }, timeline))}
        >
          {isPlaying ? <Pause size={14} /> : <Play size={14} />}
          <span>{isPlaying ? "Pausar" : "Reproducir serie"}</span>
        </button>

        <button
          type="button"
          className="series-preview-reset"
          title="Volver al inicio de la serie"
          aria-label="Volver al inicio de la serie"
          onClick={() => setPlayback((curr) => planSeriesPreviewPlayback(curr, { type: "stop" }, timeline))}
        >
          <RotateCcw size={14} />
        </button>

        <input
          className="series-preview-scrubber"
          type="range"
          aria-label="Línea de tiempo de la serie"
          min={0}
          max={timeline.totalDurationMs}
          step={33}
          value={Math.min(timeline.totalDurationMs, Math.round(playback.timeMs))}
          onChange={(event) => setPlayback((curr) => planSeriesPreviewPlayback(curr, { type: "seek", timeMs: Number(event.target.value) }, timeline))}
        />

        <span className="series-preview-time">
          {formatSeconds(playback.timeMs)} / {formatSeconds(timeline.totalDurationMs)}
        </span>
      </div>

      <div className="series-preview-toolbar">
        <div className="series-preview-pills" role="group" aria-label="Saltar a lámina de la serie">
          {timeline.segments.map((seg) => (
            <button
              key={seg.slideIndex}
              type="button"
              aria-pressed={position.slideIndex === seg.slideIndex}
              title={`Ir a lámina ${seg.slideIndex + 1}: ${seg.name}`}
              onClick={() => setPlayback((curr) => planSeriesPreviewPlayback(curr, { type: "jumpSlide", slideIndex: seg.slideIndex }, timeline))}
            >
              {seg.slideIndex + 1}
            </button>
          ))}
        </div>

        <div className="series-preview-options">
          <label>
            <span>Transición</span>
            <select
              aria-label="Transición en vista previa de serie"
              value={transition}
              onChange={(event) => setTransition(event.target.value as SeriesPreviewTransitionChoice)}
            >
              {transitionChoices.map((opt) => (
                <option key={opt} value={opt}>{transitionLabels[opt]}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Ritmo</span>
            <select
              aria-label="Ritmo en vista previa de serie"
              value={String(speedMultiplier)}
              onChange={(event) => setSpeedMultiplier(Number(event.target.value))}
            >
              {motionSpeedPresets.map((preset) => (
                <option key={preset} value={String(preset)}>{preset}×</option>
              ))}
            </select>
          </label>
          <label>
            <span>Música previa</span>
            <select
              aria-label="Música en vista previa de serie"
              value={audioPreset}
              onChange={(event) => setAudioPreset(event.target.value as "" | AmbientAudioPreset)}
            >
              <option value="">Sin música</option>
              {ambientAudioPresets.map((preset) => (
                <option key={preset} value={preset}>{ambientAudioPresetMeta[preset].label}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Micro-sonidos</span>
            <select
              aria-label="Micro-sonidos en vista previa de serie"
              value={audioSfx}
              onChange={(event) => setAudioSfx(event.target.value as MotionSfxMode)}
            >
              {motionSfxModes.map((mode) => (
                <option key={mode} value={mode}>{motionSfxMeta[mode].label}</option>
              ))}
            </select>
          </label>
        </div>
      </div>
    </div>
  );
}
