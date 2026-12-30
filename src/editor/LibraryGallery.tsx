import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Film, Layers, Maximize2, Sparkles } from "lucide-react";
import { Dialog, PreviewArtwork } from "./Dialogs";
import { groupDocumentsBySeries, type DocumentSeriesGroup } from "./documentSeries";
import { documentHasMotion } from "./layerMotion";
import { LibraryGallerySeriesPanel, LibraryGallerySeriesTile } from "./LibraryGallerySeries";
import type { TemplateSizeGroup } from "./librarySizes";
import type { TemplateDocument } from "./model";
import { Scene } from "./Scene";
import "./LibraryGallery.css";

/** Distingue las proporciones que necesitan más espacio a lo ancho o a lo alto en la galería. */
function galleryFormat(width: number, height: number) {
  // Los banners necesitan más ancho y los anuncios verticales, más alto, para que se lean sus detalles.
  if (width >= height * 1.8) return "banner";
  return height >= width * 1.25 ? "portrait" : "standard";
}

/** Dibuja la miniatura cerca de la zona visible y ofrece su retícula como ancla para la bienvenida. */
function GalleryArtwork({ doc, fontsReady }: { doc: TemplateDocument; fontsReady: boolean }) {
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    let nearby = false;

    /** Ajusta el diseño al espacio interior sin perder su proporción. La escala relaciona píxeles del anuncio con píxeles de la pantalla. */
    function resize(entries: ResizeObserverEntry[]) {
      const entry = entries.at(-1);
      if (!nearby || !entry) return;
      const { width, height } = entry.contentRect;
      setScale(Math.min(width / doc.width, height / doc.height));
    }

    /** Deja de dibujar fuera de la zona cercana para evitar acumular lienzos al recorrer catálogos grandes. */
    function checkVisibility(entries: IntersectionObserverEntry[]) {
      const entry = entries.at(-1);
      if (!entry) return;
      nearby = entry.isIntersecting;
      if (nearby) observer.observe(entry.target);
      else {
        observer.unobserve(entry.target);
        setScale(0);
      }
    }

    // Un poco de anticipación permite tener la miniatura lista cuando entra por un costado de la fila.
    const observer = new ResizeObserver(resize);
    const visibility = new IntersectionObserver(checkVisibility, { rootMargin: "180px", scrollMargin: "160px" });
    visibility.observe(element);
    return () => {
      visibility.disconnect();
      observer.disconnect();
    };
  }, [doc.width, doc.height]);

  return (
    <div className="gallery-art" ref={frame} aria-hidden="true" data-startup-grid-anchor>
      {scale > 0 && <div className="gallery-canvas"><Scene doc={doc} scale={scale} fontsReady={fontsReady} /></div>}
    </div>
  );
}

