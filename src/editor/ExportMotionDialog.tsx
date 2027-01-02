import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Film } from "lucide-react";
import type { MotionAudioInput } from "./audioTrack";
import { pptxAutoAdvanceLimits, type PptxTransition } from "./deckSourcePlan";
import { Dialog } from "./Dialogs";
import { motionSpeedPresets } from "./documentMotion";
import { ExportAudioControls } from "./ExportAudioControls";
import { moveSlideOrder } from "./exportDeck";
import {
  assessMotionExportWeight,
  motionExportFormatMeta,
  motionExportFormats,
  motionExportQuickPresets,
  planMotionExportTimeline,
  resolveQuickExportPreset,
  type MotionExportFormat,
  type MotionExportQuickPreset,
} from "./exportMotion";
import { downloadMotionExport, hasWebCodecsSupport, probeMp4Support } from "./exportMotionBrowser";
import {
  combinedPerSlideWeightPlan, downloadSeriesMotionBothZip, downloadSeriesMotionClipsZip,
  motionDeliveryActionLabel, planBothMotionSummary, planPerSlideMotionSummary, type SeriesMotionDeliveryMode,
} from "./exportMotionClips";
import { ExportMotionSlides, type MotionExportScope } from "./ExportMotionSlides";
import { documentHasMotion, summarizeDocumentMotion } from "./layerMotion";
import type { TemplateDocument } from "./model";
import { motionVideoQualities, motionVideoQualityMeta, type MotionVideoQuality } from "./motionVideoQuality";
import type { SlidePptxTimingOverride } from "./slidePptxTiming";
import "./ExportMotionDialog.css";

/**
 * Diálogo modal para exportar una lámina animada o una serie completa como video MP4, WebM o GIF
 * 100 % en el navegador. Permite elegir formato, fluidez (FPS), resolución, transiciones entre
 * láminas y pausa por lámina, mostrando progreso cuadro a cuadro y permitiendo cancelar.
 */
