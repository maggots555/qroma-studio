/**
 * Guarda y lee el historial de conversaciones de IA y borradores en IndexedDB del navegador.
 */

import {
  previewsOf,
  type ChatMessage,
  type ConversationRecord,
  type ConversationSummary,
  type ConversationWrite,
  type PreviewPage,
} from "./aiApi";
import { localDatabase } from "./database";
import type { TemplateDocument } from "./model";

const openKey = "qroma-ai-open";
const scratchKey = "qroma-scratch";
const editorClosedKey = "qroma-editor-closed";
const maxQroma = 8_000_000;
// Las escrituras de una misma conversación salen en orden para evitar sobrescrituras en la pestaña.
const pendingWrites = new Map<string, Promise<void>>();

type LocalConversation = {
  id: string;
  title: string;
  updated: string;
  messages: ChatMessage[];
  qroma: string | null;
  manualBase?: boolean;
  // Liga el chat a una plantilla sin meter ese dato en el JSON del anuncio.
  documentId?: string;
  // El anuncio todavía no está en la biblioteca. Sirve para recuperarlo al recargar.
  scratch?: TemplateDocument;
};

/** Recuerda qué chat estaba abierto en esta pestaña para reabrirlo al recargar. */
export function rememberOpen(id: string | null) {
  if (id) sessionStorage.setItem(openKey, id);
  else sessionStorage.removeItem(openKey);
}

/** Devuelve el identificador del chat que esta pestaña dejó abierto. */
export function rememberedOpen() {
  return sessionStorage.getItem(openKey);
}

/** Crea una clave nueva para una conversación local. */
export function newConversationId() {
  return crypto.randomUUID();
}

/** El primer encargo nombra la conversación en la lista. */
function titleOf(messages: ChatMessage[]) {
  return messages.find((message) => message.role === "user")?.text.slice(0, 80) || "Conversación";
}

/** Abre el almacén local conversations en IndexedDB. */
async function localStore(mode: IDBTransactionMode) {
  const db = await localDatabase();
  return db.transaction("conversations", mode).objectStore("conversations");
}

/** Lista los chats locales ordenados del más reciente al más antiguo (máximo 30). */
export async function listChats(): Promise<ConversationSummary[]> {
  const store = await localStore("readonly");
  const rows = await new Promise<LocalConversation[]>((resolve, reject) => {
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result as LocalConversation[]);
    request.onerror = () => reject(request.error);
  });
  return rows
    .sort((left, right) => right.updated.localeCompare(left.updated))
    .slice(0, 30)
    .map((row) => ({
      id: row.id,
      title: row.title,
      updated: row.updated,
      hasDesign: Boolean(row.qroma),
    }));
}

/** Lee una conversación local completa tras esperar cualquier escritura pendiente en esta pestaña. */
export async function readChat(id: string): Promise<ConversationRecord | null> {
  await pendingWrites.get(id)?.catch(() => {});
  const store = await localStore("readonly");
  const row = await new Promise<LocalConversation | undefined>((resolve, reject) => {
    const request = store.get(id);
    request.onsuccess = () => resolve(request.result as LocalConversation | undefined);
    request.onerror = () => reject(request.error);
  });
  if (!row) return null;
  return { ...row, hasDesign: Boolean(row.qroma) };
}

/** Recupera las miniaturas de una conversación local. */
export async function readChatPreviews(id: string, signal: AbortSignal): Promise<PreviewPage> {
  await pendingWrites.get(id)?.catch(() => {});
  signal.throwIfAborted();
  const row = await readChat(id);
  return { previews: previewsOf(row?.messages ?? []), before: null };
}

/** Guarda el chat local en una transacción. Omite qroma para conservarlo o manda null para quitarlo. */
async function writeLocal(record: ConversationWrite) {
  // El límite corresponde al ZIP. Cada cuatro caracteres en base64 representan hasta tres bytes.
  if (record.qroma) {
    const padding = record.qroma.endsWith("==") ? 2 : record.qroma.endsWith("=") ? 1 : 0;
    if (record.qroma.length * 3 / 4 - padding > maxQroma) {
      throw Error("Ese diseño es demasiado grande para el historial.");
    }
  }
  const store = await localStore("readwrite");
  await new Promise<void>((resolve, reject) => {
    const transaction = store.transaction;
    const read = store.get(record.id);
    /** Actualiza el registro mientras la transacción mantiene lectura y escritura juntas. */
    function updateRow() {
      const previous = read.result as LocalConversation | undefined;
      if (record.expectedUpdated !== undefined && previous?.updated !== record.expectedUpdated) {
        reject(Error("La conversación cambió. Vuelve a conservar tus cambios."));
        return;
      }
      const qroma = record.qroma === undefined ? previous?.qroma ?? null : record.qroma;
      const messages = record.messages ?? previous?.messages ?? [];
      const row: LocalConversation = {
        id: record.id,
        title: record.title ?? titleOf(messages),
        updated: new Date().toISOString(),
        messages,
        qroma,
        manualBase: Boolean(qroma && (record.manualBase ?? previous?.manualBase)),
        // Un guardado del chat no debe soltar la plantilla a la que ya pertenecía.
        documentId: previous?.documentId,
        scratch: previous?.scratch,
      };
      store.put(row);
    }
    read.onsuccess = updateRow;
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });
}

