import type { TemplateDocument } from "./model";
import { defaultWordsPerMinute, estimateSpeakingTime, speakerNotesLimit } from "./speakerNotes";

/**
 * Panel plegable del inspector para editar las notas del orador de la lámina abierta.
 * Las notas se guardan dentro del archivo `.qroma` (`doc.notes`), comparten el historial
 * de deshacer/rehacer y se exportan automáticamente como notas de diapositiva en PowerPoint (`.pptx`).
 */
export function SpeakerNotesFields({
  doc,
  onChange,
}: {
  doc: TemplateDocument;
  onChange: (notes: string | null) => void;
}) {
  const value = doc.notes ?? "";
  const estimate = estimateSpeakingTime(value);
  const summary = estimate.words > 0 ? `~${estimate.formatted} · ${estimate.words} pal.` : "Sin notas";

  return (
    <details className="section" open={value.trim().length > 0 ? undefined : false}>
      <summary>
        Notas del orador
        <span>{summary}</span>
      </summary>
      <div className="section-body">
        <p>Se guardan dentro de este .qroma y aparecen en la vista de presentador al exportar a PowerPoint (.pptx). Tiempo estimado a {defaultWordsPerMinute} pal./min.</p>
        <label>
          Guion o apuntes de la lámina
          <textarea
            aria-label="Notas del orador"
            rows={4}
            maxLength={speakerNotesLimit}
            placeholder="Escribe aquí lo que quieres decir al presentar esta lámina…"
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
        </label>
        {value.length > 0 && (
          <button type="button" onClick={() => onChange(null)}>
            Limpiar notas
          </button>
        )}
      </div>
    </details>
  );
}
