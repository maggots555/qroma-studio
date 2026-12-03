import { useRef, useState } from "react";
import { UnsavedLeaveDialog } from "./Dialogs";
import type { TemplateDocument } from "./model";
import type { UnsavedKind } from "./unsavedLeave";

/** Acciones del editor que este viaje no posee: guardar, reintentar o revertir el cambio local. */
export type UnsavedLeavePorts = {
  /** Otra salida, una creación o el catálogo ya ocupan el editor. */
  blocked: () => boolean;
  /** Espera las escrituras locales pendientes antes de decidir si se puede salir. */
  settle: () => Promise<void>;
  /** Motivo actual. Se lee después de esperar, porque el lienzo puede haberse confirmado mientras tanto. */
  kind: () => UnsavedKind | null;
  saveScratch: () => Promise<boolean>;
  retrySave: () => Promise<boolean>;
  discardScratch: () => Promise<boolean>;
  revert: () => Promise<boolean>;
};

/**
 * Pregunta antes de dejar el lienzo si el cambio todavía no se guardó en la biblioteca local.
 * Guarda la acción elegida y solo la ejecuta cuando guardar o descartar se confirma.
 */
export function useUnsavedLeave(ports: UnsavedLeavePorts) {
  const latest = useRef(ports);
  latest.current = ports;
  const [intent, setIntent] = useState<(() => void) | null>(null);
  const [hold, setHold] = useState<UnsavedKind | null>(null);
  const [busy, setBusy] = useState(false);
  // El aviso llega en el siguiente render. Esta marca cierra la puerta desde el primer clic, también durante la espera.
  const held = useRef(false);
  // El botón se deshabilita en el siguiente render. Esta marca corta un segundo clic del mismo instante.
  const busyRef = useRef(false);

  /** Suelta la puerta y cierra el aviso cuando la acción termina o se cancela. */
  function release() {
    held.current = false;
    setIntent(null);
    setHold(null);
  }

  /** Sale de inmediato si ya está guardado. Si no, abre el aviso y espera confirmación. */
  async function requestLeave(next: () => void) {
    if (held.current || latest.current.blocked()) return;
    held.current = true;
    try {
      await latest.current.settle();
      const kind = latest.current.kind();
      if (kind) {
        setHold(kind);
        // setState trata una función como receta. Se envuelve para guardar la acción, no para ejecutarla.
        setIntent(() => next);
        return;
      }
      held.current = false;
      next();
    } catch (error) {
      held.current = false;
      throw error;
    }
  }

  /** Cierra el aviso y permanece en el lienzo. */
  function cancelLeave() {
    if (busyRef.current) return;
    release();
  }

  /** Elige el guardado correspondiente: borrador nuevo entra a biblioteca; fallo o cambio local reintenta guardado. */
  function saveFor(kind: UnsavedKind) {
    const gate = latest.current;
    if (kind === "scratch") return gate.saveScratch();
    return gate.retrySave();
  }

  /** Guarda el cambio pendiente y, si se confirmó, continúa hacia el menú elegido. */
  async function saveThenLeave() {
    const next = intent;
    const kind = latest.current.kind();
    if (!next || !kind || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const saved = await saveFor(kind);
      // Si después de escribir sigue habiendo un cambio pendiente, el aviso permanece.
      if (!saved || latest.current.kind()) return;
      release();
      next();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  /** Descarta el borrador o revierte al último guardado local y continúa hacia el menú elegido. */
  async function discardThenLeave() {
    const next = intent;
    const kind = latest.current.kind();
    if (!next || !kind || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const dropped = kind === "scratch" ? await latest.current.discardScratch() : await latest.current.revert();
      if (!dropped || latest.current.kind()) return;
      release();
      next();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const dialog = intent && hold ? (
    <UnsavedLeaveDialog
      kind={hold}
      busy={busy}
      onClose={cancelLeave}
      onSave={() => void saveThenLeave()}
      onDiscard={() => void discardThenLeave()}
    />
  ) : null;

  return { requestLeave, dialog };
}

/**
 * Vuelve el lienzo a la última plantilla confirmada en la biblioteca local.
 * No borra la conversación ni la tarjeta de la biblioteca.
 */
export async function revertCanvasToConfirmed(input: {
  saved: TemplateDocument | undefined;
  clearFailed: (id: string) => void;
  remember: (document: TemplateDocument) => void;
  showSaved: (document: TemplateDocument) => void;
  clearHistory: () => void;
}) {
  const saved = input.saved;
  if (!saved) return false;
  input.clearFailed(saved.id);
  input.remember(saved);
  input.showSaved(saved);
  input.clearHistory();
  return true;
}
