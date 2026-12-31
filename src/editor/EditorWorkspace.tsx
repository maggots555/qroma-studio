import { useRef, useState, type ComponentProps, type PointerEvent, type ReactNode } from "react";
import {
  ChevronRight, Columns3, CopyPlus, FileDown, Grid2x2, Layers3, Magnet, Maximize, Minus, Plus, Redo2, Scan, SquareDashed, Undo2,
} from "lucide-react";
import { AiCanvasMotion } from "./AiCanvasMotion";
import { IconBtn } from "./LayerPanels";
import { layoutGridForDocument } from "./layoutGrid";
import type { DocumentMotion } from "./documentMotion";
import { setLayerGroupMotion } from "./groupMotion";
import { selectedLayerGroup } from "./layerGroups";
import { patchLayerMotion } from "./layerMotion";
import type { LayerGroup, TemplateDocument } from "./model";
import { MotionPreviewBar } from "./MotionPreviewBar";
import { Scene } from "./Scene";
import { canvasHorizontalSpacing, type useCanvasZoom } from "./useCanvasZoom";
import { useMotionPlayer } from "./useMotionPlayer";

type Props = {
  doc: TemplateDocument;
  aiWorking: boolean;
  aiPhase: string;
  pieceLayers: boolean;
  showPieceLayers: (show: boolean) => void;
  zoom: ReturnType<typeof useCanvasZoom>;
  grid: boolean;
  setGrid: (show: boolean) => void;
  hand: boolean;
  canSelectCanvas: boolean;
  snapGuides: boolean;
  setSnapGuides: (show: boolean) => void;
  safeArea: ComponentProps<typeof Scene>["safeArea"];
  showSafeArea: boolean;
  setShowSafeArea: (show: boolean) => void;
  scene: Pick<ComponentProps<typeof Scene>,
    "selection" | "photoCropTarget" | "onSelect" | "onChange" | "onMove" | "onEditText" | "fontsReady"
  >;
  draftActions: ReactNode;
  onLibrary: () => void;
  onRename: (name: string) => void;
  onMotion?: (motion: DocumentMotion | null) => void;
  onEditDoc?: (next: TemplateDocument) => void;
  onSelectGroup?: (group: LayerGroup) => void;
  seriesCount?: number;
  onApplyMotionToSeries?: () => void;
  onShare: () => void;
  onDuplicateSlide?: () => void;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
};

/**
 * Muestra el nombre, el lienzo y los controles de vista del documento abierto.
 * Recibe la selección y las acciones autorizadas por el editor, que también conserva el historial.
 */