/** Serializa los guardados de la misma conversación para evitar carreras dentro de la pestaña. */
export async function saveChat(record: ConversationWrite) {
  const previous = pendingWrites.get(record.id) ?? Promise.resolve();
  const write = previous.catch(() => {}).then(() => writeLocal(record));
  const settled = write.then(() => {}, () => {});
  pendingWrites.set(record.id, settled);
  try {
    await write;
  } finally {
    if (pendingWrites.get(record.id) === settled) pendingWrites.delete(record.id);
  }
}

/** Borra una conversación local sin tocar los documentos guardados en la biblioteca. */
export async function removeChat(id: string) {
  await pendingWrites.get(id)?.catch(() => {});
  const store = await localStore("readwrite");
  await new Promise<void>((resolve, reject) => {
    const request = store.delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
  if (rememberedOpen() === id) rememberOpen(null);
}

/** Busca el chat local de una plantilla sin crear uno nuevo. */
export async function conversationIdForDocument(documentId: string) {
  const store = await localStore("readonly");
  const rows = await new Promise<LocalConversation[]>((resolve, reject) => {
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result as LocalConversation[]);
    request.onerror = () => reject(request.error);
  });
  return rows
    .filter((row) => row.documentId === documentId)
    .sort((left, right) => right.updated.localeCompare(left.updated))[0]?.id ?? null;
}

/**
 * Reserva la conversación local de una plantilla en este navegador.
 * No abre el chat ni crea otro anuncio: solo deja el hilo listo para cuando se active IA.
 */
export async function ensureLocalConversation(documentId: string, title: string) {
  const store = await localStore("readwrite");
  const id = await new Promise<string>((resolve, reject) => {
    const transaction = store.transaction;
    let chosen = "";
    const read = store.getAll();
    read.onsuccess = () => {
      const rows = (read.result as LocalConversation[])
        .filter((row) => row.documentId === documentId)
        .sort((left, right) => right.updated.localeCompare(left.updated));
      if (rows[0]) {
        chosen = rows[0].id;
        return;
      }
      chosen = newConversationId();
      const row: LocalConversation = {
        id: chosen,
        title: title.trim().slice(0, 80) || "Conversación",
        updated: new Date().toISOString(),
        messages: [],
        qroma: null,
        documentId,
      };
      store.put(row);
    };
    read.onerror = () => reject(read.error);
    transaction.oncomplete = () => resolve(chosen);
    transaction.onabort = () => reject(transaction.error);
  });
  rememberOpen(id);
  return id;
}

/** Recuerda el borrador local de esta pestaña para recuperarlo al recargar. */
export function rememberScratch(id: string | null) {
  if (id) sessionStorage.setItem(scratchKey, id);
  else sessionStorage.removeItem(scratchKey);
}

/** Devuelve el chat del borrador que esta pestaña dejó sin guardar. */
export function rememberedScratch() {
  return sessionStorage.getItem(scratchKey);
}

/** Recuerda que esta pestaña cerró el Editor a propósito para no abrir una muestra sola al recargar. */
export function rememberEditorClosed(closed: boolean) {
  if (closed) sessionStorage.setItem(editorClosedKey, "1");
  else sessionStorage.removeItem(editorClosedKey);
}

/** Indica si esta pestaña dejó el Editor cerrado a propósito. */
export function editorWasClosed() {
  return sessionStorage.getItem(editorClosedKey) === "1";
}

/** Guarda o quita el anuncio del borrador local sin publicarlo en la biblioteca. */
export async function writeLocalScratch(id: string, document: TemplateDocument | null) {
  const store = await localStore("readwrite");
  await new Promise<void>((resolve, reject) => {
    const transaction = store.transaction;
    const read = store.get(id);
    read.onsuccess = () => {
      const previous = read.result as LocalConversation | undefined;
      if (!previous) return;
      const next: LocalConversation = { ...previous, scratch: document ?? undefined, updated: new Date().toISOString() };
      if (!document) delete next.scratch;
      store.put(next);
    };
    read.onerror = () => reject(read.error);
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });
}

/** Lee el anuncio de un borrador local. Devuelve null si ya se guardó o se descartó. */
export async function readLocalScratch(id: string) {
  const store = await localStore("readonly");
  const row = await new Promise<LocalConversation | undefined>((resolve, reject) => {
    const request = store.get(id);
    request.onsuccess = () => resolve(request.result as LocalConversation | undefined);
    request.onerror = () => reject(request.error);
  });
  return row?.scratch ?? null;
}
