import { z } from "zod";
import type { TemplateDocument } from "./model";

/** Límite de caracteres por lámina para las notas del orador guardadas dentro de cada `.qroma`. */
export const speakerNotesLimit = 4000;

/** Esquema Zod compartido para validar `doc.notes` en el documento v1 y en recetas/series. */
export const speakerNotesSchema = z.string().max(speakerNotesLimit)
  .describe("Notas del orador de esta lámina (hasta 4000 caracteres). Se guardan en el .qroma y se incrustan en PowerPoint (.pptx).");

/**
 * Normaliza saltos de línea a `\n` y convierte cadenas vacías o de solo espacios en `undefined`
 * para que un documento sin notas no arrastre campos vacíos en el JSON.
 */
export function normalizeSpeakerNotes(value: string | null | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.replace(/\r\n?/g, "\n");
  return normalized.trim().length > 0 ? normalized : undefined;
}

/**
 * Devuelve una copia del documento con las notas del orador actualizadas o eliminadas.
 * Sigue el mismo patrón inmutable que `documentWithPalette` para integrarse con el historial.
 */
export function documentWithNotes(doc: TemplateDocument, notes: string | null | undefined): TemplateDocument {
  const next = { ...doc };
  const normalized = normalizeSpeakerNotes(notes);
  if (normalized !== undefined) next.notes = normalized;
  else delete next.notes;
  return next;
}

/**
 * Aplica sobre el documento las notas recibidas en una receta o serie.
 * `undefined` conserva las existentes; `null` o cadena vacía las borra.
 */
export function rememberNotes(doc: TemplateDocument, notes: string | null | undefined): void {
  if (notes === undefined) return;
  const normalized = normalizeSpeakerNotes(notes);
  if (normalized !== undefined) doc.notes = normalized;
  else delete doc.notes;
}
