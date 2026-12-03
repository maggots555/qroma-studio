import { useRef } from "react";

/** Efectos del editor necesarios para guardar un borrador local en la biblioteca. */
export type PublishPorts = {
  scratchId: () => string | null;
  scratchChatId: () => string | null;
  locked: () => boolean;
  claim: () => void;
  release: () => void;
  /** Escribe el lienzo abierto en la biblioteca local (IndexedDB). */
  saveCanvas: () => Promise<boolean>;
  /** Quita la copia privada del chat. No borra la plantilla ya aceptada. */
  clearScratchFile: (chatId: string) => Promise<void>;
  forgetScratch: () => void;
  notice: (message: string) => void;
  report: (error: unknown) => void;
};

/**
 * Publica el borrador local abierto dentro de la biblioteca del navegador.
 * Si la biblioteca acepta el guardado, limpia la copia privada de borrador del chat.
 */
export function usePublishTemplate(ports: PublishPorts) {
  const latest = useRef(ports);
  latest.current = ports;

  /**
   * Escribe el borrador local en la biblioteca.
   * Si la copia privada no se puede borrar después, la plantilla igual queda guardada y el recargo no la revive.
   */
  async function saveScratch() {
    const gate = latest.current;
    if (!gate.scratchId() || gate.locked()) return false;
    gate.claim();
    try {
      const saved = await gate.saveCanvas();
      if (!saved) return false;
      const chatId = gate.scratchChatId();
      try {
        if (chatId) await gate.clearScratchFile(chatId);
      } catch (error) {
        // La biblioteca ya aceptó la plantilla. Soltar las marcas evita que el recargo la abra como borrador.
        gate.forgetScratch();
        gate.notice("Plantilla guardada");
        gate.report(error);
        return true;
      }
      gate.forgetScratch();
      gate.notice("Plantilla guardada");
      return true;
    } finally {
      gate.release();
    }
  }

  return { publishTemplate: saveScratch, saveScratch };
}
