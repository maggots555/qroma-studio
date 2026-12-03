import { useEffect, useState } from "react";
import { LayoutGrid, Trash2 } from "lucide-react";
import { AiHistoryPanel } from "./AiHistoryPanel";
import { listChats, readChat, removeChat } from "./chatHistory";
import { Dialog } from "./Dialogs";
import type { ConversationSummary } from "./aiApi";
import type { TemplateDocument } from "./model";
import "./Conversations.css";

/**
 * Pantalla de conversaciones, al lado de Biblioteca.
 * Lista los chats y las plantillas. Abrir uno no enciende IA ni crea un anuncio.
 */
export function Conversations({ templates, busy, activeChatId, onOpenTemplate, onOpenChat, onDeleted }: {
  templates: TemplateDocument[];
  busy: boolean;
  activeChatId: string | null;
  onOpenTemplate: (doc: TemplateDocument) => void;
  onOpenChat: (id: string) => void;
  onDeleted: (id: string) => void;
}) {
  const [history, setHistory] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState("");
  const [pendingDelete, setPendingDelete] = useState<string | null>();
  const plantillas = templates.filter((item) => item.type === "template");

  useEffect(() => {
    let alive = true;
    /** Carga la lista al entrar. Un fallo deja el aviso y no inventa chats. */
    void listChats().then((items) => {
      if (alive) setHistory(items);
    }).catch(() => {
      if (alive) setNote("No se pudieron abrir las conversaciones.");
    }).finally(() => {
      if (alive) setLoading(false);
    });
    return () => { alive = false; };
  }, []);

  /** Pide confirmación antes de borrar. El anuncio de la biblioteca no se toca. */
  async function confirmDelete() {
    const id = pendingDelete;
    setPendingDelete(null);
    if (!id) return;
    try {
      await removeChat(id);
      setHistory((items) => items.filter((item) => item.id !== id));
      onDeleted(id);
    } catch (error) {
      setNote(error instanceof Error ? error.message : "No se pudo borrar la conversación.");
    }
  }

  /** Abre el chat elegido. El editor decide si muestra el hilo o el anuncio, sin crear otro lienzo. */
  async function openChat(id: string) {
    setNote("");
    try {
      const row = await readChat(id);
      if (!row) {
        setNote("No se encontró la conversación.");
        return;
      }
      onOpenChat(id);
    } catch (error) {
      setNote(error instanceof Error ? error.message : "No se pudo abrir la conversación.");
    }
  }

  return (
    <main className="conversations" aria-label="Conversaciones">
      <header className="conversations-head">
        <div>
          <h1>Conversaciones</h1>
          <p>Cada plantilla guarda su chat. IA lo muestra; A mano deja mover el anuncio. Ninguno de los dos crea un lienzo.</p>
        </div>
      </header>
      {note && <p className="conversations-note" role="status">{note}</p>}
      <div className="conversations-body">
        <section className="conversations-chats" aria-label="Lista de chats">
          {loading ? <p className="conversations-note">Cargando conversaciones…</p> : (
            <AiHistoryPanel pageMode history={history} activeId={activeChatId} disabled={busy}
              deleteDisabled={busy} onOpen={(id) => void openChat(id)} onDelete={setPendingDelete} />
          )}
        </section>
        <section className="conversations-templates" aria-labelledby="conversations-templates-title">
          <h2 id="conversations-templates-title"><LayoutGrid aria-hidden="true" /> Plantillas</h2>
          <p>Las mismas de la biblioteca. Abrirlas deja el chat listo y el lienzo a mano.</p>
          {plantillas.length === 0 ? <p className="conversations-note">Todavía no hay plantillas.</p> : (
            <ul>
              {plantillas.map((doc) => (
                <li key={doc.id}>
                  <button type="button" disabled={busy} onClick={() => onOpenTemplate(doc)}>
                    <span>{doc.name}</span>
                    <small>{doc.width} × {doc.height} px</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {pendingDelete && (
        <Dialog title="Borrar conversación" onClose={() => setPendingDelete(null)}>
          <p>¿Borrar esta conversación? El anuncio de la biblioteca no se toca.</p>
          <div className="action-row">
            <button type="button" onClick={() => setPendingDelete(null)}>Cancelar</button>
            <button type="button" className="primary" onClick={() => void confirmDelete()}>
              <Trash2 aria-hidden="true" /> Borrar
            </button>
          </div>
        </Dialog>
      )}
    </main>
  );
}
