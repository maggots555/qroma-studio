import { useState, type DragEvent } from "react";
import { Archive, ArchiveRestore, ArrowDown, ArrowDownUp, ArrowUp, Copy, Eye, FileUp, FolderOpen, GripVertical, Images, LayoutGrid, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { LibraryDialogs } from "./LibraryDialogs";
import { planDeckExportSlides } from "./exportDeck";
import { groupDocumentsBySeries, type DocumentSeries } from "./documentSeries";
import { LibraryGallery } from "./LibraryGallery";
import { LibrarySeriesGroup } from "./LibrarySeriesGroup";
import { LocalStorageNotice } from "./LocalStorageNotice";
import { Scene } from "./Scene";
import { readLibraryOrder, saveLibraryOrder } from "./libraryOrder";
import { compareByNewest, groupTemplatesBySize, moveVisibleTemplates, type TemplateSizeGroup } from "./librarySizes";
import type { TemplateDocument } from "./model";
import { access } from "./storage";
import type { DocumentArchiveAction } from "./documentArchive";
import "./Library.css";

export type LibraryView = "gallery" | "cards";

type DocumentActionsProps = {
  archived: boolean;
  busy: boolean;
  onOpen: (doc: TemplateDocument) => void;
  onUse: (doc: TemplateDocument) => void;
  onDuplicate: (doc: TemplateDocument) => void;
  onArchive: (doc: TemplateDocument) => void;
  onRestore: (doc: TemplateDocument) => void;
  onDelete: (doc: TemplateDocument) => void;
};

/** Ofrece las acciones según el tipo de documento, su estado y el permiso de la cuenta. */
function DocumentActions({ doc, archived, busy, onOpen, onUse, onDuplicate, onArchive, onRestore, onDelete }: DocumentActionsProps & {
  doc: TemplateDocument;
}) {
  const piece = doc.type === "piece";
  const canManage = piece ? access.produce : access.design;
  const archiveLabel = piece ? "Archivar pieza" : "Archivar plantilla";
  if (archived) return canManage && (
    <>
      <button disabled={busy} onClick={() => onRestore(doc)}><ArchiveRestore /> Restaurar</button>
      <button disabled={busy} onClick={() => onDelete(doc)}><Trash2 /> Eliminar</button>
    </>
  );

  return (
    <>
      {piece ? (
        <button disabled={busy} onClick={() => onOpen(doc)}><FolderOpen /> Abrir pieza</button>
      ) : (
        <>
          {access.produce && <button className="primary" disabled={busy} onClick={() => onUse(doc)}><Plus /> Crear pieza</button>}
          {/* Duplicar crea otra plantilla, así que comparte el permiso de Diseño con Editar. */}
          {access.design && (
            <>
              <button disabled={busy} onClick={() => onOpen(doc)}><Pencil /> Editar plantilla</button>
              <button disabled={busy} onClick={() => onDuplicate(doc)}><Copy /> Duplicar plantilla</button>
            </>
          )}
        </>
      )}
      {canManage && <button className="icon" title={archiveLabel} aria-label={archiveLabel} disabled={busy}
        onClick={() => onArchive(doc)}><Archive /></button>}
    </>
  );
}

/** Muestra las tarjetas, sus acciones y, cuando se habilita, los controles para moverlas dentro del grupo. */
function DocumentCards({ documents, actions, fontsReady, onPreview, grouped = false, onMove }: {
  documents: readonly TemplateDocument[];
  actions: DocumentActionsProps;
  fontsReady: boolean;
  onPreview: (doc: TemplateDocument) => void;
  grouped?: boolean;
  onMove?: (from: string, to: string) => void;
}) {
  const [drag, setDrag] = useState<{ id: string; target?: string }>();

  /** Inicia el arrastre desde el asa y usa la tarjeta completa como imagen del movimiento. */
  function beginDrag(event: DragEvent<HTMLSpanElement>, id: string) {
    const card = event.currentTarget.closest("article");
    if (card) {
      const bounds = card.getBoundingClientRect();
      event.dataTransfer.setDragImage(card, event.clientX - bounds.left, event.clientY - bounds.top);
    }
    // Un tipo propio permite iniciar el arrastre sin transferir el nombre ni el contenido del diseño.
    event.dataTransfer.setData("application/x-qroma-template", id);
    event.dataTransfer.effectAllowed = "move";
    setDrag({ id });
  }

  /** Habilita la entrega sobre otra tarjeta del mismo grupo y marca su posición. */
  function dragOver(event: DragEvent<HTMLElement>, id: string) {
    if (!onMove || !drag || drag.id === id) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (drag.target !== id) setDrag({ ...drag, target: id });
  }

  /** Retira el resaltado al salir de la tarjeta, incluso si el arrastre continúa fuera del grupo. */
  function dragLeave(event: DragEvent<HTMLElement>, id: string) {
    if (drag?.target !== id) return;
    // Pasar entre la miniatura y los botones todavía cuenta como estar sobre la misma tarjeta.
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
    setDrag({ id: drag.id });
  }

  /** Termina el movimiento sobre otra tarjeta del grupo y limpia la vista del arrastre. */
  function drop(event: DragEvent<HTMLElement>, id: string) {
    if (!onMove || !drag || drag.id === id) return;
    event.preventDefault();
    onMove(drag.id, id);
    setDrag(undefined);
  }

  return (
    <div className="cards">
      {documents.map((d, index) => (
        <article
          key={d.id}
          data-drop-target={onMove && drag?.target === d.id ? true : undefined}
          onDragOver={onMove && ((event) => dragOver(event, d.id))}
          onDragLeave={onMove && ((event) => dragLeave(event, d.id))}
          onDrop={onMove && ((event) => drop(event, d.id))}
        >
          {onMove && (
            <div className="card-order-controls">
              <span className="card-order-grip" draggable title="Arrastrar para mover" aria-hidden="true"
                onDragStart={(event) => beginDrag(event, d.id)} onDragEnd={() => setDrag(undefined)}>
                <GripVertical />
              </span>
              <div>
                {/* Las flechas mueven un lugar en el orden de lectura y también se pueden usar al tocar o con el teclado. */}
                <button type="button" className="icon" disabled={index === 0}
                  aria-label={`Adelantar ${d.name}`} title="Mover una posición antes"
                  onClick={() => onMove(d.id, documents[index - 1].id)}><ArrowUp /></button>
                <button type="button" className="icon" disabled={index === documents.length - 1}
                  aria-label={`Atrasar ${d.name}`} title="Mover una posición después"
                  onClick={() => onMove(d.id, documents[index + 1].id)}><ArrowDown /></button>
              </div>
            </div>
          )}
          <button
            className="card-preview"
            aria-label={"Vista previa de " + d.name}
            disabled={actions.busy}
            onClick={() => onPreview(d)}
          >
            {/* Conserva la proporción de la plantilla dentro del espacio de la miniatura. */}
            <Scene
              doc={d}
              scale={Math.min(236 / d.width, 175 / d.height)}
              fontsReady={fontsReady}
            />
            <span className="card-preview-label"><Eye size={15} /> Vista previa</span>
          </button>
          <div className="card-body">
            <div className="library-card-title">
              <h3>{d.name}</h3>
              {d.origin === "ai" && <span className="library-ai-origin"><Sparkles aria-hidden="true" /> Creada con IA</span>}
            </div>
            {/* El encabezado del grupo ya ubica estas tarjetas por tamaño en la pestaña Plantillas. */}
            {!grouped && (
              <small>
                {d.type === "piece" ? "Pieza" : "Plantilla"} · {d.width} × {d.height} px
              </small>
            )}
            <div className="card-actions">
              <DocumentActions doc={d} {...actions} />
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

/**
 * Abre Plantillas y filtra por pestaña y nombre. Galería y Tarjetas comparten el orden por tamaño.
 * Desactiva los controles mientras se duplica un documento o se administra el archivo.
 * Crear plantilla es la única entrada nueva. Importar abre un borrador, no una ficha guardada.
 */
export function Library({
  items,
  archived,
  busy,
  view,
  onViewChange,
  onOpen,
  onUse,
  onDuplicate,
  onCreate,
  onImport,
  onManage,
  onUpdateSeries,
  fontsReady,
}: {
  items: TemplateDocument[];
  archived: TemplateDocument[];
  busy: boolean;
  view: LibraryView;
  onViewChange: (view: LibraryView) => void;
  onOpen: (d: TemplateDocument) => void;
  onUse: (d: TemplateDocument) => void;
  onDuplicate: (d: TemplateDocument) => void;
  onCreate: () => void;
  onImport: () => void;
  onManage: (doc: TemplateDocument, command: DocumentArchiveAction) => Promise<void>;
  onUpdateSeries: (doc: TemplateDocument, series: DocumentSeries | undefined) => Promise<TemplateDocument>;
  fontsReady: boolean;
}) {
  const [filter, setFilter] = useState("Plantillas");
  const [search, setSearch] = useState("");
  const [preview, setPreview] = useState<TemplateDocument>();
  const [exportDeck, setExportDeck] = useState<{ title: string; slides: TemplateDocument[] }>();
  const [editingSeries, setEditingSeries] = useState<TemplateDocument>();
  const [deleting, setDeleting] = useState<TemplateDocument>();
  const [archiveError, setArchiveError] = useState("");
  const [ordering, setOrdering] = useState(false);
  const [templateOrder, setTemplateOrder] = useState(readLibraryOrder);
  const [orderMessage, setOrderMessage] = useState("");
  const canArchive = access.design || access.produce;
  const showingArchive = canArchive && filter === "Archivadas";
  const showingAi = filter === "Creaciones con IA";
  const showingGallery = filter === "Plantillas" && view === "gallery";
  // Primero filtra por pestaña y nombre para que los tamaños sin coincidencias no aparezcan.
  const listed = (showingArchive ? archived : items).filter(
    (d) =>
      (showingArchive || filter === "Todas" ||
        (filter === "Piezas" ? d.type === "piece" :
          // La marca origin solo vive en plantillas. Esta pestaña deja fuera el resto del catálogo.
          showingAi ? d.origin === "ai" : d.type === "template")) &&
      d.name.toLowerCase().includes(search.toLowerCase()),
  );
  // Creaciones con IA usa los mismos grupos de medidas que Plantillas, con el orden ya guardado.
  const sizeGroups = filter === "Plantillas" || showingAi ? groupTemplatesBySize(listed, templateOrder) : null;
  // En el detalle: si la lámina pertenece a una serie con varias coincidencias, recorre esa serie en orden;
  // si es suelta, recorre las plantillas del tamaño elegido que coincidieron con la búsqueda.
  const previewSizeDocs = showingGallery && preview
    ? sizeGroups?.find(({ width, height }) => width === preview.width && height === preview.height)?.documents
    : undefined;
  const previewNeighbors = showingGallery && preview && previewSizeDocs
    ? (() => {
        if (preview.series) {
          const peers = groupDocumentsBySeries(previewSizeDocs).seriesGroups.find((g) => g.id === preview.series?.id)?.documents;
          if (peers && peers.length > 1) return peers;
        }
        return previewSizeDocs;
      })()
    : undefined;
  // Todas, Piezas y Archivadas no tienen grupos de medida. También van de la creación más reciente a la más antigua.
  const recentFirst = [...listed].sort(compareByNewest);
  const catalogSource = showingArchive ? archived : items;
  // Total real por series.id en el catálogo activo/archivado para avisar si un filtro o medida oculta láminas.
  const fullSeriesCounts = new Map(
    groupDocumentsBySeries(catalogSource).seriesGroups.map((group) => [group.id, group.documents.length]),
  );
  const activeSeriesGroups = showingArchive ? [] : groupDocumentsBySeries(listed).seriesGroups;
  const groupedSeriesDocIds = new Set(activeSeriesGroups.flatMap((group) => group.documents.map((doc) => doc.id)));

  /** Abre la exportación con TODAS las láminas de la serie en el catálogo (no solo las filtradas). */
  function openSeriesExport(group: { documents: TemplateDocument[] }) {
    const first = group.documents[0];
    if (!first) return;
    const plan = planDeckExportSlides(first, catalogSource);
    setExportDeck({ title: plan.title, slides: plan.slides });
  }

  /** Cambia la presentación de Plantillas y sale del modo de reordenar tarjetas. */
  function changeView(next: LibraryView) {
    onViewChange(next);
    setOrdering(false);
    setOrderMessage("");
  }

  /** Abre otro diseño en el detalle y limpia cualquier mensaje asociado al anterior. */
  function selectPreview(doc: TemplateDocument) {
    setArchiveError("");
    setPreview(doc);
  }

  /** Cierra el detalle y limpia su error cuando ya terminó cualquier acción del documento. */
  function closePreview() {
    if (busy) return;
    setPreview(undefined);
    setArchiveError("");
  }

  /** Cambia el orden del grupo y lo guarda como preferencia del navegador. Si falla la escritura, mantiene el cambio en pantalla. */
  function moveTemplate(group: TemplateSizeGroup, from: string, to: string) {
    if (busy) return;
    // Incluye los documentos ocultos del mismo tamaño para conservar su posición al volver a mostrarlos.
    const atSize = [...items, ...archived].filter((doc) =>
      doc.type === "template" && doc.width === group.width && doc.height === group.height,
    );
    const [complete] = groupTemplatesBySize(atSize, templateOrder);
    if (!complete) return;
    const ids = moveVisibleTemplates(complete.documents, group.documents, from, to);
    if (!ids) return;
    setTemplateOrder({ ...templateOrder, [group.key]: ids });
    const name = group.documents.find((doc) => doc.id === from)?.name ?? "Plantilla";
    setOrderMessage(saveLibraryOrder(group.key, ids)
      ? `Se movió «${name}». Orden guardado en este navegador.`
      : `Se movió «${name}». El navegador impidió guardar el orden.`);
  }

  /** Ejecuta una acción y deja visible el error en la Biblioteca o en el diálogo de eliminación. */
  async function manage(doc: TemplateDocument, command: DocumentArchiveAction) {
    if (busy) return;
    setArchiveError("");
    try {
      await onManage(doc, command);
      setPreview(undefined);
      setDeleting(undefined);
    } catch (error) {
      setArchiveError(error instanceof Error ? error.message : String(error));
    }
  }

  /** Regresa a la Biblioteca antes de guardar la copia para que quede visible cualquier error. */
  function duplicate(doc: TemplateDocument) {
    setPreview(undefined);
    setArchiveError("");
    onDuplicate(doc);
  }

  /** Abre la confirmación con el nombre del documento y cierra su vista previa si estaba abierta. */
  function askDelete(doc: TemplateDocument) {
    setArchiveError("");
    setPreview(undefined);
    setDeleting(doc);
  }
  const actions = {
    archived: showingArchive, busy,
    onOpen, onUse, onDuplicate: duplicate,
    onArchive: (doc: TemplateDocument) => void manage(doc, { action: "archive" }),
    onRestore: (doc: TemplateDocument) => void manage(doc, { action: "restore" }),
    onDelete: askDelete,
  };
  return (
    <main className="library">
      <div className="library-head">
        <h1>Biblioteca</h1>
        {access.design && (
          <div className="action-row">
            <button disabled={busy} onClick={onImport}>
              <FileUp />
              Importar .qroma
            </button>
            <button className="primary" disabled={busy} onClick={onCreate}>
              <Plus />
              Crear plantilla
            </button>
          </div>
        )}
      </div>
      <LocalStorageNotice />
      <div className="library-filter">
        <div className="segments">
          {(canArchive
            ? ["Todas", "Plantillas", "Creaciones con IA", "Piezas", "Archivadas"]
            : ["Todas", "Plantillas", "Creaciones con IA", "Piezas"]).map((f) => (
            <button
              disabled={busy}
              aria-pressed={filter === f}
              key={f}
              onClick={() => { setArchiveError(""); setFilter(f); setOrdering(false); setOrderMessage(""); }}
            >
              {f}
            </button>
          ))}
        </div>
        <div className={showingGallery ? "library-tools library-tools-gallery" : "library-tools"}>
          <input
            aria-label="Buscar en biblioteca"
            placeholder="Buscar por nombre…"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setOrderMessage(""); }}
          />
          {filter === "Plantillas" && (
            <div className="segments library-view-switch" role="group" aria-label="Vista de plantillas">
              <button type="button" aria-pressed={view === "gallery"} disabled={busy} onClick={() => changeView("gallery")}>
                <Images aria-hidden="true" /> Galería
              </button>
              <button type="button" aria-pressed={view === "cards"} disabled={busy} onClick={() => changeView("cards")}>
                <LayoutGrid aria-hidden="true" /> Tarjetas
              </button>
            </div>
          )}
          {sizeGroups && !showingGallery && (
            <button type="button" className={ordering ? "active" : undefined}
              aria-pressed={ordering} disabled={busy || (!ordering && !sizeGroups.some(({ documents }) => documents.length > 1))}
              onClick={() => { setOrdering(!ordering); setOrderMessage(""); }}>
              <ArrowDownUp /> Ordenar plantillas
            </button>
          )}
        </div>
      </div>
      {sizeGroups && ordering && (
        <p className="library-order-message" role="status">
          {orderMessage || "Arrastra desde el asa o usa las flechas para mover tarjetas del mismo tamaño."}
        </p>
      )}
      {archiveError && !deleting && !preview && <p role="alert" className="archive-error">{archiveError}</p>}
      {sizeGroups ? sizeGroups.map((group) => {
        if (showingGallery) return (
          <LibraryGallery
            key={group.key}
            group={group}
            fullSeriesCounts={fullSeriesCounts}
            busy={busy}
            fontsReady={fontsReady}
            onPreview={selectPreview}
            onExportSeries={openSeriesExport}
          />
        );
        const { width, height, documents } = group;
        // El mismo par identifica el grupo en React y vincula la sección con su encabezado.
        const headingId = "library-size-" + group.key;
        const { seriesGroups, standalone } = groupDocumentsBySeries(documents);
        return (
          <section key={headingId} className="library-size-group" aria-labelledby={headingId}>
            <h2 id={headingId}>{width} × {height} px</h2>
            {seriesGroups.map((series) => (
              <LibrarySeriesGroup
                key={series.id}
                group={series}
                totalCount={fullSeriesCounts.get(series.id)}
                busy={busy}
                onExportSeries={openSeriesExport}
              >
                <DocumentCards documents={series.documents} actions={actions} fontsReady={fontsReady} onPreview={selectPreview} grouped />
              </LibrarySeriesGroup>
            ))}
            {standalone.length > 0 && (
              <DocumentCards documents={standalone} actions={actions} fontsReady={fontsReady} onPreview={selectPreview} grouped
                onMove={ordering && !busy && standalone.length > 1 ? (from, to) => moveTemplate(group, from, to) : undefined} />
            )}
          </section>
        );
      }) : (
        <>
          {activeSeriesGroups.map((series) => (
            <LibrarySeriesGroup
              key={series.id}
              group={series}
              totalCount={fullSeriesCounts.get(series.id)}
              busy={busy}
              onExportSeries={openSeriesExport}
            >
              <DocumentCards documents={series.documents} actions={actions} fontsReady={fontsReady} onPreview={selectPreview} />
            </LibrarySeriesGroup>
          ))}
          <DocumentCards
            documents={recentFirst.filter((doc) => !groupedSeriesDocIds.has(doc.id))}
            actions={actions}
            fontsReady={fontsReady}
            onPreview={selectPreview}
          />
        </>
      )}
      {!listed.length && <p>{
        showingArchive && !search ? "No hay documentos archivados." :
        showingAi && !search ? "Todavía no hay creaciones con IA." :
        "Sin documentos que coincidan con estos filtros."
      }</p>}
      <LibraryDialogs
        preview={preview}
        previewNeighbors={previewNeighbors}
        catalogSource={catalogSource}
        seriesGroups={groupDocumentsBySeries(items).seriesGroups}
        showingArchive={showingArchive}
        fontsReady={fontsReady}
        busy={busy}
        archiveError={archiveError}
        exportDeck={exportDeck}
        editingSeries={editingSeries}
        deleting={deleting}
        onSelectPreview={selectPreview}
        onClosePreview={closePreview}
        onOpenDeck={setExportDeck}
        onCloseDeck={() => setExportDeck(undefined)}
        onEditSeries={setEditingSeries}
        onCloseSeries={() => setEditingSeries(undefined)}
        onSaveSeries={async (doc, series) => { await onUpdateSeries(doc, series); }}
        onCloseDelete={() => { if (!busy) { setDeleting(undefined); setArchiveError(""); } }}
        onDelete={(confirmation) => deleting && void manage(deleting, { action: "delete", confirmation })}
        renderPreviewActions={(doc) => (
          <DocumentActions
            doc={doc}
            {...actions}
            onOpen={(d) => { setPreview(undefined); onOpen(d); }}
            onUse={(d) => { setPreview(undefined); onUse(d); }}
          />
        )}
      />
    </main>
  );
}
