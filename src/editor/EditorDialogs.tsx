import { Download, FileDown, Plus } from "lucide-react";
import { BrandKitGallery } from "./BrandKitGallery";
import type { BrandKitPick } from "./brandKit";
import { Dialog, NewDocument, PreviewArtwork } from "./Dialogs";
import { EditorAbout } from "./EditorAbout";
import { EditorHelp } from "./EditorHelp";
import { GraphicGallery } from "./GraphicGallery";
import type { GalleryStyle } from "./graphicGalleryOptions";
import type { LayerData, TemplateDocument } from "./model";
import { Retouch } from "./Retouch";

export type EditorDialog = "" | "new" | "preview" | "retouch" | "help" | "about" | "graphics" | "brandKit";

type Props = {
  dialog: EditorDialog;
  doc: TemplateDocument;
  selected?: LayerData;
  fontsReady: boolean;
  error: string;
  canExport: boolean;
  onClose: () => void;
  onGraphic: (style: GalleryStyle) => void;
  onBrandKit: (pick: BrandKitPick) => void;
  onNewDocument: (name: string, width: number, height: number, chat: boolean) => void;
  onRetouch: (photo: LayerData, maskId: string) => void;
  onShare: () => void;
  onCreatePiece: () => void;
  onExport: () => void;
};

/**
 * Muestra el diálogo activo del documento abierto (galerías, Brand Kit, retoque, vista previa y ayuda).
 */
export function EditorDialogs({
  dialog, doc, selected, fontsReady, error, canExport,
  onClose, onGraphic, onBrandKit, onNewDocument, onRetouch, onShare, onCreatePiece, onExport,
}: Props) {
  const piece = doc.type === "piece";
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
        <Dialog title="Vista previa" onClose={onClose} wide>
          <PreviewArtwork doc={doc} fontsReady={fontsReady} />
          {error && <p role="alert">{error}</p>}
          <div className="dialog-actions">
            <button onClick={onShare}>
              <FileDown />
              Compartir .qroma
            </button>
            {!piece && (
              <button className="primary" onClick={onCreatePiece}>
                <Plus />
                Crear pieza
              </button>
            )}
            {piece && (
              <button
                className="primary"
                disabled={!canExport}
                onClick={onExport}
              >
                <Download />
                Descargar PNG
              </button>
            )}
          </div>
        </Dialog>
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