export function EditorWorkspace({
  doc, aiWorking, aiPhase, pieceLayers, showPieceLayers, zoom, grid, setGrid, hand, canSelectCanvas,
  snapGuides, setSnapGuides, safeArea, showSafeArea, setShowSafeArea, scene, draftActions, onLibrary,
  onRename, onMotion, onEditDoc, onSelectGroup, seriesCount, onApplyMotionToSeries, onShare, onDuplicateSlide, canUndo, canRedo, undo, redo,
}: Props) {
  const piece = doc.type === "piece";
  const activeGroup = !piece && scene.selection ? selectedLayerGroup(doc, scene.selection) : undefined;
  const { viewport, canvas, scale, fitted, stepZoom, fitCanvas } = zoom;
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [showColumnsGrid, setShowColumnsGrid] = useState(false);
  const layoutGrid = showColumnsGrid ? layoutGridForDocument(doc) : undefined;
  const motionPlayer = useMotionPlayer(doc, aiWorking);

  /** Empieza a desplazar la vista con la mano y registra el punto de partida en píxeles de pantalla. */
  function beginPan(event: PointerEvent<HTMLDivElement>) {
    // Solo la mano captura el puntero. Las demás herramientas lo necesitan para editar el anuncio.
    if (!hand) return;
    const area = event.currentTarget;
    area.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, left: area.scrollLeft, top: area.scrollTop };
  }

  /** Mueve la vista en la misma dirección que el puntero durante el gesto de mano. */
  function pan(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start) return;
    // El desplazamiento de la barra va en sentido contrario al del anuncio que se arrastra.
    event.currentTarget.scrollLeft = start.left + start.x - event.clientX;
    event.currentTarget.scrollTop = start.top + start.y - event.clientY;
  }

  /** Termina el desplazamiento cuando se suelta o se cancela el puntero. */
  function endPan() {
    drag.current = null;
  }

  return (
    <section className="workspace" inert={aiWorking}>
      <div className="doc-header">
        <div className="doc-ident">
          <div className="crumb">
            <button onClick={onLibrary}>
              Biblioteca
            </button>
            <ChevronRight size={12} />
            {piece ? "Pieza" : "Plantilla"}
          </div>
          <input
            aria-label="Nombre del documento"
            disabled={aiWorking}
            maxLength={150}
            value={doc.name}
            onChange={(e) => {
              // El documento necesita un nombre. Se conserva lo que la persona escribió si tiene contenido.
              if (e.target.value.trim()) onRename(e.target.value);
            }}
          />
          {draftActions}
        </div>
        <div className="history">
          {piece && (
            <button
              type="button"
              className="piece-layers-toggle"
              aria-controls="layers-panel"
              aria-expanded={pieceLayers}
              onClick={() => showPieceLayers(!pieceLayers)}
            >
              <Layers3 /> Capas
            </button>
          )}
          {!piece && onDuplicateSlide && (
            <IconBtn title="Duplicar como nueva lámina" onClick={onDuplicateSlide}>
              <CopyPlus />
            </IconBtn>
          )}
          <IconBtn title="Compartir archivo .qroma" onClick={onShare}>
            <FileDown />
          </IconBtn>
          <IconBtn
            title="Deshacer"
            disabled={!canUndo}
            onClick={undo}
          >
            <Undo2 />
          </IconBtn>
          <IconBtn
            title="Rehacer"
            disabled={!canRedo}
            onClick={redo}
          >
            <Redo2 />
          </IconBtn>
        </div>
      </div>
      <div
        ref={viewport}
        className={
          "viewport " + (grid ? "grid " : "") + (hand ? "hand" : "")
        }
        onPointerDown={beginPan}
        onPointerMove={pan}
        onPointerUp={endPan}
        onPointerCancel={endPan}
      >
        <div
          className="paper-wrap"
          style={{
            // Reserva espacio alrededor del anuncio al convertir sus medidas a píxeles de pantalla.
            minWidth: doc.width * scale + canvasHorizontalSpacing,
            minHeight: doc.height * scale + 50,
          }}
        >
          <div className="sheet">
            <div className="sheet-caption">
              <span>
                <Scan size={12} />
                Lienzo 1
              </span>
              <span>
                {doc.width} × {doc.height} px
              </span>
            </div>
            <div className="sheet-canvas" ref={canvas}>
              {/* Cambiar de documento reinicia los gestos del lienzo. */}
              <Scene
                key={doc.id}
                doc={doc}
                scale={scale}
                {...scene}
                snapGuides={snapGuides}
                safeArea={showSafeArea ? safeArea : undefined}
                layoutGrid={layoutGrid}
                motionTimeMs={motionPlayer.sceneTimeMs}
                motionDurationMs={motionPlayer.summary.totalDurationMs}
              />
              {aiWorking && <AiCanvasMotion phase={aiPhase} />}
            </div>
          </div>
        </div>
      </div>
      <MotionPreviewBar
        summary={motionPlayer.summary}
        status={motionPlayer.status}
        timeMs={motionPlayer.timeMs}
        docMotion={doc.motion}
        layers={doc.layers}
        groups={doc.groups}
        selectedIds={scene.selection}
        activeGroupId={activeGroup?.id}
        seriesCount={seriesCount}
        disabled={aiWorking}
        onPlay={motionPlayer.play}
        onPause={motionPlayer.pause}
        onStop={motionPlayer.stop}
        onSeek={motionPlayer.seek}
        onMotion={!piece ? onMotion : undefined}
        onApplyToSeries={!piece ? onApplyMotionToSeries : undefined}
        onSelectLayer={!piece ? (id) => scene.onSelect?.(id) : undefined}
        onSelectGroup={!piece && onSelectGroup
          ? (groupId) => {
            const target = doc.groups?.find((group) => group.id === groupId);
            if (target) onSelectGroup(target);
          }
          : undefined}
        onLayerStepChange={!piece && scene.onChange
          ? (id, step) => {
            const target = doc.layers.find((item) => item.id === id);
            if (!target) return;
            scene.onChange?.(id, { motion: patchLayerMotion(target.motion, { step }) });
          }
          : undefined}
        onGroupStepChange={!piece && onEditDoc
          ? (groupId, step) => onEditDoc(setLayerGroupMotion(doc, { id: groupId }, { step }))
          : undefined}
      />
      <div className="workspace-foot">
        <div className="canvas-mode">
          <span className="mode-dot" />
          {piece ? "Edición rápida" : "Modo diseño"}
        </div>
        <div className="zoom" role="group" aria-label="Controles del lienzo">
          <IconBtn
            title="Alejar"
            onClick={() => stepZoom(-1)}
          >
            <Minus />
          </IconBtn>
          <button
            className="zoom-value"
            title="Ajustar a pantalla"
            onClick={fitCanvas}
          >
            {Math.round(scale * 100)} %
          </button>
          <IconBtn
            title="Acercar"
            onClick={() => stepZoom(1)}
          >
            <Plus />
          </IconBtn>
          <i />
          <IconBtn title="Ajustar lienzo" active={fitted} onClick={fitCanvas}>
            <Maximize />
          </IconBtn>
          <IconBtn
            active={grid}
            title="Mostrar cuadrícula"
            onClick={() => setGrid(!grid)}
          >
            <Grid2x2 />
          </IconBtn>
          {canSelectCanvas && (
            <IconBtn title="Guías magnéticas" active={snapGuides} onClick={() => setSnapGuides(!snapGuides)}>
              <Magnet />
            </IconBtn>
          )}
          {safeArea && (
            <IconBtn title="Márgenes de seguridad" active={showSafeArea} onClick={() => setShowSafeArea(!showSafeArea)}>
              <SquareDashed />
            </IconBtn>
          )}
          <IconBtn title="Rejilla de 12 columnas" active={showColumnsGrid} onClick={() => setShowColumnsGrid(!showColumnsGrid)}>
            <Columns3 />
          </IconBtn>
        </div>
      </div>
    </section>
  );
}
