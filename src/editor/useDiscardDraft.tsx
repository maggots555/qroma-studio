import { useRef, useState } from "react";
import { Dialog } from "./Dialogs";

/** Efectos del editor necesarios para descartar un borrador local no publicado. */
export type DiscardDraftPorts = {
  locked: () => boolean;
  claim: () => void;
  release: () => void;
  /** Chat local dueño del borrador abierto. */
  scratchChat: () => string | null;
  scratchId: () => string | null;
  clearScratchId: () => void;
  inLibrary: (id: string) => boolean;
  removeChat: (id: string) => Promise<void>;
  forgetScratch: () => void;
  enterManual: () => void;
  closeEditor: () => void;
  showLibrary: () => void;
  notice: (message: string) => void;
  report: (error: unknown) => void;
};

/**
 * Pregunta antes de descartar un borrador local y, si se confirma, borra su chat y cierra el editor.
 * Una plantilla ya guardada en la biblioteca nunca se toca con este flujo.
 */
export function useDiscardDraft(ports: DiscardDraftPorts) {
  const latest = useRef(ports);
  latest.current = ports;
  const [open, setOpen] = useState(false);

  /** Abre el diálogo de confirmación sin borrar todavía el borrador. */
  function requestDiscard() {
    setOpen(true);
  }

  /** Cierra el aviso y conserva el borrador abierto. */
  function cancelDiscard() {
    setOpen(false);
  }

  /**
   * Borra el borrador no guardado y su conversación local.
   * Si goLibrary es falso, quien llamó decide a qué vista navegar después.
   */
  async function discardScratch(goLibrary = true) {
    const gate = latest.current;
    if (gate.locked() || !gate.scratchChat()) return false;
    gate.claim();
    setOpen(false);
    try {
      const chatId = gate.scratchChat();
      const docId = gate.scratchId();
      if (chatId) await gate.removeChat(chatId);
      if (docId && !gate.inLibrary(docId)) gate.clearScratchId();
      gate.forgetScratch();
      gate.enterManual();
      gate.closeEditor();
      if (goLibrary) gate.showLibrary();
      gate.notice("Borrador descartado");
      return true;
    } catch (error) {
      gate.report(error);
      return false;
    } finally {
      gate.release();
    }
  }

  const dialog = open ? (
    <Dialog title="Descartar borrador" onClose={cancelDiscard}>
      <p>Se borra este borrador y su conversación. Una plantilla ya guardada no se toca.</p>
      <div className="dialog-actions">
        <button type="button" onClick={cancelDiscard}>Cancelar</button>
        <button type="button" className="primary" onClick={() => void discardScratch()}>Descartar borrador</button>
      </div>
    </Dialog>
  ) : null;

  return { requestDiscard, discardScratch, dialog };
}
