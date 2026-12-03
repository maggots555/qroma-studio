import { useRef } from "react";
import type { TemplateDocument } from "./model";

/** Acciones del editor que este viaje no posee: el lienzo, el chat local y el candado compartido. */
export type ScratchDraftPorts = {
  /** El editor ya arrancó y el catálogo no está ocupado. */
  allowed: () => boolean;
  /** Otra creación, un guardado o un descarte ya tomó el candado. */
  locked: () => boolean;
  claim: () => void;
  release: () => void;
  /** Pregunta si el lienzo actual puede quedar atrás. La creación corre solo si se confirma. */
  requestLeave: (next: () => void) => void;
  closeDialog: () => void;
  enterManual: () => void;
  /** Marca el id del borrador local. null lo suelta. */
  markScratch: (id: string | null) => void;
  clearScratchChat: () => void;
  open: (document: TemplateDocument) => void;
  openLocal: (document: TemplateDocument) => Promise<string>;
  /** El lienzo sigue siendo el que se pidió. Una salida a medias no debe enganchar el chat. */
  stillOpen: (id: string) => boolean;
  rememberChat: (id: string) => void;
  /** Deja el chat local como dueño de este id, sin escribir todavía el anuncio. */
  bindLocal: (chatId: string, documentId: string) => void;
  /** Escribe el lienzo que sigue abierto, no la copia con la que empezó el clic. */
  writeLocal: (chatId: string) => Promise<void>;
  armChat: () => void;
  /** Suelta id, chat y el recuerdo de la pestaña si se cancela o falla la apertura. */
  forget: () => void;
  report: (error: unknown) => void;
};

/**
 * Abre una plantilla nueva como borrador local en IndexedDB.
 * No entra a la biblioteca hasta que la persona pulse Guardar plantilla.
 * Pide salir del lienzo actual y solo crea cuando esa salida se confirma.
 */
export function useScratchDraft(ports: ScratchDraftPorts) {
  const latest = useRef(ports);
  latest.current = ports;

  /**
   * Pide abrir el borrador con el anuncio ya armado y define si se abre directamente con chat IA.
   * No crea nada si el editor aún no está listo o si otra operación ya tomó el candado.
   */
  function beginScratch(next: TemplateDocument, chat: boolean) {
    const gate = latest.current;
    if (!gate.allowed() || gate.locked()) return;
    gate.requestLeave(() => { void createScratch(next, chat); });
  }

  /**
   * Crea el borrador local después de confirmar que no queda otro cambio sin guardar.
   * Guarda una copia privada en la conversación local para sobrevivir a una recarga de pestaña.
   */
  async function createScratch(next: TemplateDocument, chat: boolean) {
    const gate = latest.current;
    if (!gate.allowed() || gate.locked()) return;
    gate.claim();
    try {
      gate.closeDialog();
      gate.enterManual();
      gate.markScratch(next.id);
      gate.clearScratchChat();
      gate.open(next);
      const chatId = await gate.openLocal(next);
      if (!gate.stillOpen(next.id)) {
        // El lienzo ya no es este borrador. Soltar el id evita que salir lo trate como pendiente.
        gate.forget();
        return;
      }
      // La copia se escribe antes de mostrar Descartar para que un recargo recupere el borrador.
      await gate.writeLocal(chatId);
      if (!gate.stillOpen(next.id)) {
        gate.forget();
        return;
      }
      gate.bindLocal(chatId, next.id);
      // Un retoque durante la primera escritura no tenía chat todavía. Esta copia lo incluye.
      await gate.writeLocal(chatId);
      gate.rememberChat(chatId);
      if (chat) gate.armChat();
    } catch (error) {
      gate.forget();
      gate.report(error);
    } finally {
      gate.release();
    }
  }

  return { beginScratch };
}
