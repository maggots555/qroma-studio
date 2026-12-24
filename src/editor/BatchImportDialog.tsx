import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, FileUp, Layers } from "lucide-react";
import {
  defaultBatchSeriesMode,
  detectBatchSeriesName,
  formatBatchImportSummary,
  planBatchSeriesAssignment,
  type BatchImportFailure,
  type BatchSeriesMode,
} from "./batchImport";
import { commitBatchQroma, inspectBatchQroma, type StagedBatchItem } from "./batchImportStorage";
import { Dialog } from "./Dialogs";
import { buildSeriesSlug } from "./documentSeries";
import { moveSlideOrder } from "./exportDeck";
import { uid, type TemplateDocument } from "./model";
import "./BatchImportDialog.css";

/**
 * Diálogo modal para importar varios archivos `.qroma` en lote hacia la Biblioteca local.
 * Valida todo antes de guardar, muestra errores individuales y permite conservar la serie
 * que ya traían los archivos o agruparlos como una nueva serie ordenada.
 */
export function BatchImportDialog({
  files,
  onClose,
  onComplete,
}: {
  files: readonly File[];
  onClose: () => void;
  onComplete: (saved: TemplateDocument[], summary: string, failures: BatchImportFailure[]) => void;
}) {
  const [phase, setPhase] = useState<"reading" | "ready" | "saving">("reading");
  const [progress, setProgress] = useState(`Leyendo archivos 1 de ${files.length}…`);
  const [validItems, setValidItems] = useState<StagedBatchItem[]>([]);
  const [failures, setFailures] = useState<BatchImportFailure[]>([]);
  const [mode, setMode] = useState<BatchSeriesMode>("group-missing");
  const [seriesName, setSeriesName] = useState("Serie importada");
  const [newSeriesId, setNewSeriesId] = useState(() => `serie-${uid().slice(0, 8)}`);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setPhase("reading");
    setError("");
    void inspectBatchQroma(files, (done, total) => {
      if (cancelled) return;
      if (done < total) setProgress(`Leyendo archivo ${done + 1} de ${total}…`);
    }).then(({ valid, failed }) => {
      if (cancelled) return;
      setValidItems(valid);
      setFailures(failed);
      if (valid.length > 0) {
        const suggested = detectBatchSeriesName(
          valid.map((item) => ({
            fileName: item.fileName,
            docName: item.doc.name,
            series: item.doc.series,
          })),
        );
        setSeriesName(suggested);
        setMode(defaultBatchSeriesMode(valid));
        setNewSeriesId(`${buildSeriesSlug(suggested).slice(0, 48)}-${uid().slice(0, 8)}`);
      }
      setProgress("");
      setPhase("ready");
    });
    return () => { cancelled = true; };
  }, [files]);

  const someHaveSeries = validItems.some((item) => Boolean(item.doc.series));
  const someMissingSeries = validItems.some((item) => !item.doc.series);
  const allHaveSeries = validItems.length > 0 && validItems.every((item) => Boolean(item.doc.series));
  const busy = phase === "reading" || phase === "saving";

  /** Reordena los archivos del lote antes de guardarlos en la Biblioteca. */
  function moveItem(index: number, delta: -1 | 1) {
    if (busy) return;
    setValidItems((current) => {
      const nextIds = moveSlideOrder(current.map((item) => item.key), index, delta);
      const byKey = new Map(current.map((item) => [item.key, item]));
      return nextIds.map((key) => byKey.get(key)!).filter(Boolean);
    });
  }

  /** Confirma el guardado en IndexedDB con las opciones de serie elegidas y reporta el resultado. */
  async function handleImport() {
    if (busy || !validItems.length) return;
    const cleanName = seriesName.trim();
    if (mode !== "preserve" && !cleanName) {
      setError("Escribe un nombre para la serie antes de importar.");
      return;
    }
    setPhase("saving");
    setError("");
    setProgress(`Guardando diseño 1 de ${validItems.length}…`);
    const seriesMap = planBatchSeriesAssignment(validItems, {
      mode,
      seriesId: mode === "preserve" ? newSeriesId : `${buildSeriesSlug(cleanName).slice(0, 48)}-${newSeriesId.slice(-8)}`,
      seriesName: cleanName || "Serie importada",
    });
    const result = await commitBatchQroma(validItems, seriesMap, (done, total) => {
      if (done < total) setProgress(`Guardando diseño ${done + 1} de ${total}…`);
    });
    const allFailures = [...failures, ...result.failed];
    const summary = formatBatchImportSummary(result.saved.length, allFailures.length);
    onComplete(result.saved, summary, allFailures);
  }

  return (
    <Dialog
      title="Importar archivos .qroma"
      titleVisual={<FileUp size={18} aria-hidden="true" />}
      onClose={() => { if (!busy) onClose(); }}
      wide
    >
      <div className="batch-import-form">
        {phase === "reading" && (
          <p className="batch-import-note" role="status">{progress}</p>
        )}

        {failures.length > 0 && (
          <div className="batch-import-errors" role="alert">
            <strong>
              {failures.length === 1
                ? "1 archivo no se pudo leer y se omitirá:"
                : `${failures.length} archivos no se pudieron leer y se omitirán:`}
            </strong>
            <ul>
              {failures.map((item, idx) => (
                <li key={`${idx}-${item.fileName}`}>
                  <span>{item.fileName}</span>: {item.error}
                </li>
              ))}
            </ul>
          </div>
        )}

        {phase !== "reading" && validItems.length > 0 && (
          <>
            <div className="batch-import-series-options">
              <p className="batch-import-note">
                <Layers size={13} aria-hidden="true" />{" "}
                {allHaveSeries
                  ? "Todos los archivos ya traen una serie guardada. Puedes conservarla o unirlos en una nueva."
                  : someHaveSeries
                    ? "Algunos archivos ya traen serie y otros vienen sueltos. Elige cómo guardarlos."
                    : "Estos archivos no traen serie. Puedes agruparlos juntos en la Biblioteca ahora mismo."}
              </p>

              <div className="segments batch-import-modes" role="group" aria-label="Cómo agrupar el lote">
                {someHaveSeries && (
                  <button
                    type="button"
                    disabled={busy}
                    aria-pressed={mode === "preserve"}
                    onClick={() => { setMode("preserve"); setError(""); }}
                  >
                    Conservar sus series
                  </button>
                )}
                {someMissingSeries && someHaveSeries && (
                  <button
                    type="button"
                    disabled={busy}
                    aria-pressed={mode === "group-missing"}
                    onClick={() => { setMode("group-missing"); setError(""); }}
                  >
                    Agrupar solo sueltos
                  </button>
                )}
                {!someHaveSeries && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      aria-pressed={mode === "group-missing"}
                      onClick={() => { setMode("group-missing"); setError(""); }}
                    >
                      Agrupar en una serie
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      aria-pressed={mode === "preserve"}
                      onClick={() => { setMode("preserve"); setError(""); }}
                    >
                      Guardar sueltos
                    </button>
                  </>
                )}
                {someHaveSeries && (
                  <button
                    type="button"
                    disabled={busy}
                    aria-pressed={mode === "group-all"}
                    onClick={() => { setMode("group-all"); setError(""); }}
                  >
                    Unir todos en nueva serie
                  </button>
                )}
              </div>

              {mode !== "preserve" && (
                <label>
                  Nombre de la serie
                  <input
                    type="text"
                    maxLength={160}
                    disabled={busy}
                    value={seriesName}
                    onChange={(event) => { setSeriesName(event.target.value); setError(""); }}
                    placeholder="Ej. Guía semanal"
                  />
                </label>
              )}
            </div>

            <div className="batch-import-list" role="list" aria-label="Archivos listos para importar">
              {validItems.map((item, index) => (
                <div key={item.key} className="batch-import-row" role="listitem">
                  <span className="batch-import-index">{index + 1}</span>
                  <div className="batch-import-meta">
                    <span className="batch-import-name" title={item.doc.name}>{item.doc.name}</span>
                    <span className="batch-import-sub">
                      {item.fileName} · {item.doc.width} × {item.doc.height} px
                      {item.doc.series ? ` · Serie: ${item.doc.series.name} (#${item.doc.series.order})` : ""}
                    </span>
                  </div>
                  <div className="batch-import-order">
                    <button
                      type="button"
                      className="icon"
                      disabled={busy || index === 0}
                      aria-label={`Subir ${item.doc.name}`}
                      onClick={() => moveItem(index, -1)}
                    >
                      <ArrowUp size={15} />
                    </button>
                    <button
                      type="button"
                      className="icon"
                      disabled={busy || index === validItems.length - 1}
                      aria-label={`Bajar ${item.doc.name}`}
                      onClick={() => moveItem(index, 1)}
                    >
                      <ArrowDown size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {phase === "ready" && !validItems.length && (
          <p className="batch-import-note">No hay archivos válidos para importar en este lote.</p>
        )}

        {phase === "saving" && (
          <p className="batch-import-note" role="status">{progress}</p>
        )}
        {error && <p className="batch-import-error" role="alert">{error}</p>}

        <div className="dialog-actions">
          <button type="button" disabled={busy} onClick={onClose}>
            {phase === "ready" && !validItems.length ? "Cerrar" : "Cancelar"}
          </button>
          {validItems.length > 0 && (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void handleImport()}
            >
              <FileUp size={15} />
              {phase === "saving"
                ? "Importando…"
                : `Importar ${validItems.length} ${validItems.length === 1 ? "diseño" : "diseños"}`}
            </button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
