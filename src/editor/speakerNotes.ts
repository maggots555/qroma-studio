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

/** Ritmo promedio de presentación en español/inglés (palabras por minuto) para estimar el tiempo hablado. */
export const defaultWordsPerMinute = 130;

/** Resumen del tiempo estimado de charla de una lámina a partir de sus notas del orador. */
export type SpeakingTimeEstimate = {
  words: number;
  seconds: number;
  formatted: string;
};

/** Resumen agregado del tiempo estimado de charla de una serie completa. */
export type SeriesSpeakingTimeEstimate = SpeakingTimeEstimate & {
  wordsPerMinute: number;
  slidesWithNotes: number;
  totalSlides: number;
};

/** Cuenta palabras reales dentro de unas notas del orador (ignora saltos y espacios repetidos). */
export function countSpeakerWords(notes: string | null | undefined): number {
  const normalized = normalizeSpeakerNotes(notes);
  if (!normalized) return 0;
  return normalized.trim().split(/\s+/u).filter(Boolean).length;
}

/** Formatea una duración en segundos como texto breve en español (p. ej. `"45 s"` o `"2 min 15 s"`). */
export function formatSpeakingDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  if (safe < 60) return `${safe} s`;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return secs > 0 ? `${mins} min ${secs} s` : `${mins} min`;
}

/**
 * Estima cuánto tiempo tardará el orador en leer en voz alta las notas de una lámina
 * al ritmo indicado (`defaultWordsPerMinute = 130` pal./min).
 */
export function estimateSpeakingTime(
  notes: string | null | undefined,
  wordsPerMinute = defaultWordsPerMinute,
): SpeakingTimeEstimate {
  const words = countSpeakerWords(notes);
  const rate = Number.isFinite(wordsPerMinute) && wordsPerMinute > 0 ? wordsPerMinute : defaultWordsPerMinute;
  const seconds = words > 0 ? Math.ceil((words / rate) * 60) : 0;
  return { words, seconds, formatted: formatSpeakingDuration(seconds) };
}

/**
 * Suma palabras y duración estimada de todas las láminas de una serie o selección.
 * Devuelve el conteo total junto con cuántas láminas tienen notas del orador.
 */
export function estimateSeriesSpeakingTime(
  notesList: readonly (string | null | undefined)[],
  wordsPerMinute = defaultWordsPerMinute,
): SeriesSpeakingTimeEstimate {
  const rate = Number.isFinite(wordsPerMinute) && wordsPerMinute > 0 ? wordsPerMinute : defaultWordsPerMinute;
  let words = 0;
  let slidesWithNotes = 0;
  for (const notes of notesList) {
    const count = countSpeakerWords(notes);
    if (count > 0) {
      words += count;
      slidesWithNotes += 1;
    }
  }
  const seconds = words > 0 ? Math.ceil((words / rate) * 60) : 0;
  return {
    words,
    seconds,
    formatted: formatSpeakingDuration(seconds),
    wordsPerMinute: rate,
    slidesWithNotes,
    totalSlides: notesList.length,
  };
}