export function ExportMotionDialog({
  doc,
  slides: initialSlides,
  title: initialTitle,
  onClose,
}: {
  doc: TemplateDocument;
  slides?: readonly TemplateDocument[];
  title?: string;
  onClose: () => void;
}) {
  const allSlides = initialSlides && initialSlides.length ? initialSlides : [doc];
  const isSeries = allSlides.length > 1;
  const currentHasMotion = documentHasMotion(doc);

  const webmSupported = hasWebCodecsSupport();
  const [mp4Supported, setMp4Supported] = useState<boolean>(webmSupported);
  const [scope, setScope] = useState<MotionExportScope>(isSeries ? "series" : "single");
  const [delivery, setDelivery] = useState<SeriesMotionDeliveryMode>("single");
  const [title, setTitle] = useState((initialTitle ?? doc.series?.name ?? doc.name).trim() || "Animacion");
  const [format, setFormat] = useState<MotionExportFormat>(webmSupported ? "mp4" : "gif");
  const [fps, setFps] = useState<number>(motionExportFormatMeta[webmSupported ? "mp4" : "gif"].defaultFps);
  const [maxDimension, setMaxDimension] = useState<number>(
    motionExportFormatMeta[webmSupported ? "mp4" : "gif"].defaultMaxDimension,
  );
  const userPickedFormatRef = useRef(false);

  // Confirma soporte real de H.264 al abrir; si el navegador solo soporta WebM, cae limpiamente a WebM.
  useEffect(() => {
    let active = true;
    void probeMp4Support().then((ok) => {
      if (!active) return;
      setMp4Supported(ok);
      if (!ok && !userPickedFormatRef.current) {
        const fallback: MotionExportFormat = webmSupported ? "webm" : "gif";
        setFormat(fallback);
        setFps(motionExportFormatMeta[fallback].defaultFps);
        setMaxDimension(motionExportFormatMeta[fallback].defaultMaxDimension);
      }
    });
    return () => {
      active = false;
    };
  }, [webmSupported]);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1);
  const [videoQuality, setVideoQuality] = useState<MotionVideoQuality>("estandar");
  const [audio, setAudio] = useState<MotionAudioInput | null>(null);
  const [audioEncodingSupported, setAudioEncodingSupported] = useState(true);
  const [transition, setTransition] = useState<PptxTransition>("fade");
  const [autoAdvanceInput, setAutoAdvanceInput] = useState("");
  const [orderedIds, setOrderedIds] = useState<string[]>(() => allSlides.map((item) => item.id));
  const [included, setIncluded] = useState<Set<string>>(() => new Set(allSlides.map((item) => item.id)));
  const [slideOverrides, setSlideOverrides] = useState<Record<string, SlidePptxTimingOverride>>({});
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; stage: string } | null>(null);
  const [error, setError] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  // Si el diálogo se desmonta durante una captura, cancela de inmediato para liberar Konva y VideoEncoder.
  useEffect(() => () => {
    abortRef.current?.abort();
  }, []);

  const slidesById = useMemo(() => new Map(allSlides.map((item) => [item.id, item])), [allSlides]);
  const orderedSlides = useMemo(
    () => orderedIds.map((id) => slidesById.get(id)).filter((item): item is TemplateDocument => Boolean(item)),
    [orderedIds, slidesById],
  );
  const activeDocs = useMemo(
    () => (isSeries && scope === "series" ? orderedSlides.filter((item) => included.has(item.id)) : [doc]),
    [isSeries, scope, orderedSlides, included, doc],
  );

  // Valida la pausa global opcional sin bloquear la escritura de decimales como "1.5" (hasta 30 s, en paridad con CLI/MCP).
  const parsedAutoAdvance = useMemo(() => {
    const trimmed = autoAdvanceInput.trim();
    if (!trimmed) return { value: undefined, error: "" };
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < pptxAutoAdvanceLimits.min || num > 30) {
      return { value: undefined, error: `La pausa por lámina debe estar entre ${pptxAutoAdvanceLimits.min} y 30 segundos.` };
    }
    return { value: num, error: "" };
  }, [autoAdvanceInput]);

  // Calcula el plan exacto en vivo para mostrar duración, cuadros y detectar a tiempo el tope de GIF.
  const planPreview = useMemo(() => {
    if (parsedAutoAdvance.error) return { plan: null, perSlideSummary: null, error: parsedAutoAdvance.error };
    const exportingSeries = isSeries && scope === "series";
    try {
      const opts = {
        format, fps, maxDimension,
        transition: exportingSeries ? transition : "none",
        autoAdvanceSeconds: exportingSeries ? parsedAutoAdvance.value : undefined,
        slideOverrides: exportingSeries ? slideOverrides : undefined,
        speedMultiplier: speedMultiplier !== 1 ? speedMultiplier : undefined,
      };
      if (exportingSeries && delivery === "perSlide") {
        const perSlideSummary = planPerSlideMotionSummary(activeDocs, opts);
        return { plan: perSlideSummary.clipPlans[0] ?? null, perSlideSummary, error: "" };
      }
      if (exportingSeries && delivery === "both") {
        const { fullPlan, perSlideSummary } = planBothMotionSummary(activeDocs, opts);
        return { plan: fullPlan, perSlideSummary, error: "" };
      }
      return { plan: planMotionExportTimeline(activeDocs, opts), perSlideSummary: null, error: "" };
    } catch (err) {
      return { plan: null, perSlideSummary: null, error: err instanceof Error ? err.message : "No se puede planificar la animación." };
    }
  }, [activeDocs, format, fps, maxDimension, speedMultiplier, isSeries, scope, delivery, transition, parsedAutoAdvance, slideOverrides]);

  const meta = motionExportFormatMeta[format];
  const animatedSlideCount = useMemo(
    () => activeDocs.filter((item) => summarizeDocumentMotion(item).totalDurationMs > 0).length,
    [activeDocs],
  );

  /** Aplica un atajo rápido (Reels / WhatsApp / GIF) respetando el soporte real del navegador. */
  function applyQuickPreset(preset: MotionExportQuickPreset) {
    if (busy) return;
    userPickedFormatRef.current = true;
    const resolved = resolveQuickExportPreset(preset, { mp4Supported, webmSupported });
    setFormat(resolved.format);
    setFps(resolved.fps);
    setMaxDimension(resolved.maxDimension);
    if (resolved.format !== "gif") setVideoQuality(resolved.videoQuality ?? "estandar");
    setError("");
  }

  /** Cambia de formato ajustando FPS y resolución recomendados para ese formato. */
  function selectFormat(next: MotionExportFormat) {
    if (busy) return;
    userPickedFormatRef.current = true;
    setFormat(next);
    setFps(motionExportFormatMeta[next].defaultFps);
    setMaxDimension(motionExportFormatMeta[next].defaultMaxDimension);
    setError("");
  }

  /** Activa o desactiva una lámina dentro de la serie animada. */
  function toggleSlide(id: string) {
    setError("");
    setIncluded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  /** Desplaza una lámina una posición arriba o abajo dentro del video de la serie. */
  function moveSlide(index: number, delta: -1 | 1) {
    if (busy) return;
    setOrderedIds((current) => moveSlideOrder(current, index, delta));
  }

  /** Actualiza o retira la sobrescritura de transición/pausa de una lámina concreta. */
  function updateSlideOverride(id: string, next: SlidePptxTimingOverride | undefined) {
    setSlideOverrides((current) => {
      const copy = { ...current };
      if (next) copy[id] = next;
      else delete copy[id];
      return copy;
    });
  }

  /** Inicia la captura cuadro a cuadro y descarga el archivo resultante. */
  async function handleExport() {
    if (busy || !planPreview.plan) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError("");
    setProgress({
      done: 0,
      total: planPreview.perSlideSummary?.totalFrames ?? planPreview.plan.frames.length,
      stage: "Preparando lienzo",
    });
    try {
      const exportingSeries = isSeries && scope === "series";
      const exportOpts = {
        format,
        title: exportingSeries ? (title.trim() || initialTitle || "Serie") : doc.name,
        fps, maxDimension,
        videoQuality: format !== "gif" ? videoQuality : undefined,
        transition: exportingSeries ? transition : "none",
        autoAdvanceSeconds: exportingSeries ? parsedAutoAdvance.value : undefined,
        slideOverrides: exportingSeries ? slideOverrides : undefined,
        speedMultiplier: speedMultiplier !== 1 ? speedMultiplier : undefined,
        audio: format !== "gif" && audio && audioEncodingSupported ? audio : undefined,
        signal: controller.signal,
        onProgress: (done: number, total: number, stage: string) => setProgress({ done, total, stage }),
      };
      if (exportingSeries && delivery === "both") await downloadSeriesMotionBothZip(activeDocs, exportOpts);
      else if (exportingSeries && delivery === "perSlide") await downloadSeriesMotionClipsZip(activeDocs, exportOpts);
      else await downloadMotionExport(activeDocs, exportOpts);
      onClose();
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof Error ? err.message : `No se pudo generar el archivo ${meta.label}.`);
      }
      setProgress(null);
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  }

  /** Cancela la exportación en curso o cierra el diálogo si está inactivo. */
  function handleClose() {
    if (busy) {
      abortRef.current?.abort();
      return;
    }
    onClose();
  }

  const pct = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;
  const visibleError = error || planPreview.error;

  return (
    <Dialog
      title={isSeries && scope === "series" ? "Exportar serie animada" : "Exportar animación"}
      titleVisual={<Film size={18} aria-hidden="true" />}
      wide={isSeries && scope === "series"}
      onClose={handleClose}
    >
      <div className="export-motion-dialog">
        {isSeries && (
          <ExportMotionSlides
            scope={scope}
            delivery={delivery}
            currentHasMotion={currentHasMotion}
            title={title}
            transition={transition}
            autoAdvanceInput={autoAdvanceInput}
            orderedSlides={orderedSlides}
            included={included}
            slideOverrides={slideOverrides}
            busy={busy}
            onScopeChange={(next) => { setScope(next); setError(""); }}
            onDeliveryChange={(next) => { setDelivery(next); setError(""); }}
            onTitleChange={setTitle}
            onTransitionChange={setTransition}
            onAutoAdvanceChange={setAutoAdvanceInput}
            onToggleSlide={toggleSlide}
            onMoveSlide={moveSlide}
            onSlideOverrideChange={updateSlideOverride}
          />
        )}

        <div className="export-motion-row">
          <span className="export-motion-label">Atajos rápidos</span>
          <div className="segments" role="group" aria-label="Atajos rápidos de exportación">
            {motionExportQuickPresets.map((preset) => {
              const resolved = resolveQuickExportPreset(preset, { mp4Supported, webmSupported });
              const targetQuality = resolved.videoQuality ?? "estandar";
              const qualityMatches = resolved.format === "gif" || videoQuality === targetQuality;
              const active = format === resolved.format && fps === resolved.fps && maxDimension === resolved.maxDimension && qualityMatches;
              const resolvedHint = `${motionExportFormatMeta[resolved.format].label} ${resolved.fps} fps · ${resolved.maxDimension} px${resolved.format !== "gif" ? ` · ${motionVideoQualityMeta[targetQuality].label.toLowerCase()}` : ""}`;
              return (
                <button key={preset.id} type="button" aria-pressed={active} disabled={busy} title={resolvedHint} onClick={() => applyQuickPreset(preset)}>
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="export-motion-row">
          <span className="export-motion-label">Formato</span>
          <div className="segments" role="group" aria-label="Formato de animación">
            {motionExportFormats.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={format === option}
                disabled={busy}
                onClick={() => selectFormat(option)}
              >
                {motionExportFormatMeta[option].label}
              </button>
            ))}
          </div>
        </div>

        <div className="export-motion-row">
          <span className="export-motion-label">Fluidez (FPS)</span>
          <div className="segments" role="group" aria-label="Cuadros por segundo">
            {meta.fpsOptions.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={fps === option}
                disabled={busy}
                onClick={() => setFps(option)}
              >
                {option} fps
              </button>
            ))}
          </div>
        </div>

        <div className="export-motion-row">
          <span className="export-motion-label">Lado máximo</span>
          <div className="segments" role="group" aria-label="Resolución de animación">
            {meta.maxDimensionOptions.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={maxDimension === option}
                disabled={busy}
                onClick={() => setMaxDimension(option)}
              >
                {option} px
              </button>
            ))}
          </div>
        </div>

        <div className="export-motion-row">
          <span className="export-motion-label">Ritmo</span>
          <div className="segments" role="group" aria-label="Multiplicador de ritmo al exportar">
            {motionSpeedPresets.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={speedMultiplier === option}
                disabled={busy}
                onClick={() => setSpeedMultiplier(option)}
              >
                {option === 1 ? "1×" : `${option}×`}
              </button>
            ))}
          </div>
        </div>

        {(format === "mp4" || format === "webm") && (
          <div className="export-motion-row">
            <span className="export-motion-label">Calidad</span>
            <div className="segments" role="group" aria-label="Calidad y peso del video">
              {motionVideoQualities.map((option) => (
                <button key={option} type="button" aria-pressed={videoQuality === option} disabled={busy} title={motionVideoQualityMeta[option].hint} onClick={() => setVideoQuality(option)}>
                  {motionVideoQualityMeta[option].label}
                </button>
              ))}
            </div>
          </div>
        )}

        {(format === "mp4" || format === "webm") && (
          <ExportAudioControls
            format={format}
            value={audio}
            disabled={busy}
            onChange={setAudio}
            onSupportChange={setAudioEncodingSupported}
          />
        )}

        {planPreview.plan && (() => {
          const weightTarget = planPreview.perSlideSummary
            ? combinedPerSlideWeightPlan(planPreview.plan, planPreview.perSlideSummary)
            : planPreview.plan;
          const weight = assessMotionExportWeight(weightTarget, Boolean(audio && audioEncodingSupported), videoQuality);
          const firstSlide = planPreview.plan.slides[0];
          const singleSlideLabel = (firstSlide?.animatedLayers ?? 0) > 0
            ? `${firstSlide?.animatedLayers} ${firstSlide?.animatedLayers === 1 ? "capa animada" : "capas animadas"}.`
            : (firstSlide?.animatedGroups ?? 0) > 0
              ? `${firstSlide?.animatedGroups} ${firstSlide?.animatedGroups === 1 ? "grupo animado" : "grupos animados"}.`
              : "fondo vivo.";
          return (
            <>
              <p className="export-motion-summary">
                Salida: <strong>{planPreview.plan.width} × {planPreview.plan.height} px</strong> ·{" "}
                <strong>{((planPreview.perSlideSummary?.totalDurationMs ?? planPreview.plan.totalDurationMs) / 1000).toFixed(1)} s</strong>{" "}
                ({planPreview.perSlideSummary?.totalFrames ?? planPreview.plan.frames.length} cuadros) ·{" "}
                {planPreview.perSlideSummary
                  ? delivery === "both"
                    ? `video completo + ${planPreview.perSlideSummary.clipCount} clips en ZIP.`
                    : `${planPreview.perSlideSummary.clipCount} clips independientes en ZIP.`
                  : planPreview.plan.slideCount > 1
                    ? `${planPreview.plan.slideCount} láminas (${animatedSlideCount} con animación).`
                    : singleSlideLabel}
              </p>
              {weight.isLongClip && (
                <div className="export-motion-advisory" role="status">
                  <span>
                    Video largo (~{weight.estimatedMb} MB). Puede tardar un par de minutos en renderizarse.
                  </span>
                  {weight.canSuggest24Fps && (
                    <button
                      type="button"
                      className="export-motion-inline-btn"
                      disabled={busy}
                      onClick={() => setFps(24)}
                    >
                      Usar 24 fps ({weight.framesAt24Fps} cuadros)
                    </button>
                  )}
                </div>
              )}
            </>
          );
        })()}

        {!webmSupported && (format === "webm" || format === "mp4") && (
          <p className="export-motion-note">
            Este navegador no expone WebCodecs para video. Te recomendamos elegir <strong>GIF</strong>.
          </p>
        )}

        {webmSupported && !mp4Supported && format === "mp4" && (
          <p className="export-motion-note">
            Este navegador no incluye codificador H.264 para MP4. Te recomendamos elegir <strong>WebM</strong> o <strong>GIF</strong>.
          </p>
        )}

        {progress && (
          <div className="export-motion-progress" aria-live="polite">
            <div className="export-motion-progress-text">
              <span>{progress.stage}…</span>
              <span>{pct} %</span>
            </div>
            <div className="export-motion-progress-track">
              <div className="export-motion-progress-fill" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}

        {visibleError && (
          <div className="export-motion-error-row" role="alert">
            <p className="export-motion-error">{visibleError}</p>
            {format === "gif" && (mp4Supported || webmSupported) && /máximo de \d+ cuadros para GIF/i.test(visibleError) && (
              <button
                type="button"
                className="export-motion-inline-btn"
                disabled={busy}
                onClick={() => selectFormat(mp4Supported ? "mp4" : "webm")}
              >
                Cambiar a {mp4Supported ? "MP4" : "WebM"}
              </button>
            )}
          </div>
        )}

        <div className="dialog-actions">
          <button type="button" onClick={handleClose}>
            {busy ? "Cancelar exportación" : "Cerrar"}
          </button>
          <button type="button" className="primary" disabled={busy || !planPreview.plan} onClick={() => void handleExport()}>
            <Download size={15} />
            {motionDeliveryActionLabel(isSeries && scope === "series", delivery, meta.label, busy)}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
