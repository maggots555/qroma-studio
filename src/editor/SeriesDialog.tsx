import { useState } from "react";
import { Layers } from "lucide-react";
import { Dialog } from "./Dialogs";
import {
  buildSeriesSlug,
  inferSeriesName,
  nextSeriesOrder,
  seriesOrderLimits,
  type DocumentSeries,
  type DocumentSeriesGroup,
} from "./documentSeries";
import { uid, type TemplateDocument } from "./model";
import "./SeriesDialog.css";

/**
 * Diálogo para asignar, cambiar de orden o retirar una plantilla/pieza de una serie
 * directamente desde la Biblioteca, sin depender de recetas ni del MCP.
 */
export function SeriesDialog({
  doc,
  catalog,
  seriesGroups,
  busy,
  onSave,
  onClose,
}: {
  doc: TemplateDocument;
  catalog: readonly TemplateDocument[];
  seriesGroups: readonly DocumentSeriesGroup<TemplateDocument>[];
  busy: boolean;
  onSave: (series: DocumentSeries | undefined) => Promise<void>;
  onClose: () => void;
}) {
  const initialChoice = doc.series
    ? seriesGroups.some((g) => g.id === doc.series?.id) ? doc.series.id : "__new__"
    : "__new__";
  const [choice, setChoice] = useState<string>(initialChoice);
  const [name, setName] = useState<string>(doc.series?.name ?? inferSeriesName(doc.name));
  const [order, setOrder] = useState<number>(doc.series?.order ?? 1);
  const [error, setError] = useState("");

  /** Ajusta el nombre y sugiere el siguiente orden libre al elegir una serie existente. */
  function handleChoiceChange(nextChoice: string) {
    setChoice(nextChoice);
    setError("");
    if (nextChoice === "__new__") {
      setName(doc.series?.name ?? inferSeriesName(doc.name));
      setOrder(doc.series?.order ?? 1);
      return;
    }
    const existing = seriesGroups.find((group) => group.id === nextChoice);
    if (existing) {
      setName(existing.name);
      if (doc.series?.id !== existing.id) {
        setOrder(nextSeriesOrder(existing.id, catalog));
      } else {
        setOrder(doc.series.order);
      }
    }
  }

  /** Valida el nombre y orden de la serie y guarda los cambios en la Biblioteca. */
  async function handleSave() {
    if (busy) return;
    const cleanName = name.trim();
    if (!cleanName) {
      setError("Escribe un nombre para la serie.");
      return;
    }
    if (!Number.isInteger(order) || order < seriesOrderLimits.min || order > seriesOrderLimits.max) {
      setError(`El orden debe estar entre ${seriesOrderLimits.min} y ${seriesOrderLimits.max}.`);
      return;
    }
    setError("");
    const id = choice === "__new__"
      ? (doc.series?.id ?? `${buildSeriesSlug(cleanName).slice(0, 48)}-${uid().slice(0, 8)}`)
      : choice;
    try {
      await onSave({ id, name: cleanName, order });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo actualizar la serie.");
    }
  }

  /** Quita el vínculo de serie para dejar la lámina como diseño independiente. */
  async function handleRemove() {
    if (busy) return;
    setError("");
    try {
      await onSave(undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo quitar la serie.");
    }
  }

  return (
    <Dialog
      title="Serie de láminas"
      titleVisual={<Layers size={18} aria-hidden="true" />}
      onClose={() => { if (!busy) onClose(); }}
    >
      <div className="series-dialog-form">
        <p className="series-dialog-note">
          Asigna «{doc.name}» a una serie para agruparla en la Biblioteca y exportarla en PDF o PowerPoint.
        </p>

        {seriesGroups.length > 0 && (
          <label>
            Serie
            <select
              aria-label="Elegir serie"
              value={choice}
              disabled={busy}
              onChange={(event) => handleChoiceChange(event.target.value)}
            >
              <option value="__new__">Crear nueva serie…</option>
              {seriesGroups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name} ({group.documents.length} {group.documents.length === 1 ? "lámina" : "láminas"})
                </option>
              ))}
            </select>
          </label>
        )}

        <label>
          Nombre de la serie
          <input
            type="text"
            maxLength={160}
            disabled={busy || (choice !== "__new__" && doc.series?.id !== choice)}
            value={name}
            onChange={(event) => { setName(event.target.value); setError(""); }}
            placeholder="Ej. Guía semanal"
          />
        </label>

        <label>
          Orden dentro de la serie
          <input
            type="number"
            min={seriesOrderLimits.min}
            max={seriesOrderLimits.max}
            disabled={busy}
            value={order}
            onChange={(event) => { setOrder(event.target.valueAsNumber); setError(""); }}
          />
        </label>

        {error && <p className="series-dialog-error" role="alert">{error}</p>}

        <div className="dialog-actions">
          {doc.series && (
            <button type="button" disabled={busy} onClick={() => void handleRemove()}>
              Quitar de la serie
            </button>
          )}
          <button type="button" disabled={busy} onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="primary" disabled={busy} onClick={() => void handleSave()}>
            Guardar serie
          </button>
        </div>
      </div>
    </Dialog>
  );
}
