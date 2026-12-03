import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Dialog } from "./Dialogs";
import type { TemplateDocument } from "./model";
import { deleteConfirmation } from "./documentArchive";

/** Pide la confirmación exacta para una plantilla o pieza y muestra cualquier error del borrado. */
export function DeleteDocumentDialog({ doc, busy, error, onClose, onDelete }: {
  doc: TemplateDocument;
  busy: boolean;
  error: string;
  onClose: () => void;
  onDelete: (confirmation: string) => void;
}) {
  const [confirmation, setConfirmation] = useState("");
  // Las mayúsculas y cada carácter deben coincidir. Tampoco se aceptan espacios alrededor.
  const confirmed = confirmation === deleteConfirmation;
  return <Dialog title={doc.type === "piece" ? "Eliminar pieza" : "Eliminar plantilla"} onClose={onClose}>
    <form onSubmit={(event) => {
      event.preventDefault();
      if (confirmed && !busy) onDelete(confirmation);
    }}>
      <p className="delete-template-copy">Se borrará <strong>«{doc.name}»</strong> de forma permanente.</p>
      <label>
        <span>Escribe <strong>{deleteConfirmation}</strong> para confirmar.</span>
        <input type="text" value={confirmation} onChange={(event) => setConfirmation(event.target.value)}
          autoComplete="off" autoCapitalize="none" spellCheck={false} disabled={busy} />
      </label>
      {error && <p className="archive-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" onClick={onClose} disabled={busy}>Cancelar</button>
        <button type="submit" className="danger-action" disabled={!confirmed || busy}>
          <Trash2 /> {busy ? "Eliminando…" : "Eliminar definitivamente"}
        </button>
      </div>
    </form>
  </Dialog>;
}