/** Presenta las plantillas de una medida en una fila; las series de 2+ láminas se muestran como pila con acordeón. */
export function LibraryGallery({
  group,
  fullSeriesCounts,
  busy,
  fontsReady,
  onPreview,
  onExportSeries,
}: {
  group: TemplateSizeGroup;
  fullSeriesCounts?: ReadonlyMap<string, number>;
  busy: boolean;
  fontsReady: boolean;
  onPreview: (doc: TemplateDocument) => void;
  onExportSeries?: (group: DocumentSeriesGroup<TemplateDocument>) => void;
}) {
  const { width, height, documents } = group;
  const headingId = "gallery-size-" + group.key;
  const railId = "gallery-rail-" + group.key;
  const dimensions = `${width} × ${height} px`;
  const rail = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ previous: false, next: false });
  const [expandedSeriesId, setExpandedSeriesId] = useState<string | null>(null);
  const format = galleryFormat(width, height);
  // Agrupa solo series con 2+ láminas visibles en esta medida; las sueltas o únicas siguen en el riel.
  const { seriesGroups, standalone } = groupDocumentsBySeries(documents);
  const accordionSeries = seriesGroups.filter((series) => series.documents.length > 1);
  const singleSeriesDocs = seriesGroups
    .filter((series) => series.documents.length === 1)
    .flatMap((series) => series.documents);
  const railDocs = [...standalone, ...singleSeriesDocs];
  const expandedSeries = accordionSeries.find((series) => series.id === expandedSeriesId);
  const panelId = expandedSeries ? `gallery-series-panel-${group.key}-${expandedSeries.id}` : "";
  const railItemCount = accordionSeries.length + railDocs.length;

  /** Actualiza las flechas según lo que falta recorrer a cada lado de la fila. */
  function updateEdges(element: HTMLDivElement) {
    // El navegador puede dejar una fracción de píxel al llegar al último diseño.
    const previous = element.scrollLeft > 1;
    const next = element.scrollWidth - element.clientWidth - element.scrollLeft > 1;
    setEdges((current) => current.previous === previous && current.next === next ? current : { previous, next });
  }

  useEffect(() => {
    const element = rail.current;
    if (!element) return;
    // Al cambiar la cantidad de resultados (por búsqueda o guardado), vuelve al inicio sin animación.
    element.scrollTo({ left: 0, behavior: "instant" });
    updateEdges(element);
    const observer = new ResizeObserver(() => updateEdges(element));
    observer.observe(element);
    return () => observer.disconnect();
  }, [railItemCount]);

  useEffect(() => {
    // Si una búsqueda o cambio de serie deja de mostrar la serie abierta, contrae su panel.
    if (expandedSeriesId && !accordionSeries.some((series) => series.id === expandedSeriesId)) {
      setExpandedSeriesId(null);
    }
  }, [accordionSeries, expandedSeriesId]);

  /** Avanza por la cantidad de tarjetas completas que caben en pantalla y conserva la alineación de la fila. */
  function moveRail(direction: -1 | 1) {
    const element = rail.current;
    if (!element || busy || !(direction < 0 ? edges.previous : edges.next)) return;
    const [first, second] = element.children;
    if (!(first instanceof HTMLElement) || !(second instanceof HTMLElement)) return;
    const step = second.offsetLeft - first.offsetLeft;
    element.scrollBy({ left: direction * Math.max(1, Math.floor(element.clientWidth / step)) * step });
  }

  /** Mueve el foco a la miniatura vecina para que Intro abra el diseño que se acaba de seleccionar. */
  function handleRailKeys(event: KeyboardEvent<HTMLDivElement>) {
    if (!(event.target instanceof HTMLButtonElement) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const tile = event.target.closest("article");
    const neighbor = event.key === "ArrowLeft" ? tile?.previousElementSibling : tile?.nextElementSibling;
    neighbor?.querySelector("button")?.focus();
  }

  return (
    <section className="gallery-shelf" aria-labelledby={headingId} data-format={format}>
      <div className="gallery-shelf-head">
        <div className="gallery-shelf-measure">
          <h2 id={headingId}>{dimensions}</h2>
          <span>{documents.length} {documents.length === 1 ? "plantilla" : "plantillas"}</span>
        </div>
        {(edges.previous || edges.next) && (
          <div className="gallery-arrows">
            <button type="button" aria-label={`Retroceder en ${dimensions}`} aria-controls={railId}
              aria-disabled={busy || !edges.previous} onClick={() => moveRail(-1)}><ChevronLeft aria-hidden="true" /></button>
            <button type="button" aria-label={`Avanzar en ${dimensions}`} aria-controls={railId}
              aria-disabled={busy || !edges.next} onClick={() => moveRail(1)}><ChevronRight aria-hidden="true" /></button>
          </div>
        )}
      </div>
      <div ref={rail} className="gallery-rail" id={railId}
        onScroll={(event) => updateEdges(event.currentTarget)} onKeyDown={handleRailKeys}>
        {accordionSeries.map((series) => {
          const isExpanded = expandedSeriesId === series.id;
          return (
            <LibraryGallerySeriesTile
              key={`series-${series.id}`}
              group={series}
              totalCount={fullSeriesCounts?.get(series.id)}
              expanded={isExpanded}
              panelId={`gallery-series-panel-${group.key}-${series.id}`}
              busy={busy}
              onToggle={() => setExpandedSeriesId((current) => (current === series.id ? null : series.id))}
              renderArtwork={(doc) => <GalleryArtwork doc={doc} fontsReady={fontsReady} />}
            />
          );
        })}
        {railDocs.map((doc) => (
          <article className="gallery-tile" key={doc.id}>
            <GalleryArtwork doc={doc} fontsReady={fontsReady} />
            <div className="gallery-caption">
              <h3>{doc.name}</h3>
              {doc.series && (
                <span className="gallery-series-origin" title={`Serie: ${doc.series.name}`}>
                  <Layers aria-hidden="true" /> {doc.series.name} · #{doc.series.order}
                </span>
              )}
              {doc.origin === "ai" && <span className="library-ai-origin"><Sparkles aria-hidden="true" /> Creada con IA</span>}
              {documentHasMotion(doc) && <span className="gallery-series-origin" title="Plantilla con animaciones"><Film aria-hidden="true" /> Animada</span>}
            </div>
            <button type="button" className="gallery-tile-open" aria-label={"Vista previa de " + doc.name}
              disabled={busy} onClick={() => onPreview(doc)}><span className="gallery-expand"><Maximize2 aria-hidden="true" /></span></button>
          </article>
        ))}
      </div>
      {expandedSeries && (
        <LibraryGallerySeriesPanel
          group={expandedSeries}
          totalCount={fullSeriesCounts?.get(expandedSeries.id)}
          panelId={panelId}
          busy={busy}
          onExportSeries={(series) => onExportSeries?.(series)}
          onClose={() => setExpandedSeriesId(null)}
          onPreview={onPreview}
          renderArtwork={(doc) => <GalleryArtwork doc={doc} fontsReady={fontsReady} />}
        />
      )}
    </section>
  );
}

