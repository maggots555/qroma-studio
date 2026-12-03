import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Images, MessageSquare, Trash2, X } from "lucide-react";
import { Dialog } from "./Dialogs";
import { readChatPreviews } from "./chatHistory";
import type { ChatPreview, ConversationSummary, PreviewPage } from "./aiApi";
import "./AiHistoryPanel.css";

export const aiHistoryId = "ai-chat-history";

/**
 * Lista conversaciones y sus miniaturas.
 * En el editor se abre como panel. En la pantalla Conversaciones queda fijo, sin crear un anuncio.
 */
export function AiHistoryPanel({ history, activeId, disabled, deleteDisabled, onOpen, onDelete, onClose, pageMode = false }: {
  history: ConversationSummary[];
  activeId: string | null;
  disabled: boolean;
  deleteDisabled: boolean;
  onNew?: () => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onClose?: () => void;
  /** Cuando es la pantalla de conversaciones, no se cierra ni inventa un chat nuevo. */
  pageMode?: boolean;
}) {
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<{ id: string; updated: string; page: PreviewPage | null } | null>(null);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [earlierError, setEarlierError] = useState(false);
  const earlierRequest = useRef<AbortController | null>(null);
  const [zoomed, setZoomed] = useState<{ design: ChatPreview; label: string } | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const selected = history.find(({ id }) => id === previewId);
  const updated = selected?.updated;
  // Cada lectura queda ligada a la versión de la fila para que un resultado tardío no se muestre bajo otro título.
  const result = loaded?.id === previewId && loaded.updated === updated ? loaded : null;

  useEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!previewId || updated === undefined) return;
    const controller = new AbortController();
    /** Recupera las miniaturas después de que la persona se detuvo sobre una conversación. */
    async function load(id: string, version: string) {
      try {
        const page = await readChatPreviews(id, controller.signal);
        if (!controller.signal.aborted) setLoaded({ id, updated: version, page });
      } catch {
        if (!controller.signal.aborted) setLoaded({ id, updated: version, page: null });
      }
    }
    // Recorrer rápidamente la lista no inicia una descarga por cada fila atravesada.
    const timer = window.setTimeout(() => void load(previewId, updated), 160);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
      earlierRequest.current?.abort();
      earlierRequest.current = null;
      setLoadingEarlier(false);
      setEarlierError(false);
    };
  }, [previewId, updated]);

  /** Agrega las versiones anteriores a la galería sin cambiar el chat seleccionado. */
  async function loadEarlierPreviews() {
    if (!result?.page?.before || earlierRequest.current) return;
    const controller = new AbortController();
    earlierRequest.current = controller;
    setLoadingEarlier(true);
    setEarlierError(false);
    try {
      const previous = await readChatPreviews(result.id, controller.signal);
      if (!controller.signal.aborted) {
        setLoaded({ ...result, page: { ...previous, previews: [...previous.previews, ...result.page.previews] } });
      }
    } catch {
      if (!controller.signal.aborted) setEarlierError(true);
    } finally {
      if (earlierRequest.current === controller) {
        earlierRequest.current = null;
        setLoadingEarlier(false);
      }
    }
  }

  /** Cierra el historial con Escape y deja que el diálogo de imagen maneje su propio cierre. */
  function handleKey(event: KeyboardEvent<HTMLElement>) {
    if (pageMode || event.key !== "Escape" || zoomed || !onClose) return;
    event.stopPropagation();
    onClose();
  }

  const gallery = selected && (
    <section className="ai-history-gallery" aria-label={`Diseños de ${selected.title}`}>
      <div className="ai-history-gallery-heading">
        <div><h3>Diseños del chat</h3><p title={selected.title}>{selected.title}</p></div>
        <button type="button" className="icon" aria-label="Cerrar miniaturas" onClick={() => setPreviewId(null)}><X /></button>
      </div>
      {!result ? <p className="ai-history-note" role="status">Cargando miniaturas…</p>
        : !result.page ? <p className="ai-history-note" role="status">No se pudieron cargar las miniaturas.</p>
        : result.page.previews.length === 0 ? <p className="ai-history-note">Este chat aún no tiene miniaturas.</p>
        : <div className="ai-history-designs">
          {result.page.previews.map((design, index) => {
            // La posición indica el orden de las versiones en la conversación.
            const version = design.version ?? index + 1;
            const label = `Versión ${version}`;
            return <button type="button" key={version} className="ai-history-design" title={design.text}
              onClick={() => setZoomed({ design, label })}>
              <img src={`data:image/png;base64,${design.preview}`} alt="" loading="lazy" />
              <span>{label}</span>
            </button>;
          })}
        </div>}
      {result?.page?.before && <button type="button" disabled={loadingEarlier} onClick={() => void loadEarlierPreviews()}>
        {loadingEarlier ? "Cargando diseños…" : "Cargar diseños anteriores"}
      </button>}
      {earlierError && <p className="ai-history-note" role="status">No se pudieron cargar los diseños anteriores.</p>}
    </section>
  );

  return (
    <aside id={aiHistoryId} className={pageMode ? "ai-history-panel ai-history-panel-page" : "ai-history-panel"}
      aria-labelledby="ai-history-title" onKeyDown={handleKey}>
      <header className="ai-history-heading">
        <h2 id="ai-history-title" ref={title} tabIndex={-1}>{pageMode ? "Chats guardados" : "Conversaciones"}</h2>
        {!pageMode && onClose && <button type="button" className="icon" aria-label="Cerrar historial" onClick={onClose}><X /></button>}
      </header>
      {history.length === 0 && <p className="ai-history-note">Tus conversaciones aparecerán aquí.</p>}
      <ul className="ai-history-list" aria-label="Chats guardados">
        {history.map((item) => (
          <li className="ai-history-row" key={item.id}
            onPointerEnter={(event) => { if (event.pointerType === "mouse") setPreviewId(item.id); }}>
            <button type="button" className="ai-history-title" aria-current={item.id === activeId ? "true" : undefined}
              title={item.title} disabled={disabled} onFocus={() => setPreviewId(item.id)} onClick={() => onOpen(item.id)}>
              <MessageSquare aria-hidden="true" /><span>{item.title}</span>
            </button>
            <button type="button" className="icon ai-history-show" title="Ver diseños"
              aria-label={`Ver diseños de ${item.title}`} aria-expanded={item.id === selected?.id}
              onClick={() => setPreviewId(item.id === previewId ? null : item.id)}><Images /></button>
            <button type="button" className="icon" title="Borrar chat" aria-label={`Borrar ${item.title}`}
              disabled={deleteDisabled} onClick={() => onDelete(item.id)}><Trash2 /></button>
            {pageMode && item.id === selected?.id && <div className="ai-history-row-gallery">{gallery}</div>}
          </li>
        ))}
      </ul>
      {selected && !pageMode && gallery}
      {zoomed && <Dialog title={zoomed.label} wide onClose={() => setZoomed(null)}>
        <figure className="ai-history-enlarged">
          <img src={`data:image/png;base64,${zoomed.design.preview}`} alt={`${zoomed.label} del anuncio`} />
          <figcaption>{zoomed.design.text}</figcaption>
        </figure>
      </Dialog>}
    </aside>
  );
}
