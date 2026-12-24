import { type ReactNode } from "react";
import { ChevronDown, ChevronUp, Layers, Maximize2, Presentation, Sparkles } from "lucide-react";
import type { DocumentSeriesGroup } from "./documentSeries";
import type { TemplateDocument } from "./model";
import "./LibraryGallerySeries.css";

/**
 * Formatea la etiqueta de conteo de láminas de una serie, aclarando cuando un filtro
 * o una medida distinta deja fuera parte de la serie completa.
 */
function seriesCountLabel(visibleCount: number, totalCount?: number): string {
  if (totalCount && totalCount > visibleCount) {
    return `${visibleCount} de ${totalCount} láminas`;
  }
  return `${visibleCount} ${visibleCount === 1 ? "lámina" : "láminas"}`;
}

/**
 * Tarjeta compacta en forma de pila que representa una serie completa dentro del riel de Galería.
 * Al hacer clic, despliega o contrae el acordeón con todas las láminas de esa serie.
 */
export function LibraryGallerySeriesTile({
  group,
  totalCount,
  expanded,
  panelId,
  busy,
  onToggle,
  renderArtwork,
}: {
  group: DocumentSeriesGroup<TemplateDocument>;
  totalCount?: number;
  expanded: boolean;
  panelId: string;
  busy: boolean;
  onToggle: () => void;
  renderArtwork: (doc: TemplateDocument) => ReactNode;
}) {
  const cover = group.documents[0];
  const label = seriesCountLabel(group.documents.length, totalCount);
  const actionLabel = expanded
    ? `Contraer serie ${group.name}`
    : `Abrir serie ${group.name} (${label})`;

  return (
    <article
      className="gallery-tile gallery-series-tile"
      data-series-gallery-id={group.id}
      data-expanded={expanded ? "true" : "false"}
    >
      {cover && renderArtwork(cover)}
      <div className="gallery-caption">
        <h3>{group.name}</h3>
        <span className="gallery-series-count">
          <Layers aria-hidden="true" />
          {label}
        </span>
      </div>
      <button
        type="button"
        className="gallery-tile-open"
        aria-expanded={expanded}
        aria-controls={panelId}
        aria-label={actionLabel}
        disabled={busy}
        onClick={onToggle}
      >
        <span className="gallery-series-toggle" aria-hidden="true">
          <ChevronDown size={16} />
        </span>
      </button>
    </article>
  );
}

/**
 * Panel desplegable (acordeón) que aparece debajo del riel de Galería al abrir una serie.
 * Muestra todas sus láminas en orden con acceso directo a vista previa y exportación PDF/PPTX.
 */
export function LibraryGallerySeriesPanel({
  group,
  totalCount,
  panelId,
  busy,
  onExportSeries,
  onClose,
  onPreview,
  renderArtwork,
}: {
  group: DocumentSeriesGroup<TemplateDocument>;
  totalCount?: number;
  panelId: string;
  busy: boolean;
  onExportSeries: (group: DocumentSeriesGroup<TemplateDocument>) => void;
  onClose: () => void;
  onPreview: (doc: TemplateDocument) => void;
  renderArtwork: (doc: TemplateDocument) => ReactNode;
}) {
  const label = seriesCountLabel(group.documents.length, totalCount);
  const headingId = `${panelId}-title`;

  return (
    <div
      id={panelId}
      className="gallery-series-accordion"
      role="region"
      aria-labelledby={headingId}
      data-series-accordion={group.id}
    >
      <div className="gallery-series-accordion-head">
        <div className="gallery-series-accordion-title">
          <span className="gallery-series-count">
            <Layers aria-hidden="true" />
            Serie
          </span>
          <h3 id={headingId}>{group.name}</h3>
          <span className="gallery-series-accordion-meta">{label}</span>
        </div>
        <div className="gallery-series-accordion-actions">
          <button
            type="button"
            disabled={busy}
            onClick={() => onExportSeries(group)}
          >
            <Presentation size={15} aria-hidden="true" />
            Exportar PDF / PPTX
          </button>
          <button
            type="button"
            disabled={busy}
            aria-label={`Contraer serie ${group.name}`}
            onClick={onClose}
          >
            <ChevronUp size={15} aria-hidden="true" />
            Contraer
          </button>
        </div>
      </div>

      <div className="gallery-series-grid">
        {group.documents.map((doc) => (
          <article className="gallery-tile" key={doc.id}>
            {renderArtwork(doc)}
            <div className="gallery-caption">
              <span className="gallery-series-order">#{doc.series?.order ?? 1}</span>
              <h3>{doc.name}</h3>
              {doc.origin === "ai" && (
                <span className="library-ai-origin">
                  <Sparkles aria-hidden="true" /> Creada con IA
                </span>
              )}
            </div>
            <button
              type="button"
              className="gallery-tile-open"
              aria-label={`Vista previa de ${doc.name}`}
              disabled={busy}
              onClick={() => onPreview(doc)}
            >
              <span className="gallery-expand">
                <Maximize2 aria-hidden="true" />
              </span>
            </button>
          </article>
        ))}
      </div>
    </div>
  );
}
