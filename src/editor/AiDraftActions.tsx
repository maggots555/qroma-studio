import { Save, Trash2 } from "lucide-react";
import "./AiDraftActions.css";

/** Confirma el guardado en la biblioteca o descarta un borrador local no publicado. */
export function AiDraftActions({ publishing, saved, disabled, canDiscard, onPublish, onDiscard }: {
  publishing: boolean;
  saved: boolean;
  disabled: boolean;
  canDiscard: boolean;
  onPublish: () => void;
  onDiscard: () => void;
}) {
  return (
    <div className="ai-draft-actions" role="group" aria-label="Plantilla en trabajo">
      <button type="button" className="primary" disabled={disabled || publishing || saved} onClick={onPublish}>
        <Save aria-hidden="true" /> {publishing ? "Guardando plantilla…" : "Guardar plantilla"}
      </button>
      {canDiscard && <button type="button" disabled={disabled || publishing} onClick={onDiscard}>
        <Trash2 aria-hidden="true" /> Descartar borrador
      </button>}
    </div>
  );
}
