import { ArrowDown, ArrowUp } from "lucide-react";
import { pptxAutoAdvanceLimits, type PptxTransition } from "./deckSourcePlan";
import { ExportDeckSlideTiming, type SlidePptxTimingOverride } from "./ExportDeckSlideTiming";
import type { SeriesMotionDeliveryMode } from "./exportMotionClipsPlan";
import { summarizeDocumentMotion } from "./layerMotion";
import type { TemplateDocument } from "./model";
import "./ExportMotionSlides.css";

/** Alcance elegido en el diálogo de exportación animada cuando el diseño forma parte de una serie. */
export type MotionExportScope = "single" | "series";

/**
 * Controles de alcance, transición global, pausa y reordenamiento de láminas para exportar
 * una serie completa como video MP4, WebM o GIF desde `ExportMotionDialog.tsx`.
 */
export function ExportMotionSlides({
  scope,
  delivery,
  currentHasMotion,
  title,
  transition,
  autoAdvanceInput,
  orderedSlides,
  included,
  slideOverrides,
  busy,
  onScopeChange,
  onDeliveryChange,
  onTitleChange,
  onTransitionChange,
  onAutoAdvanceChange,
  onToggleSlide,
  onMoveSlide,
  onSlideOverrideChange,
}: {
  scope: MotionExportScope;
  delivery: SeriesMotionDeliveryMode;
  currentHasMotion: boolean;
  title: string;
  transition: PptxTransition;
  autoAdvanceInput: string;
  orderedSlides: readonly TemplateDocument[];
  included: ReadonlySet<string>;
  slideOverrides: Readonly<Record<string, SlidePptxTimingOverride>>;
  busy: boolean;
  onScopeChange: (next: MotionExportScope) => void;
  onDeliveryChange: (next: SeriesMotionDeliveryMode) => void;
  onTitleChange: (next: string) => void;
  onTransitionChange: (next: PptxTransition) => void;
  onAutoAdvanceChange: (next: string) => void;
  onToggleSlide: (id: string) => void;
  onMoveSlide: (index: number, delta: -1 | 1) => void;
  onSlideOverrideChange: (id: string, next: SlidePptxTimingOverride | undefined) => void;
}) {
  return (
    <div className="export-motion-series">
      <div className="export-motion-row">
        <span className="export-motion-label">Alcance</span>
        <div className="segments" role="group" aria-label="Alcance de exportación animada">
          <button
            type="button"
            aria-pressed={scope === "single"}
            disabled={busy || !currentHasMotion}
            title={currentHasMotion ? "Exportar solo la lámina abierta" : "Esta lámina no tiene capas animadas"}
            onClick={() => onScopeChange("single")}
          >
            Solo esta lámina
          </button>
          <button
            type="button"
            aria-pressed={scope === "series"}
            disabled={busy}
            onClick={() => onScopeChange("series")}
          >
            Toda la serie ({orderedSlides.length})
          </button>
        </div>
      </div>

      {scope === "series" && (
        <>
          <div className="export-motion-row">
            <span className="export-motion-label">Entrega</span>
            <div className="segments" role="group" aria-label="Modo de entrega de la serie animada">
              <button
                type="button"
                aria-pressed={delivery === "single"}
                disabled={busy}
                onClick={() => onDeliveryChange("single")}
              >
                Un solo video
              </button>
              <button
                type="button"
                aria-pressed={delivery === "perSlide"}
                disabled={busy}
                title="Exporta un clip independiente por cada lámina dentro de un ZIP listo para carruseles"
                onClick={() => onDeliveryChange("perSlide")}
              >
                Un clip por lámina (.zip)
              </button>
              <button
                type="button"
                aria-pressed={delivery === "both"}
                disabled={busy}
                title="Exporta el video completo y todos los clips individuales en un solo ZIP sin renderizar dos veces"
                onClick={() => onDeliveryChange("both")}
              >
                Video y clips (.zip)
              </button>
            </div>
          </div>

          <label className="export-motion-field">
            <span>Nombre del archivo</span>
            <input
              type="text"
              maxLength={120}
              value={title}
              disabled={busy}
              onChange={(event) => onTitleChange(event.target.value)}
              placeholder="Nombre de la serie"
            />
          </label>

          <div className="export-motion-series-controls">
            {delivery !== "perSlide" && (
              <label className="export-motion-field">
                <span>Transición entre láminas</span>
                <select
                  aria-label="Transición entre láminas del video"
                  disabled={busy}
                  value={transition}
                  onChange={(event) => onTransitionChange(event.target.value as PptxTransition)}
                >
                  <option value="none">Ninguna (corte directo)</option>
                  <option value="fade">Fundido (fade)</option>
                  <option value="push">Empuje carrusel (push)</option>
                  <option value="wipe">Barrido (wipe)</option>
                  <option value="slideUp">Subir estilo Reels (slideUp)</option>
                  <option value="slideDown">Bajar (slideDown)</option>
                  <option value="zoom">Zoom suave (zoom)</option>
                  <option value="zoomOut">Alejar (zoomOut)</option>
                  <option value="fadeBlack">Fundido a negro (fadeBlack)</option>
                </select>
              </label>
            )}
            <label className="export-motion-field">
              <span>Pausa por lámina (s, opcional)</span>
              <input
                type="number"
                aria-label="Pausa por lámina en segundos"
                disabled={busy}
                min={pptxAutoAdvanceLimits.min}
                max={30}
                step="0.5"
                placeholder="Automático"
                value={autoAdvanceInput}
                onChange={(event) => onAutoAdvanceChange(event.target.value)}
              />
            </label>
          </div>

          <div className="export-motion-slides-list" role="list" aria-label="Láminas de la serie animada">
            {orderedSlides.map((slide, index) => {
              const summary = summarizeDocumentMotion(slide);
              const badge = summary.animatedLayers > 0
                ? `${summary.animatedLayers} anim.`
                : (summary.animatedGroups ?? 0) > 0
                  ? `${summary.animatedGroups} grp.`
                  : summary.totalDurationMs > 0
                    ? "Fondo vivo"
                    : "Estática";
              return (
                <div key={slide.id} className="export-motion-slide-item" role="listitem">
                  <label className="export-motion-slide-check">
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={included.has(slide.id)}
                      onChange={() => onToggleSlide(slide.id)}
                    />
                    <span className="export-motion-slide-index">{index + 1}</span>
                  </label>
                  <span className="export-motion-slide-name" title={slide.name}>
                    {slide.name}
                    <span className="export-motion-slide-badge">· {badge}</span>
                  </span>
                  <ExportDeckSlideTiming
                    slideNumber={index + 1}
                    slideName={slide.name}
                    disabled={busy}
                    value={slideOverrides[slide.id]}
                    seriesTiming={slide.series}
                    maxSeconds={30}
                    placeholder="Automático"
                    onChange={(next) => onSlideOverrideChange(slide.id, next)}
                  />
                  <div className="export-motion-slide-actions">
                    <button
                      type="button"
                      className="icon"
                      disabled={busy || index === 0}
                      aria-label={`Subir ${slide.name}`}
                      title="Subir una posición"
                      onClick={() => onMoveSlide(index, -1)}
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon"
                      disabled={busy || index === orderedSlides.length - 1}
                      aria-label={`Bajar ${slide.name}`}
                      title="Bajar una posición"
                      onClick={() => onMoveSlide(index, 1)}
                    >
                      <ArrowDown size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
