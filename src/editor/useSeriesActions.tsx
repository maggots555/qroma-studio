import { useRef, useState, type ReactNode } from "react";
import { BatchImportDialog } from "./BatchImportDialog";
import { planImportSelection } from "./batchImport";
import { updateDocumentSeries } from "./batchImportStorage";
import type { DocumentSeries } from "./documentSeries";
import type { TemplateDocument } from "./model";
import { duplicateAsNextSlide, planDuplicateSlideSeries } from "./seriesPlan";
import { stageImport } from "./storage";

type Ports = {
  ready: () => boolean;
  creatingLocked: () => boolean;
  items: () => TemplateDocument[];
  currentDoc: () => TemplateDocument;
  isCleanSaved: (doc: TemplateDocument) => boolean;
  confirmSaved: (doc: TemplateDocument) => void;
  remember: (doc: TemplateDocument) => void;
  display: (doc: TemplateDocument, contentChanged?: boolean) => void;
  openManual: (doc: TemplateDocument) => void;
  beginScratch: (doc: TemplateDocument, withChat: boolean) => void;
  savePiece: (doc: TemplateDocument) => void;
  notice: (message: string) => void;
  report: (error: unknown) => void;
};

/**
 * Reúne las acciones de importación (simple o por lotes `.qroma`), duplicación de lámina
 * vinculando automáticamente la serie (Punto 5) y edición de `series` en la Biblioteca,
 * manteniendo `Editor.tsx` por debajo de su límite de crecimiento.
 */
export function useSeriesActions(ports: Ports) {
  const [batchFiles, setBatchFiles] = useState<File[] | null>(null);
  // Evita lanzar dos duplicaciones seguidas mientras se guarda la serie del documento original.
  const duplicating = useRef(false);

  /** Abre un solo `.qroma` como borrador o lanza el diálogo por lotes si se eligieron varios. */
  async function handleImportFiles(fileList: FileList | null) {
    const files = fileList ? Array.from(fileList) : [];
    const kind = planImportSelection(files.length);
    if (kind === "none" || !ports.ready()) return;
    if (kind === "batch") {
      setBatchFiles(files);
      return;
    }
    try {
      if (ports.creatingLocked()) return;
      const imported = await stageImport(files[0]);
      if (imported.type !== "template") {
        ports.remember(imported);
        ports.openManual(imported);
        ports.savePiece(imported);
        return;
      }
      ports.beginScratch(imported, false);
    } catch (error) {
      ports.report(error);
    }
  }

  /**
   * Duplica el diseño actual como siguiente lámina de la serie.
   * Si la plantilla ya estaba guardada y no tenía `series`, crea la serie compartida
   * en el original (`order: 1`) y en la copia (`order: 2`) para que queden agrupadas en la Biblioteca.
   */
  async function duplicateSlide(doc: TemplateDocument) {
    if (ports.creatingLocked() || duplicating.current) return;
    duplicating.current = true;
    try {
      const plan = planDuplicateSlideSeries(doc, ports.items());
      let copySeries = plan.copySeries;
      if (plan.originalSeries) {
        // Solo vincula el original cuando no tiene cambios locales pendientes ni guardados en curso.
        if (!ports.isCleanSaved(doc)) {
          copySeries = undefined;
        } else {
          try {
            const updated = await updateDocumentSeries(doc, plan.originalSeries);
            ports.confirmSaved(updated);
            ports.remember(updated);
            if (ports.currentDoc().id === updated.id) ports.display(updated, false);
          } catch (error) {
            copySeries = undefined;
            ports.report(error);
          }
        }
      }
      ports.beginScratch(duplicateAsNextSlide(doc, ports.items(), copySeries), false);
    } finally {
      duplicating.current = false;
    }
  }

  /** Actualiza o retira la serie de un documento guardado y sincroniza Biblioteca y lienzo abierto sin pisar cambios sin guardar. */
  async function changeDocumentSeries(doc: TemplateDocument, series: DocumentSeries | undefined) {
    const updated = await updateDocumentSeries(doc, series);
    const currentOpen = ports.currentDoc();
    const isSameOpen = currentOpen.id === updated.id;
    const preserveUnsaved = isSameOpen && !ports.isCleanSaved(currentOpen);
    ports.remember(updated);
    if (!preserveUnsaved) {
      ports.confirmSaved(updated);
      if (isSameOpen) ports.display(updated, false);
    }
    ports.notice(series ? `Serie actualizada: «${series.name}».` : "La lámina quedó sin serie.");
    return updated;
  }

  const batchImportDialog: ReactNode = batchFiles && (
    <BatchImportDialog
      files={batchFiles}
      onClose={() => setBatchFiles(null)}
      onComplete={(saved, summary, failures) => {
        for (const doc of saved) ports.remember(doc);
        setBatchFiles(null);
        if (failures.length && !saved.length) ports.report(Error(summary));
        else if (failures.length) ports.report(Error(`${summary} (${failures[0].fileName}: ${failures[0].error})`));
        else ports.notice(summary);
      }}
    />
  );

  return { handleImportFiles, duplicateSlide, changeDocumentSeries, batchImportDialog };
}
