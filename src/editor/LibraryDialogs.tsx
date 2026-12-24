import { type ReactNode } from "react";
import { Layers, Presentation } from "lucide-react";
import { DeleteDocumentDialog } from "./DeleteDocumentDialog";
import type { DocumentSeries, DocumentSeriesGroup } from "./documentSeries";
import { ExportDeckDialog } from "./ExportDeckDialog";
import { planDeckExportSlides } from "./exportDeck";
import { LibraryPreview } from "./LibraryGallery";
import type { TemplateDocument } from "./model";
import { SeriesDialog } from "./SeriesDialog";

/**
 * Concentra los diálogos secundarios de la Biblioteca (vista previa, gestión de serie,
 * exportación PDF/PPTX y eliminación) para mantener `Library.tsx` corto y legible.
 */
export function LibraryDialogs({
  preview,
  previewNeighbors,
  catalogSource,
  seriesGroups,
  showingArchive,
  fontsReady,
  busy,
  archiveError,
  exportDeck,
  editingSeries,
  deleting,
  onSelectPreview,
  onClosePreview,
  onOpenDeck,
  onCloseDeck,
  onEditSeries,
  onCloseSeries,
  onSaveSeries,
  onCloseDelete,
  onDelete,
  renderPreviewActions,
}: {
  preview?: TemplateDocument;
  previewNeighbors?: readonly TemplateDocument[];
  catalogSource: readonly TemplateDocument[];
  seriesGroups: readonly DocumentSeriesGroup<TemplateDocument>[];
  showingArchive: boolean;
  fontsReady: boolean;
  busy: boolean;
  archiveError: string;
  exportDeck?: { title: string; slides: TemplateDocument[] };
  editingSeries?: TemplateDocument;
  deleting?: TemplateDocument;
  onSelectPreview: (doc: TemplateDocument) => void;
  onClosePreview: () => void;
  onOpenDeck: (deck: { title: string; slides: TemplateDocument[] }) => void;
  onCloseDeck: () => void;
  onEditSeries: (doc: TemplateDocument) => void;
  onCloseSeries: () => void;
  onSaveSeries: (doc: TemplateDocument, series: DocumentSeries | undefined) => Promise<void>;
  onCloseDelete: () => void;
  onDelete: (confirmation: string) => void;
  renderPreviewActions: (doc: TemplateDocument) => ReactNode;
}) {
  return (
    <>
      {preview && (
        <LibraryPreview
          doc={preview}
          neighbors={previewNeighbors}
          fontsReady={fontsReady}
          busy={busy}
          onSelect={onSelectPreview}
          onClose={onClosePreview}
        >
          {archiveError && <p className="archive-error" role="alert">{archiveError}</p>}
          <div className="dialog-actions">
            {!showingArchive && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  const target = preview;
                  onClosePreview();
                  onEditSeries(target);
                }}
              >
                <Layers />
                Serie
              </button>
            )}
            <button
              type="button"
              disabled={busy || !fontsReady}
              onClick={() => {
                const plan = planDeckExportSlides(preview, catalogSource);
                onClosePreview();
                onOpenDeck({ title: plan.title, slides: plan.slides });
              }}
            >
              <Presentation />
              PDF / PPTX
            </button>
            {renderPreviewActions(preview)}
          </div>
        </LibraryPreview>
      )}
      {exportDeck && (
        <ExportDeckDialog
          title={exportDeck.title}
          slides={exportDeck.slides}
          onClose={onCloseDeck}
        />
      )}
      {editingSeries && (
        <SeriesDialog
          doc={editingSeries}
          catalog={catalogSource}
          seriesGroups={seriesGroups}
          busy={busy}
          onSave={async (series) => {
            await onSaveSeries(editingSeries, series);
            onCloseSeries();
          }}
          onClose={onCloseSeries}
        />
      )}
      {deleting && (
        <DeleteDocumentDialog
          doc={deleting}
          busy={busy}
          error={archiveError}
          onClose={onCloseDelete}
          onDelete={onDelete}
        />
      )}
    </>
  );
}
