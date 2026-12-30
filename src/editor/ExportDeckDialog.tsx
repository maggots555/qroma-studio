import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Download, Presentation } from "lucide-react";
import { Dialog } from "./Dialogs";
import {
  deckExportFormatMeta,
  deckExportFormats,
  moveSlideOrder,
  type DeckExportFormat,
} from "./exportDeck";
import { pptxAutoAdvanceLimits } from "./deckSourcePlan";
import {
  ExportDeckSlideTiming,
  type SlidePptxTimingOverride,
} from "./ExportDeckSlideTiming";
import { downloadDeckExport } from "./exportDeckBrowser";
import { exportQualityLimits } from "./exportFormat";
import type { PptxImageFormat, PptxTransition } from "./exportPptx";
import type { TemplateDocument } from "./model";
import { estimateSeriesSpeakingTime } from "./speakerNotes";
import "./ExportDeckDialog.css";

/**
 * Diálogo modal para exportar una lámina o una serie completa como presentación PDF o PowerPoint (`.pptx`).
 * Permite elegir el orden, qué láminas incluir, el formato de salida y la calidad de imagen.
 */
export function ExportDeckDialog({
  title: initialTitle,
  slides,
  onClose,
}: {
  title: string;
  slides: readonly TemplateDocument[];
  onClose: () => void;
}) {
  const [title, setTitle] = useState(initialTitle.trim() || "Presentación");
  const [format, setFormat] = useState<DeckExportFormat>("pdf");
  const [pptxImageFormat, setPptxImageFormat] = useState<PptxImageFormat>("jpeg");
  const [transition, setTransition] = useState<PptxTransition>("none");
  const [autoAdvanceInput, setAutoAdvanceInput] = useState("");
  const [slideOverrides, setSlideOverrides] = useState<Record<string, SlidePptxTimingOverride>>({});
  const [quality, setQuality] = useState<number>(exportQualityLimits.default);
  const [orderedIds, setOrderedIds] = useState<string[]>(() => slides.map((doc) => doc.id));
  const [included, setIncluded] = useState<Set<string>>(() => new Set(slides.map((doc) => doc.id)));
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");

  const slidesById = useMemo(() => new Map(slides.map((doc) => [doc.id, doc])), [slides]);
  const orderedSlides = orderedIds
    .map((id) => slidesById.get(id))
    .filter((doc): doc is TemplateDocument => Boolean(doc));
  const selectedSlides = orderedSlides.filter((doc) => included.has(doc.id));
  const speakingTime = useMemo(
    () => estimateSeriesSpeakingTime(selectedSlides.map((doc) => doc.notes)),
    [selectedSlides],
  );
  const meta = deckExportFormatMeta[format];
  const showQuality = format === "pdf" || pptxImageFormat === "jpeg";

  /** Activa o desactiva una lámina dentro de la exportación actual. */
  function toggleSlide(id: string) {
    setError("");
    setIncluded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  /** Desplaza una lámina una posición arriba o abajo dentro de la presentación. */
  function move(index: number, delta: -1 | 1) {
    if (busy) return;
    setOrderedIds((current) => moveSlideOrder(current, index, delta));
  }

  /** Renderiza las láminas elegidas en orden y descarga el archivo PDF o PPTX. */
  async function handleExport() {
    if (busy) return;
    if (!selectedSlides.length) {
      setError("Selecciona al menos una lámina para exportar.");
      return;
    }
    setBusy(true);
    setError("");
    setProgress(`Preparando lámina 1 de ${selectedSlides.length}…`);
    try {
      const trimmedAdvance = autoAdvanceInput.trim();
      const parsedAdvance = trimmedAdvance ? Number(trimmedAdvance) : undefined;
      if (parsedAdvance !== undefined && (!Number.isFinite(parsedAdvance) || parsedAdvance < pptxAutoAdvanceLimits.min || parsedAdvance > pptxAutoAdvanceLimits.max)) {
        setError(`El avance automático debe estar entre ${pptxAutoAdvanceLimits.min} y ${pptxAutoAdvanceLimits.max} segundos.`);
        setBusy(false);
        setProgress("");
        return;
      }
      await downloadDeckExport(selectedSlides, format, {
        title: title.trim() || initialTitle || "Presentación",
        quality,
        pptxImageFormat,
        transition,
        autoAdvanceSeconds: parsedAdvance,
        slideOverrides,
        onProgress: (done, total) => {
          if (done < total) setProgress(`Preparando lámina ${done + 1} de ${total}…`);
          else setProgress(`Empaquetando archivo ${meta.label}…`);
        },
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : `No se pudo generar el archivo ${meta.label}.`);
      setProgress("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={slides.length > 1 ? "Exportar serie" : "Exportar presentación"}
      titleVisual={<Presentation size={18} aria-hidden="true" />}
      onClose={() => { if (!busy) onClose(); }}
    >
      <div className="export-deck-form">
        <label>
          Nombre del archivo
          <input
            type="text"
            maxLength={120}
            value={title}
            disabled={busy}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Nombre de la presentación"
          />
        </label>

        <div className="export-deck-options">
          <div className="segments" role="group" aria-label="Formato de presentación">
            {deckExportFormats.map((option) => (
              <button
                key={option}
                type="button"
                disabled={busy}
                aria-pressed={format === option}
                onClick={() => { setFormat(option); setError(""); }}
              >
                {deckExportFormatMeta[option].label}
              </button>
            ))}
          </div>

          {format === "pptx" && (
            <>
              <div className="segments" role="group" aria-label="Imagen dentro del PowerPoint">
                <button
                  type="button"
                  disabled={busy}
                  aria-pressed={pptxImageFormat === "jpeg"}
                  onClick={() => setPptxImageFormat("jpeg")}
                >
                  JPEG ligero
                </button>
                <button
                  type="button"
                  disabled={busy}
                  aria-pressed={pptxImageFormat === "png"}
                  onClick={() => setPptxImageFormat("png")}
                >
                  PNG exacto
                </button>
              </div>
              <label>
                Transición
                <select
                  aria-label="Transición entre diapositivas"
                  disabled={busy}
                  value={transition}
                  onChange={(event) => setTransition(event.target.value as PptxTransition)}
                >
                  <option value="none">Ninguna</option>
                  <option value="fade">Fundido (fade)</option>
                  <option value="push">Empuje (push)</option>
                  <option value="wipe">Barrido (wipe)</option>
                  <option value="slideUp">Subir (slideUp)</option>
                  <option value="slideDown">Bajar (slideDown)</option>
                  <option value="zoom">Zoom suave (zoom)</option>
                  <option value="zoomOut">Alejar (zoomOut)</option>
                  <option value="fadeBlack">Fundido a negro (fadeBlack)</option>
                </select>
              </label>
              <label>
                Avance automático (s, opcional)
                <input
                  type="number"
                  aria-label="Avance automático en segundos"
                  disabled={busy}
                  min={pptxAutoAdvanceLimits.min}
                  max={pptxAutoAdvanceLimits.max}
                  step="0.5"
                  placeholder="Manual"
                  value={autoAdvanceInput}
                  onChange={(event) => setAutoAdvanceInput(event.target.value)}
                />
              </label>
            </>
          )}

          {showQuality && (
            <label className="export-quality">
              <span>Calidad {quality} %</span>
              <input
                type="range"
                aria-label="Calidad de imagen de la presentación"
                disabled={busy}
                min={exportQualityLimits.min}
                max={exportQualityLimits.max}
                value={quality}
                onChange={(event) => setQuality(event.target.valueAsNumber)}
              />
            </label>
          )}
        </div>

        {orderedSlides.length > 1 && (
          <div className="export-deck-slides" role="list" aria-label="Láminas de la presentación">
            {orderedSlides.map((doc, index) => (
              <div key={doc.id} className="export-deck-slide" role="listitem">
                <label className="export-deck-slide-check">
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={included.has(doc.id)}
                    onChange={() => toggleSlide(doc.id)}
                  />
                  <span className="export-deck-slide-index">{index + 1}</span>
                </label>
                <span className="export-deck-slide-name" title={doc.name}>
                  {doc.name}{" "}
                  <span className="export-deck-slide-size">
                    {doc.width} × {doc.height} px
                  </span>
                </span>
                {format === "pptx" && (
                  <ExportDeckSlideTiming
                    slideNumber={index + 1}
                    slideName={doc.name}
                    disabled={busy}
                    value={slideOverrides[doc.id]}
                    seriesTiming={doc.series}
                    onChange={(next) => {
                      setSlideOverrides((current) => {
                        const copy = { ...current };
                        if (next) copy[doc.id] = next;
                        else delete copy[doc.id];
                        return copy;
                      });
                    }}
                  />
                )}
                <div className="export-deck-slide-actions">
                  <button
                    type="button"
                    className="icon"
                    disabled={busy || index === 0}
                    aria-label={`Subir ${doc.name}`}
                    title="Subir una posición"
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon"
                    disabled={busy || index === orderedSlides.length - 1}
                    aria-label={`Bajar ${doc.name}`}
                    title="Bajar una posición"
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <p className="export-deck-note">
          Cada lámina se inserta como imagen a página completa para conservar fuentes, degradados,
          sombras y efectos exactamente igual que en el lienzo. Los códigos QR y URLs explícitas quedan clicables en PDF y PowerPoint.
          {speakingTime.words > 0 && ` Tiempo estimado de charla: ~${speakingTime.formatted} (${speakingTime.words} pal. en ${speakingTime.slidesWithNotes}/${speakingTime.totalSlides} láminas).`}
        </p>

        {progress && <p className="export-deck-progress" role="status">{progress}</p>}
        {error && <p className="export-deck-error" role="alert">{error}</p>}

        <div className="dialog-actions">
          <button type="button" disabled={busy} onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="primary"
            disabled={busy || !selectedSlides.length}
            onClick={() => void handleExport()}
          >
            <Download />
            {busy ? `Generando ${meta.label}…` : `Descargar ${meta.label}`}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
