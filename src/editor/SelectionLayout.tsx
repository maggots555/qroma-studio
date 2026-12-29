import {
  AlignHorizontalJustifyCenter, AlignHorizontalJustifyEnd, AlignHorizontalJustifyStart,
  AlignHorizontalSpaceBetween, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart, AlignVerticalSpaceBetween,
} from "lucide-react";
import { IconBtn } from "./LayerPanels";
import type { LayerLayoutAction } from "./layerLayout";
import type { LayerData } from "./model";
import { SelectionCardFit } from "./SelectionCardFit";
import { SelectionMotionFields } from "./SelectionMotionFields";
import { SelectionStackFields } from "./SelectionStackFields";
import { SelectionTransformFields } from "./SelectionTransformFields";

// Estos botones alinean los bordes y centros de las capas en el eje indicado por el icono.
const alignments = [
  ["Alinear a la izquierda", AlignHorizontalJustifyStart, "x", 0],
  ["Centrar horizontalmente", AlignHorizontalJustifyCenter, "x", 0.5],
  ["Alinear a la derecha", AlignHorizontalJustifyEnd, "x", 1],
  ["Alinear arriba", AlignVerticalJustifyStart, "y", 0],
  ["Centrar verticalmente", AlignVerticalJustifyCenter, "y", 0.5],
  ["Alinear abajo", AlignVerticalJustifyEnd, "y", 1],
] as const;

/** Ofrece las acciones que se pueden aplicar a las capas seleccionadas en el inspector. */
export function SelectionLayout({
  count,
  onArrange,
  selectedLayers,
  layers,
  fontsReady,
  patchLayers,
}: {
  count: number;
  onArrange: (action: LayerLayoutAction) => void;
  selectedLayers?: readonly LayerData[];
  layers?: readonly LayerData[];
  fontsReady?: boolean;
  patchLayers?: (updates: ReadonlyArray<{ id: string; patch: Partial<LayerData> }>) => void;
}) {
  // Con tres capas ya hay al menos dos huecos que se pueden igualar.
  const canDistribute = count >= 3;
  return (
    <>
      <div className="selection-count" role="status">{count} capas seleccionadas</div>
      <section className="section" aria-labelledby="align-layers-heading">
        <h3 id="align-layers-heading">Alinear</h3>
        <div className="section-body layer-layout-actions">
          {alignments.map(([title, Icon, axis, fraction]) => (
            <IconBtn key={title} title={title} onClick={() => onArrange({ kind: "align", axis, fraction })}>
              <Icon />
            </IconBtn>
          ))}
        </div>
      </section>
      <section className="section" aria-labelledby="distribute-layers-heading">
        <h3 id="distribute-layers-heading">Distribuir</h3>
        <div className="section-body layer-layout-actions distribute">
          <IconBtn title="Distribuir horizontalmente" disabled={!canDistribute}
            onClick={() => onArrange({ kind: "distribute", axis: "x" })}>
            <AlignHorizontalSpaceBetween />
          </IconBtn>
          <IconBtn title="Distribuir verticalmente" disabled={!canDistribute}
            onClick={() => onArrange({ kind: "distribute", axis: "y" })}>
            <AlignVerticalSpaceBetween />
          </IconBtn>
        </div>
        {!canDistribute && <p className="layer-layout-hint">Selecciona al menos tres capas.</p>}
      </section>
      {selectedLayers && layers && patchLayers && (
        <>
          <SelectionStackFields
            selectedLayers={selectedLayers}
            onArrange={onArrange}
          />
          <SelectionTransformFields
            selectedLayers={selectedLayers}
            layers={layers}
            patchLayers={patchLayers}
          />
          <SelectionCardFit
            selectedLayers={selectedLayers}
            layers={layers}
            fontsReady={fontsReady}
            patchLayers={patchLayers}
          />
          <SelectionMotionFields
            selectedLayers={selectedLayers}
            patchLayers={patchLayers}
          />
        </>
      )}
    </>
  );
}
