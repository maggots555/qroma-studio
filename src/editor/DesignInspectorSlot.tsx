import { documentWithMotion, type DocumentMotion } from "./documentMotion";
import { setLayerGroupMotion } from "./groupMotion";
import { GroupInspector } from "./GroupPanels";
import { Inspector } from "./Inspector";
import type { LayerData, LayerGroup, TemplateDocument } from "./model";
import { documentWithPalette } from "./paletteAgreement";
import { documentWithNotes } from "./speakerNotes";
import type { PaletteAgreement } from "./model";
import type { GroupPlacement } from "./layerGroups";
import type { Bounds, LayerLayoutAction } from "./layerLayout";

type GroupAction = { kind: "rename"; name: string }
  | { kind: "transform"; placement: GroupPlacement }
  | { kind: "copy" }
  | { kind: "export" }
  | { kind: "ungroup" };

/**
 * Monta las propiedades de la plantilla y el acuerdo visual.
 * El acuerdo no es de una capa: vive en el documento y se guarda con el mismo historial que el resto.
 */
export function DesignInspectorSlot({
  doc, selected, fontsReady, selectedLayers, savedGroup, groupBounds, arrangeSelection, groupAction,
  patch, choosePhoto, openRetouch, edit,
}: {
  doc: TemplateDocument;
  selected?: LayerData;
  fontsReady: boolean;
  selectedLayers: readonly LayerData[];
  savedGroup?: LayerGroup;
  groupBounds?: Bounds | null;
  arrangeSelection: (action: LayerLayoutAction) => void;
  groupAction: (action: GroupAction) => void;
  patch: (id: string, change: Partial<LayerData>) => void;
  choosePhoto: (id: string) => void;
  openRetouch: (id: string) => void;
  edit: (next: TemplateDocument) => void;
}) {
  return (
    <Inspector
      item={selected}
      fontsReady={fontsReady}
      layers={doc.layers}
      document={doc}
      onPalette={(palette: PaletteAgreement | null) => edit(documentWithPalette(doc, palette))}
      onNotes={(notes: string | null) => edit(documentWithNotes(doc, notes))}
      onMotion={(motion: DocumentMotion | null) => edit(documentWithMotion(doc, motion))}
      group={selectedLayers.length > 1 ? { count: selectedLayers.length, arrange: arrangeSelection, selectedLayers } : undefined}
      savedGroup={savedGroup && groupBounds ? {
        id: savedGroup.id,
        content: <GroupInspector key={savedGroup.id} group={savedGroup} bounds={groupBounds}
          locked={selectedLayers.some((item) => item.locked)}
          motionBlockedReason={
            selectedLayers.some((item) => item.kind === "background")
              ? "Los grupos con la capa de fondo no se animan en bloque. Saca el fondo del grupo o usa Fondo vivo en el documento."
              : undefined
          }
          docMotion={doc.motion}
          onRename={(name) => void groupAction({ kind: "rename", name })}
          onTransform={(placement) => void groupAction({ kind: "transform", placement })}
          onMotion={(motion) => edit(setLayerGroupMotion(doc, savedGroup, motion))}
          onCopy={() => void groupAction({ kind: "copy" })}
          onExport={() => void groupAction({ kind: "export" })}
          onUngroup={() => void groupAction({ kind: "ungroup" })} />,
      } : undefined}
      change={(change) => selected && !selected.locked && patch(selected.id, change)}
      patchLayers={(updates) => {
        // Permite operaciones atómicas (como ajustar un globo junto con su texto interior encogido) en un solo paso del historial.
        const map = new Map(updates.map((entry) => [entry.id, entry.patch]));
        edit({
          ...doc,
          layers: doc.layers.map((layer) => {
            const next = map.get(layer.id);
            return next && !layer.locked ? { ...layer, ...next } : layer;
          }),
        });
      }}
      unlock={() => selected && patch(selected.id, { locked: false })}
      upload={() => selected && !selected.locked && choosePhoto(selected.id)}
      retouch={() => selected && !selected.locked && openRetouch(selected.id)}
    />
  );
}
