/**
 * Decide cuándo puede enviarse un encargo local y cuándo pedir confirmación sobre retoques manuales.
 */

/** Dice si el encargo puede enviarse en este momento. */
export function canSendNow(input: {
  hasText: boolean;
  working: boolean;
  saving: boolean;
  pendingOpen: boolean;
}) {
  return input.hasText && !input.working && !input.saving && !input.pendingOpen;
}

/** Dice si el botón de enviar debe verse bloqueado por un guardado o por cambios manuales sin confirmar. */
export function composerSendBlocked(input: {
  saving: boolean;
  changedCanvas: boolean;
}) {
  return input.saving || input.changedCanvas;
}

/**
 * Indica qué conversación debe preguntar si se conservan los cambios manuales del lienzo.
 * Devuelve el id del chat o null si no hay nada que confirmar.
 */
export function baseWaitingConfirm(input: {
  pendingOpen: string | null;
  busy: boolean;
  changedCanvas: boolean;
  conversationId: string | null;
}): string | null {
  if (input.pendingOpen !== null) return input.pendingOpen;
  if (!input.busy && input.changedCanvas) return input.conversationId;
  return null;
}

/** Decide si al abrir el chat ligado al lienzo conviene confirmar ediciones manuales previas. */
export function planBoundOpen(input: {
  hasFile: boolean;
  edited: boolean;
  canvasStill: boolean;
}): "confirm-edits" | "ready" {
  if (input.hasFile && input.edited && input.canvasStill) return "confirm-edits";
  return "ready";
}
