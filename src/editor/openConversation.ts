import type { ConversationRecord } from "./aiApi";

export type ChatOpenPlan =
  | { kind: "library"; documentId: string }
  | { kind: "current" }
  | { kind: "missing" };

/**
 * Decide cómo abrir un chat local sin crear un anuncio nuevo.
 * Solo abre una plantilla que ya existe en la biblioteca o el borrador local abierto.
 */
export function planChatOpen(
  row: ConversationRecord,
  libraryIds: ReadonlySet<string>,
  openId: string | null,
): ChatOpenPlan {
  const id = row.documentId ?? null;
  if (id && id === openId) return { kind: "current" };
  if (id && libraryIds.has(id)) return { kind: "library", documentId: id };
  return { kind: "missing" };
}
