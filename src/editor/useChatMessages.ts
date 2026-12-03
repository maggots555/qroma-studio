import { useRef, useState } from "react";
import type { ChatMessage } from "./aiApi";

/** Maneja los mensajes abiertos del chat local y mantiene el desplazamiento al final del hilo. */
export function useChatMessages() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const latest = useRef<ChatMessage[]>([]);
  const scroll = useRef<HTMLDivElement>(null);

  /** Actualiza la vista y la referencia sincrónica que leen las operaciones asíncronas. */
  function show(next: ChatMessage[]) {
    latest.current = next;
    setMessages(next);
  }

  /** Reemplaza los mensajes mostrados al abrir otra conversación. */
  function replace(next: ChatMessage[]) {
    show(next);
  }

  /** Agrega un turno solo si su identificador aún no está en la vista. */
  function append(message: ChatMessage) {
    if (message.id && latest.current.some(({ id }) => id === message.id)) return;
    show([...latest.current, message]);
  }

  /** Lleva el scroll al final del hilo para mantener visible la última respuesta. */
  function updateScroll() {
    const node = scroll.current;
    if (!node) return;
    node.scrollTo({ top: node.scrollHeight });
  }

  return { messages, latest, replace, append, scroll, updateScroll };
}