/** Abre el diseño ampliado y, en la galería, permite pasar a otro de la misma medida sin cerrar el diálogo. */
export function LibraryPreview({ doc, neighbors, fontsReady, busy, onSelect, onClose, children }: {
  doc: TemplateDocument;
  neighbors?: readonly TemplateDocument[];
  fontsReady: boolean;
  busy: boolean;
  onSelect: (doc: TemplateDocument) => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const index = neighbors?.findIndex((item) => item.id === doc.id) ?? -1;
  const previous = neighbors?.[index - 1];
  const next = neighbors?.[index + 1];

  /** Recorre los mismos diseños que las flechas del diálogo y se detiene al llegar a un extremo. */
  function navigate(event: KeyboardEvent<HTMLDialogElement>) {
    if (busy || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const target = event.key === "ArrowLeft" ? previous : next;
    if (target) onSelect(target);
  }

  return (
    <Dialog title={doc.name} onClose={onClose} wide
      className={neighbors && "gallery-detail gallery-detail-" + galleryFormat(doc.width, doc.height)}
      onKeyDown={neighbors && navigate}>
      <PreviewArtwork doc={doc} fontsReady={fontsReady} />
      {neighbors && (
        <div className="gallery-detail-meta">
          <span>{doc.width} × {doc.height} px</span>
          {neighbors.length > 1 && (
            <div className="gallery-arrows" aria-label="Navegación de plantillas" role="group">
              <button type="button" aria-label="Plantilla anterior" aria-disabled={busy || !previous}
                onClick={() => { if (!busy && previous) onSelect(previous); }}><ChevronLeft aria-hidden="true" /></button>
              <span className="gallery-detail-position" aria-hidden="true">{index + 1} de {neighbors.length}</span>
              <span className="gallery-announcement" role="status">{doc.name}, {index + 1} de {neighbors.length}</span>
              <button type="button" aria-label="Plantilla siguiente" aria-disabled={busy || !next}
                onClick={() => { if (!busy && next) onSelect(next); }}><ChevronRight aria-hidden="true" /></button>
            </div>
          )}
        </div>
      )}
      {children}
    </Dialog>
  );
}
