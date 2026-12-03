/**
 * Tipos compartidos por el historial local de conversaciones y el modo IA BYOK en el navegador.
 */

export type ChatMessage = {
  id?: string;
  role: "user" | "assistant";
  text: string;
  preview?: string;
};

export type ChatPreview = {
  text: string;
  preview: string;
  version?: number;
};

export type PreviewPage = {
  previews: ChatPreview[];
  before: string | null;
};

export type ConversationSummary = {
  id: string;
  title: string;
  updated: string;
  hasDesign: boolean;
};

export type ConversationRecord = ConversationSummary & {
  messages: ChatMessage[];
  qroma: string | null;
  manualBase?: boolean;
  /** Enlaza el chat local con la plantilla de la biblioteca a la que pertenece. */
  documentId?: string | null;
};

export type ConversationWrite = Pick<ConversationRecord, "id"> & {
  messages?: ChatMessage[];
} & Partial<Pick<ConversationRecord, "qroma" | "manualBase" | "title">> & {
  expectedUpdated?: string;
};

/** Estructura de una idea generada para el formulario de anuncio genérico. */
export type RevisionSuggestion = {
  diseno: "revision" | "panel" | "franja" | "cartel" | "comparacion";
  formato: "skyscraper" | "cabecera" | "medio" | "footer";
  tipo: "servicio" | "producto" | "recomendación" | "tip";
  categoria: string;
  titular: string;
  apoyo: string;
  impacto: string;
  frase: string;
  foto: string;
  zoom: boolean;
  etiqueta: string;
  decision: string;
  explicacion: string;
  destaque: string;
  boton: string;
  antesFoto: string;
  antesNombre: string;
  antesDetalle: string;
  ahoraNombre: string;
  ahoraDetalle: string;
  beneficio1: string;
  beneficio2: string;
  beneficio3: string;
};

/** Reúne las miniaturas guardadas en los mensajes en orden cronológico conservando su texto. */
export function previewsOf(messages: ChatMessage[]): ChatPreview[] {
  return messages.flatMap(({ text, preview }) => preview ? [{ text, preview }] : []);
}
