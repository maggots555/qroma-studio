import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Film } from "lucide-react";
import { Dialog } from "./Dialogs";
import {
  motionExportFormatMeta,
  motionExportFormats,
  planMotionExportDimensions,
  type MotionExportFormat,
} from "./exportMotion";
import { downloadMotionExport, hasWebCodecsSupport } from "./exportMotionBrowser";
import { summarizeDocumentMotion } from "./layerMotion";
import type { TemplateDocument } from "./model";
import "./ExportMotionDialog.css";

/**
 * Diálogo modal para exportar un diseño animado como video WebM o GIF animado 100 % en el navegador.
 * Permite elegir formato, fluidez (FPS) y resolución máxima, mostrando el progreso cuadro a cuadro
 * y permitiendo cancelar en cualquier momento.
 */
export function ExportMotionDialog({
  doc,
  onClose,
}: {
  doc: TemplateDocument;
  onClose: () => void;
}) {
  const webmSupported = hasWebCodecsSupport();
  const [format, setFormat] = useState<MotionExportFormat>(webmSupported ? "webm" : "gif");
  const [fps, setFps] = useState<number>(motionExportFormatMeta[webmSupported ? "webm" : "gif"].defaultFps);
  const [maxDimension, setMaxDimension] = useState<number>(
    motionExportFormatMeta[webmSupported ? "webm" : "gif"].defaultMaxDimension,
  );
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; stage: string } | null>(null);
  const [error, setError] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  // Si el diálogo se desmonta durante una captura, cancela de inmediato para liberar Konva y VideoEncoder.
  useEffect(() => () => {
    abortRef.current?.abort();
  }, []);

  const summary = useMemo(() => summarizeDocumentMotion(doc), [doc]);
  const meta = motionExportFormatMeta[format];
  const dimensions = useMemo(
    () => planMotionExportDimensions(doc.width, doc.height, format, maxDimension),
    [doc.width, doc.height, format, maxDimension],
  );
  const estimatedFrames = Math.max(1, Math.round((summary.totalDurationMs / 1000) * fps));

  /** Cambia de formato ajustando FPS y resolución recomendados para ese formato. */
  function selectFormat(next: MotionExportFormat) {
    if (busy) return;
    setFormat(next);
    setFps(motionExportFormatMeta[next].defaultFps);
    setMaxDimension(motionExportFormatMeta[next].defaultMaxDimension);
    setError("");
  }

  /** Inicia la captura cuadro a cuadro y descarga el archivo resultante. */
  async function handleExport() {
    if (busy) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError("");
    setProgress({ done: 0, total: estimatedFrames, stage: "Preparando lienzo" });
    try {
      await downloadMotionExport(doc, {
        format,
        fps,
        maxDimension,
        signal: controller.signal,
        onProgress: (done, total, stage) => setProgress({ done, total, stage }),
      });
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

  return (
    <Dialog
      title="Exportar animación"
      titleVisual={<Film size={18} aria-hidden="true" />}
      onClose={handleClose}
    >
      <div className="export-motion-dialog">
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

        <p className="export-motion-summary">
          Salida: <strong>{dimensions.width} × {dimensions.height} px</strong> ·{" "}
          <strong>{(summary.totalDurationMs / 1000).toFixed(1)} s</strong> ({estimatedFrames} cuadros) ·{" "}
          {summary.animatedLayers} {summary.animatedLayers === 1 ? "capa animada" : "capas animadas"}.
        </p>

        {!webmSupported && format === "webm" && (
          <p className="export-motion-note">
            Este navegador no expone WebCodecs para WebM. Te recomendamos elegir <strong>GIF</strong>.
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

        {error && <p className="export-motion-error" role="alert">{error}</p>}

        <div className="dialog-actions">
          <button type="button" onClick={handleClose}>
            {busy ? "Cancelar exportación" : "Cerrar"}
          </button>
          <button
            type="button"
            className="primary"
            disabled={busy || summary.animatedLayers === 0}
            onClick={() => void handleExport()}
          >
            <Download size={15} />
            {busy ? `Generando ${meta.label}…` : `Descargar ${meta.label}`}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
