import { useState } from "react";
import { FileDown, Plus } from "lucide-react";
import { BrandKitGallery } from "./BrandKitGallery";
import type { BrandKitPick } from "./brandKit";
import { Dialog, NewDocument, PreviewArtwork } from "./Dialogs";
import { EditorAbout } from "./EditorAbout";
import { EditorHelp } from "./EditorHelp";
import { ExportDeckDialog } from "./ExportDeckDialog";
import { planDeckExportSlides } from "./exportDeck";
import { ExportImageControls } from "./ExportImageControls";
import { ExportMotionDialog } from "./ExportMotionDialog";
import { planMotionExportSlides } from "./exportMotion";
import { GraphicGallery } from "./GraphicGallery";
import type { GalleryStyle } from "./graphicGalleryOptions";
import type { LayerData, TemplateDocument } from "./model";
import { Retouch } from "./Retouch";
import { SeriesPreviewPlayer } from "./SeriesPreviewPlayer";

export type EditorDialog = "" | "new" | "preview" | "retouch" | "help" | "about" | "graphics" | "brandKit";

type Props = {
  dialog: EditorDialog;
  doc: TemplateDocument;
  catalog?: readonly TemplateDocument[];
  selected?: LayerData;
  fontsReady: boolean;
  error: string;
  canExport: boolean;
  onClose: () => void;
  onGraphic: (style: GalleryStyle) => void;
  onBrandKit: (pick: BrandKitPick) => void;
  onNewDocument: (name: string, width: number, height: number, chat: boolean, color: string) => void;
  onRetouch: (photo: LayerData, maskId: string) => void;
  onShare: () => void;
  onCreatePiece: () => void;
  onExport: () => void;
};

/**
 * Muestra el diálogo activo del documento abierto (galerías, Brand Kit, retoque, vista previa y ayuda).
 */
export function EditorDialogs({
  dialog, doc, catalog = [], selected, fontsReady, error, canExport,
  onClose, onGraphic, onBrandKit, onNewDocument, onRetouch, onShare, onCreatePiece, onExport,
}: Props) {
  const [deckOpen, setDeckOpen] = useState(false);
  const [motionOpen, setMotionOpen] = useState(false);
  const [previewMode, setPreviewMode] = useState<"single" | "series">("single");
  const piece = doc.type === "piece";
  const motionPlan = dialog === "preview" ? planMotionExportSlides(doc, catalog) : null;
  const deckPlan = deckOpen && dialog === "preview" ? planDeckExportSlides(doc, catalog) : null;
  // Al abrir un diálogo de exportación desmonta el reproductor continuo para liberar Konva y CPU/GPU.
  const showingSeriesPreview = previewMode === "series" && Boolean(motionPlan?.isSeries) && !motionOpen && !deckOpen;
  return (
    <>
      {/* Las galerías agregan o cambian capas de la plantilla maestra. */}
      {dialog === "graphics" && !piece && (
        <GraphicGallery onClose={onClose} onPick={onGraphic} />
      )}
      {dialog === "brandKit" && !piece && (
        <BrandKitGallery item={selected} onClose={onClose} onPick={onBrandKit} />
      )}
      {dialog === "new" && (
        <NewDocument onClose={onClose} onCreate={onNewDocument} />
      )}
      {/* Si se reemplaza la foto, se abre un retoque con la nueva imagen y su máscara. */}
      {dialog === "retouch" && selected?.assetId && (
        <Retouch
          key={selected.id + "/" + selected.assetId}
          item={selected}
          onClose={onClose}
          onApply={(maskId) => onRetouch(selected, maskId)}
        />
      )}
      {dialog === "preview" && (
        <Dialog
          title="Vista previa"
          onClose={() => {
            setDeckOpen(false);
            setMotionOpen(false);
            setPreviewMode("single");
            onClose();
          }}
          wide
        >
          {motionPlan?.isSeries && (
            <div className="preview-mode-switch">
              <div className="segments" role="group" aria-label="Modo de vista previa">
                <button
                  type="button"
                  aria-pressed={!showingSeriesPreview}
                  onClick={() => setPreviewMode("single")}
                >
                  Lámina actual
                </button>
                <button
                  type="button"
                  aria-pressed={showingSeriesPreview}
                  onClick={() => setPreviewMode("series")}
                >
                  Reproducir serie ({motionPlan.slides.length})
                </button>
              </div>
            </div>
          )}
          {showingSeriesPreview && motionPlan ? (
            <SeriesPreviewPlayer slides={motionPlan.slides} />
          ) : (
            <PreviewArtwork doc={doc} fontsReady={fontsReady} />
          )}
          {error && <p role="alert">{error}</p>}
          <div className="dialog-actions">
            <button onClick={onShare}>
              <FileDown />
              Compartir .qroma
            </button>
            <ExportImageControls
              doc={doc}
              disabled={!canExport}
              primary={piece}
              onExportPng={piece ? onExport : undefined}
              onExportDeck={() => setDeckOpen(true)}
              onExportMotion={motionPlan?.canExport ? () => setMotionOpen(true) : undefined}
            />
            {!piece && (
              <button className="primary" onClick={onCreatePiece}>
                <Plus />
                Crear pieza
              </button>
            )}
          </div>
        </Dialog>
      )}
      {deckPlan && (
        <ExportDeckDialog
          title={deckPlan.title}
          slides={deckPlan.slides}
          onClose={() => setDeckOpen(false)}
        />
      )}
      {motionOpen && dialog === "preview" && motionPlan?.canExport && (
        <ExportMotionDialog
          doc={doc}
          slides={motionPlan.slides}
          title={motionPlan.title}
          onClose={() => setMotionOpen(false)}
        />
      )}
      {dialog === "help" && (
        <EditorHelp onClose={onClose} />
      )}
      {dialog === "about" && (
        <EditorAbout onClose={onClose} />
      )}
    </>
  );
}
