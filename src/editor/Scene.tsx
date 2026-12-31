import { useLayoutEffect, useRef, useState } from "react";
import Konva from "konva";
import { Stage, Layer, Group, Rect, Line, Transformer } from "react-konva";
import { evaluateAmbientBackground } from "./ambientBackgroundMotion";
import { applyLiveProgressBarMotion } from "./motionProgressBar";
import { hasBrandArtwork, isGradientStyle, techDesignOf } from "./designs";
import { diagonalDesignOf } from "./diagonals";
import { BadgeArtwork, BrandArtwork, GradientArtwork, PatternArtwork } from "./DesignArtwork";
import { BackdropBlurArtwork } from "./BackdropBlurArtwork";
import { backdropBlurRadius } from "./backdropBlur";
import { BlurredGroup } from "./BlurredGroup";
import { GraphicArtwork } from "./GraphicArtwork";
import { isGraphicStyle } from "./graphics";
import { layerBlendProps } from "./layerBlend";
import { acceptsClipFrame, acceptsTextClipFrame } from "./layerClip";
import { layerClipFunc } from "./layerClipDraw";
import { evaluateLayerMotion } from "./layerMotion";
import { buildTextBlurCacheKey, buildTextMaskMotionKey, composeLayerClipFunc, motionGroupTransform } from "./motionGeometry";
import { buildGroupMotionMap, composeLayerMotionWithGroup } from "./groupMotion";
import { applyPhotoCameraMotion } from "./photoCameraMotion";
import { TextMaskedGroup } from "./TextMaskedGroup";
import { renderPhoto, toBlob, type Bitmap } from "./photoRender";
import { canEditCanvasText, canTransformLayer, type TemplateDocument, type LayerData } from "./model";
import { PhotoArtwork, PhotoLayer } from "./PhotoArtwork";
import { ConnectorArtwork, ConnectorHandles } from "./ConnectorArtwork";
import { connectorIsAttached, isConnector } from "./connectors";
import { withAnimatedScene } from "./sceneMotion";
import { download } from "./storage";
import { canvasTextNodeName, TextArtwork } from "./TextArtwork";
import { CanvasGuides } from "./CanvasGuides";
import type { LayoutGrid } from "./layoutGrid";
import { canvasTextLayout, canvasWordTextLayout, CanvasTextEditor } from "./CanvasTextEditor";
import { curvedTextNodeName } from "./CurvedTextArtwork";
import { wordTextNodeName, type WordTextRevealProp } from "./WordTextArtwork";
import { useLayerDrag } from "./useLayerDrag";
import { useConnectorPreview } from "./useConnectorPreview";
import { usePhotoCropGesture } from "./usePhotoCropGesture";
import type { LayerPosition } from "./layerLayout";
import type { SafeArea } from "./safeArea";

// Konva pinta la selección en el lienzo. Usa el mismo cobalto que el borde de la capa en la lista.
const selectionColor = "#2563eb";
// La medición encuentra las capas del anuncio en este nodo del lienzo.
export const artworkNodeName = "art";

export { loadImage, renderPhoto, surface, toBlob, type Bitmap } from "./photoRender";
/** Dibuja diagonales de color. La caja fija los límites y «Voltear» intercambia las esquinas. */
function DiagonalBands({ item }: { item: LayerData }) {
  const { width, height, style, color, design } = item;
  const side = Math.min(width, height);
  const weight = (design?.stroke ?? 100) / 100;
  let shapes: React.ReactNode;
  if (style === "diagonalRepeat") {
    // Separa las franjas lo suficiente para dibujar como máximo 40, incluso en un banner muy angosto.
    const gap = Math.max(side * 0.16, (width + height) / 39);
    const band = Math.min(gap * 0.88, gap * 0.36 * weight);
    shapes = Array.from({ length: Math.ceil((width + height) / gap) }, (_, index) => {
      const x = (index + 0.5) * gap;
      return <Line key={index} points={[x, 0, x + band, 0, x + band - height, height, x - height, height]}
        closed fill={color} />;
    });
  } else if (style === "diagonalCorner" || style === "diagonalOpposite") {
    const reach = side * Math.min(1, weight * 0.68);
    shapes = <>
      <Line points={[width - reach, 0, width, 0, width, reach]} closed fill={color} />
      {style === "diagonalOpposite" && <Line points={[0, height - reach, reach, height, 0, height]}
        closed fill={color} />}
    </>;
  } else {
    // El lado corto conserva el ángulo de 45°. El tope evita que dos bandas se junten.
    const band = side * Math.min(0.22, (style === "diagonalWide" ? 0.14 : 0.045) * weight);
    shapes = [0.28, 0.52, 0.76].map((reach) => {
      const end = reach * side, start = width - end;
      return <Line key={reach} points={[start, 0, start + band, 0, width, end - band, width, end]}
        closed fill={color} />;
    });
  }
  return <Group clipWidth={width} clipHeight={height}>
    <Group
      x={design?.flip ? width : 0}
      y={design?.flipY ? height : 0}
      scaleX={design?.flip ? -1 : 1}
      scaleY={design?.flipY ? -1 : 1}
    >{shapes}</Group>
  </Group>;
}

/** Dibuja cada capa. El editor y el PNG comparten el mismo ajuste de texto y el mismo dibujo. */
function Artwork({
  item: l,
  image,
  fontsReady,
  onPhotoReady,
  dataReveal = 1,
  strokeReveal = 1,
  countUp = 1,
  textReveal,
  marqueeProgress = 0,
  ambientRadialScale = 1,
  extraBlurPx = 0,
}: {
  item: LayerData;
  image?: Bitmap;
  // Hasta que los archivos cargan, no se pinta el texto: si no, el
  // navegador lo mediría con Arial del sistema y luego lo movería.
  fontsReady: boolean;
  onPhotoReady?: () => void;
  dataReveal?: number;
  strokeReveal?: number;
  countUp?: number;
  textReveal?: WordTextRevealProp;
  marqueeProgress?: number;
  ambientRadialScale?: number;
  extraBlurPx?: number;
}) {
  const w = l.width,
    h = l.height;
  // Las fotos y logos con imagen usan el recurso guardado. Un logo de texto se dibuja en el lienzo.
  if (l.assetId || l.kind === "photo" || (l.kind === "logo" && !hasBrandArtwork(l))) {
    return (
      <BlurredGroup
        item={l}
        extraBlurPx={extraBlurPx}
        fontsReady={fontsReady}
        renderChildren={(onBlurReady) =>
          image
            ? <PhotoArtwork item={l} image={image} />
            : <PhotoLayer item={l} load={renderPhoto} onReady={() => { onBlurReady(); onPhotoReady?.(); }} />
        }
      />
    );
  }
  if (diagonalDesignOf(l)) {
    return <BlurredGroup item={l} extraBlurPx={extraBlurPx}><DiagonalBands item={l} /></BlurredGroup>;
  }
  if (l.kind === "graphic" && isGraphicStyle(l.style)) {
    const blurCacheKey = dataReveal < 1 || strokeReveal < 1 ? `${dataReveal.toFixed(3)}:${strokeReveal.toFixed(3)}` : undefined;
    return (
      <BlurredGroup item={l} extraBlurPx={extraBlurPx} fontsReady={fontsReady} cacheKey={blurCacheKey}>
        <GraphicArtwork item={{ ...l, style: l.style }} image={image} dataReveal={dataReveal} strokeReveal={strokeReveal} />
      </BlurredGroup>
    );
  }
  if (l.kind === "background" && isGradientStyle(l.style)) return <GradientArtwork item={l} radialScale={ambientRadialScale} />;
  const pattern = l.kind === "graphic" && techDesignOf(l.style);
  if (pattern) return <BlurredGroup item={l} extraBlurPx={extraBlurPx}><PatternArtwork item={l} style={pattern.id} /></BlurredGroup>;
  const textBlurKey = buildTextBlurCacheKey(extraBlurPx, countUp, textReveal, marqueeProgress);
  const plainNode = hasBrandArtwork(l) ? <BrandArtwork item={l} fontsReady={fontsReady} />
    : l.kind === "badge" ? <BadgeArtwork item={l} fontsReady={fontsReady} countUp={countUp} textReveal={textReveal} />
    : l.kind === "text" ? <TextArtwork item={l} fontsReady={fontsReady} countUp={countUp} textReveal={textReveal} marqueeProgress={marqueeProgress} />
    : <Rect width={w} height={h} fill={l.color} />;
  return extraBlurPx > 0.05
    ? <BlurredGroup item={l} extraBlurPx={extraBlurPx} fontsReady={fontsReady} cacheKey={textBlurKey}>{plainNode}</BlurredGroup>
    : plainNode;
}
type SceneProps = {
  doc: TemplateDocument;
  scale: number;
  renderViewport?: { width: number; height: number };
  selection?: readonly string[];
  photoCropTarget?: LayerData;
  onSelect?: (id: string, extend?: boolean) => void;
  onChange?: (id: string, patch: Partial<LayerData>) => void;
  onMove?: (positions: readonly LayerPosition[]) => boolean;
  onEditText?: (id: string, original: string, text: string) => void;
  snapGuides?: boolean;
  safeArea?: SafeArea;
  layoutGrid?: LayoutGrid;
  stageRef?: React.RefObject<Konva.Stage | null>;
  images?: ReadonlyMap<string, Bitmap>;
  fontsReady?: boolean;
  /** Instante del reloj determinista en milisegundos; si se omite, el lienzo permanece en estado final editable. */
  motionTimeMs?: number;
  /** Duración efectiva de la lámina en milisegundos para sincronizar salidas `exit` al cierre. */
  motionDurationMs?: number;
  /** Avance global opcional `0..1` dentro de una serie exportada o reproducida en vivo (`progressSync: "series"`). */
  motionSeriesProgress?: number;
};
/**
 * Dibuja las capas visibles en el orden del documento y limita el dibujo a los bordes del anuncio.
 * La escala adapta la vista al espacio disponible. En edición, comunica selecciones, movimientos
 * y cambios de tamaño en coordenadas del documento para las capas que se pueden transformar.
 * En la comparación, una superficie pequeña permite dibujar franjas del documento bajo demanda.
 * Durante el arrastre puede alinear al lienzo la caja de una capa o de toda la selección.
 * La vista de edición puede mostrar los márgenes de seguridad recomendados.
 * El doble clic abre un campo nativo encima del texto que la capa permite editar.
 * Con Mayús, previsualiza el encuadre de una foto y confirma el gesto con un solo cambio.
 * Los conectores siguen el gesto de sus capas y ofrecen tiradores propios para colocar cada extremo.
 */
export function Scene({
  doc,
  scale,
  renderViewport,
  selection,
  photoCropTarget,
  onSelect,
  onChange,
  onMove,
  onEditText,
  snapGuides = false,
  safeArea,
  layoutGrid,
  stageRef,
  images,
  fontsReady = true,
  motionTimeMs, motionDurationMs, motionSeriesProgress,
}: SceneProps) {
  const isAnimating = motionTimeMs !== undefined;
  const transformer = useRef<Konva.Transformer>(null);
  const content = useRef<Konva.Group>(null);
  const connectors = useConnectorPreview(doc.layers, content, onChange);
  const [textSession, setTextSession] = useState<{
    id: string; original: string; layout: ReturnType<typeof canvasTextLayout>;
  } | null>(null);
  const editingLayer = textSession && onEditText && doc.layers.find((layer) =>
    layer.id === textSession.id && layer.text === textSession.original && canEditCanvasText(layer, doc.type),
  );
  const crop = usePhotoCropGesture(editingLayer ? undefined : photoCropTarget, content, onChange);
  useLayoutEffect(() => {
    // Si la capa deja de estar disponible, cierra el borrador para que no reaparezca al volver a mostrarla.
    if (textSession && !editingLayer) setTextSession(null);
  }, [textSession, editingLayer]);
  const interactive = Boolean(onSelect) && !isAnimating;
  // El recuadro del lienzo solo representa las capas visibles que el documento permite transformar.
  const movableSelection = interactive && selection
    ? doc.layers.filter((layer) => selection.includes(layer.id) && layer.visible && canTransformLayer(layer, doc.type))
    : [];
  const { startDrag, moveDrag, finishDrag, outline, selectionBox, guides } = useLayerDrag({
    doc, selected: movableSelection, scale, snap: snapGuides, content, onSelect, onMove,
  });
  const connectorSelection = movableSelection.length === 1 && isConnector(movableSelection[0])
    ? movableSelection[0] : undefined;
  // El margen también se muestra en piezas que solo permiten editar texto y no tienen controles de arrastre.
  const activeGuides = interactive && snapGuides ? guides ?? undefined : undefined;
  useLayoutEffect(() => {
    // El tirador se reserva para una capa. La caja de selección múltiple solo indica qué se moverá junto.
    const selected = selection?.length === 1 ? doc.layers.find((layer) => layer.id === selection[0]) : undefined;
    const node = content.current
      ?.getChildren()
      .find((n) => n.id() === selected?.id);
    transformer.current?.nodes(
      interactive && node && selected && !isConnector(selected) && canTransformLayer(selected, doc.type) ? [node] : [],
    );
  }, [selection, doc, interactive]);

  /** Abre un borrador sobre el nodo que Konva dibujó y selecciona su capa cuando hay controles de selección. */
  function beginTextEdit(layer: LayerData, group: Konva.Node) {
    if (!(group instanceof Konva.Group)) return;
    // Los textos curvos o con estilos por palabra usan un solo campo de texto para reescribir el contenido completo.
    const styled = group.findOne<Konva.Shape>(`.${curvedTextNodeName}`) ?? group.findOne<Konva.Shape>(`.${wordTextNodeName}`);
    const text = group.findOne<Konva.Text>(`.${canvasTextNodeName}`);
    const layout = styled ? canvasWordTextLayout(styled, layer) : text && canvasTextLayout(text);
    if (!layout) return;
    onSelect?.(layer.id);
    setTextSession({ id: layer.id, original: layer.text, layout });
  }

  /** Busca el texto de una pieza al hacer doble clic, con la selección y el arrastre de fotos disponibles debajo. */
  function editPieceText({ target }: Konva.KonvaEventObject<MouseEvent | TouchEvent>) {
    const art = content.current;
    if (!art) return;
    const hit = target.findAncestor((node: Konva.Node) => node.getParent() === art, true);
    if (!hit && target !== art.getStage()) return;

    // Revisa las capas de adelante hacia atrás hasta llegar a la que recibió el clic de Konva.
    for (const node of art.getChildren().slice().reverse()) {
      if (node === hit) return;
      const layer = doc.layers.find((item) => item.id === node.id());
      if (!layer || !canEditCanvasText(layer, doc.type)) continue;
      const point = node.getRelativePointerPosition();
      // La posición local toma en cuenta el giro y el zoom, incluso aunque la capa deje pasar los clics.
      if (point && point.x >= 0 && point.x <= layer.width && point.y >= 0 && point.y <= layer.height) {
        beginTextEdit(layer, node);
        return;
      }
    }
  }

  /** Cierra el campo. Si hay texto confirmado, entrega el cambio junto con el valor original al editor. */
  function finishTextEdit(text?: string) {
    setTextSession(null);
    if (textSession && text !== undefined) onEditText?.(textSession.id, textSession.original, text);
  }

  const canEditPieceText = doc.type === "piece" && onEditText && fontsReady;
  const layerMap = new Map(doc.layers.map((entry) => [entry.id, entry]));
  const groupMotionMap = isAnimating ? buildGroupMotionMap(doc, motionTimeMs, motionDurationMs) : null;
  const stage = (
    <Stage
      width={renderViewport?.width ?? Math.max(1, Math.round(doc.width * scale))}
      height={renderViewport?.height ?? Math.max(1, Math.round(doc.height * scale))}
      scaleX={scale}
      scaleY={scale}
      ref={stageRef}
      style={crop.preview ? { cursor: "move" } : undefined}
      onWheel={crop.wheel}
      onMouseMove={crop.move}
      onMouseLeave={crop.leave}
      onMouseDown={(e) => {
        crop.mouseDown(e);
        if (e.target === e.target.getStage() && (!e.evt.shiftKey || doc.type === "piece")) onSelect?.("");
      }}
      onDblClick={canEditPieceText ? editPieceText : undefined}
      onDblTap={canEditPieceText ? editPieceText : undefined}
    >
      <Layer listening={!!onSelect}>
        <Group
          name={artworkNodeName}
          ref={content}
          clipWidth={doc.width}
          clipHeight={doc.height}
        >
          {/* En Producción, las capas fijas dejan pasar clics y arrastres a la foto editable que queda debajo. */}
          {doc.layers
            .filter((l) => l.visible)
            .map((l) => {
              const transformable = canTransformLayer(l, doc.type);
              const connector = isConnector(l);
              // Los extremos fijos se editan con su propio tirador. El grupo conserva su arrastre conjunto.
              const draggable = !!onMove && transformable &&
                (!connectorIsAttached(l) || movableSelection.length > 1 && movableSelection.includes(l));
              // En una plantilla, el nodo movible ya recibe los clics y puede abrir su propio campo.
              const editableText = doc.type === "template" && onEditText && fontsReady && canEditCanvasText(l, doc.type);
              const clipFrame = l.clipTo ? layerMap.get(l.clipTo) : undefined;
              const isTextClip = Boolean(clipFrame && acceptsTextClipFrame(clipFrame));
              const clipFunc = clipFrame && !isTextClip && acceptsClipFrame(clipFrame) ? layerClipFunc(clipFrame) : undefined;
              const hasGlass = backdropBlurRadius(l) > 0;
              const baseItem = l.id === photoCropTarget?.id && crop.preview ? { ...l, ...crop.preview } : l;
              const rawMotionFrame = evaluateLayerMotion(baseItem, motionTimeMs, doc.motion, motionDurationMs);
              const groupMotion = groupMotionMap?.get(l.id);
              const motionFrame = groupMotion ? composeLayerMotionWithGroup(baseItem, rawMotionFrame, groupMotion) : rawMotionFrame;
              const ambientBg = isAnimating && baseItem.kind === "background"
                ? evaluateAmbientBackground(baseItem, doc.motion?.ambientBackground, motionTimeMs, doc.motion, motionDurationMs)
                : { layer: baseItem, radialScale: 1 };
              const liveLayer = isAnimating
                ? applyLiveProgressBarMotion(ambientBg.layer, motionTimeMs, motionDurationMs, motionSeriesProgress) : ambientBg.layer;
              const activeItem = motionFrame.cameraMode !== "none"
                ? applyPhotoCameraMotion(liveLayer, motionFrame.cameraMode, motionFrame.cameraProgress, motionFrame.cameraIntensity) : liveLayer;
              const groupTransform = motionGroupTransform(activeItem, motionFrame, isAnimating, hasGlass);
              const textRevealProp = motionFrame.textRevealMode !== "none"
                ? { mode: motionFrame.textRevealMode, progress: motionFrame.textRevealProgress }
                : undefined;
              const groupClipFunc = composeLayerClipFunc(clipFunc, l.width, l.height, motionFrame.clipReveal);
              const renderArtwork = (onPhotoReady?: () => void) => {
                const artNode = (
                  <Artwork
                    item={activeItem}
                    image={images?.get(l.id)}
                    fontsReady={fontsReady}
                    onPhotoReady={onPhotoReady}
                    dataReveal={liveLayer !== ambientBg.layer ? 1 : motionFrame.dataRevealProgress}
                    strokeReveal={motionFrame.strokeRevealProgress}
                    countUp={motionFrame.countUpProgress}
                    textReveal={textRevealProp}
                    marqueeProgress={motionFrame.marqueeProgress}
                    ambientRadialScale={ambientBg.radialScale}
                    extraBlurPx={motionFrame.blurPx}
                  />
                );
                if (!hasGlass) return artNode;
                // Con vidrio esmerilado, el fondo difuminado se pinta al 100 % y la opacidad regula solo el tinte encima.
                return (
                  <>
                    <BackdropBlurArtwork item={activeItem} />
                    {l.kind === "badge" ? artNode : (
                      <Group opacity={l.opacity} {...layerBlendProps(l.blend)}>{artNode}</Group>
                    )}
                  </>
                );
              };
              const connectorBlurKey = motionFrame.strokeRevealProgress < 1 ? motionFrame.strokeRevealProgress.toFixed(3) : undefined;
              const textMaskMotionKey = isTextClip ? buildTextMaskMotionKey(motionFrame, groupTransform, motionTimeMs) : undefined;
              return <Group
                key={l.id}
                id={l.id}
                listening={interactive && transformable}
                x={groupTransform.x} y={groupTransform.y}
                offsetX={groupTransform.offsetX} offsetY={groupTransform.offsetY}
                scaleX={groupTransform.scaleX} scaleY={groupTransform.scaleY}
                width={l.width} height={l.height}
                rotation={groupTransform.rotation} opacity={groupTransform.opacity}
                clipFunc={groupClipFunc}
                {...(!hasGlass && layerBlendProps(l.blend))}
                draggable={interactive && draggable}
                onClick={interactive && transformable ? ({ evt }) => onSelect?.(l.id, evt.shiftKey) : undefined}
                onTap={interactive && transformable ? () => onSelect?.(l.id) : undefined}
                onDblClick={interactive && editableText ? ({ currentTarget }) => beginTextEdit(l, currentTarget) : undefined}
                onDblTap={interactive && editableText ? ({ currentTarget }) => beginTextEdit(l, currentTarget) : undefined}
                onDragStart={(event) => startDrag(l, event)}
                onDragMove={(event) => {
                  moveDrag(event);
                  connectors.refresh();
                }}
                onDragEnd={(event) => {
                  finishDrag(event);
                  connectors.reset();
                }}
                onTransform={connectors.refresh}
                onTransformEnd={(e) => {
                  const n = e.target;
                  const width = Math.max(1, l.width * n.scaleX()),
                    height = Math.max(1, l.height * n.scaleY());
                  n.scale({ x: 1, y: 1 });
                  onChange?.(l.id, {
                    width: Math.round(width),
                    height: Math.round(height),
                    rotation: Math.round(n.rotation()),
                    x: Math.round(n.x()),
                    y: Math.round(n.y()),
                  });
                  connectors.reset();
                }}
              >
                {connector ? (
                  <BlurredGroup item={l} extraBlurPx={motionFrame.blurPx} cacheKey={connectorBlurKey}>
                    <ConnectorArtwork item={l} points={connectors.localPoints(l)} strokeReveal={motionFrame.strokeRevealProgress} />
                  </BlurredGroup>
                ) : <>
                  <Rect width={l.width} height={l.height} fill="transparent" />
                  {isTextClip && clipFrame ? (
                    <TextMaskedGroup
                      item={activeItem}
                      frame={clipFrame}
                      fontsReady={fontsReady}
                      motionKey={textMaskMotionKey}
                      renderChildren={renderArtwork}
                    />
                  ) : renderArtwork()}
                </>}
              </Group>;
            })}
        </Group>
        {onSelect && (
          <Transformer
            ref={transformer}
            visible={!editingLayer}
            ignoreStroke
            flipEnabled={false}
            borderStroke={selectionColor}
            anchorFill="white"
            anchorStroke={selectionColor}
            anchorSize={7}
            rotateAnchorOffset={18}
            boundBoxFunc={(old, b) => (b.width < 4 || b.height < 4 ? old : b)}
          />
        )}
        {selectionBox && (
          <Rect ref={outline} {...selectionBox} listening={false}
            stroke={selectionColor} strokeWidth={2} strokeScaleEnabled={false} dash={[5 / scale, 4 / scale]} />
        )}
        {connectorSelection && onChange && (
          <ConnectorHandles item={connectorSelection} points={connectors.handlePoints(connectorSelection)} scale={scale}
            snap={connectors.snapFor(connectorSelection.id)}
            onPreview={(end, point, free) => connectors.moveEnd(connectorSelection.id, end, point, scale, free)}
            onCommit={(end, point, free) => connectors.commitEnd(connectorSelection, end, point, scale, free)} />
        )}
      </Layer>
      {(activeGuides || safeArea || layoutGrid) && (
        <CanvasGuides positions={activeGuides} safeArea={safeArea} layoutGrid={layoutGrid} width={doc.width} height={doc.height} />
      )}
    </Stage>
  );
  return (
    <>
      {stage}
      {textSession && editingLayer && (
        <CanvasTextEditor key={textSession.id} name={editingLayer.name} value={textSession.original}
          layout={textSession.layout} scale={scale} onFinish={finishTextEdit} />
      )}
    </>
  );
}
/**
 * Prepara el lienzo del anuncio con sus fuentes e imágenes y lo mantiene vivo durante la operación.
 * Reutiliza `withAnimatedScene` en modo estático (`initialTimeMs = undefined`) para compartir
 * exactamente el mismo renderizador entre PNG, medición y exportación animada.
 */
export function withRenderedScene<T>(
  doc: TemplateDocument,
  useStage: (stage: Konva.Stage) => T | Promise<T>,
  scale = 1,
  renderViewport?: SceneProps["renderViewport"],
): Promise<T> {
  return withAnimatedScene(doc, ({ stage }) => useStage(stage), { scale, renderViewport });
}

/** Devuelve el PNG al tamaño original en píxeles, independientemente del zoom del editor. */
export function renderPNG(doc: TemplateDocument) {
  return withRenderedScene(doc, (stage) => toBlob(stage.toCanvas({ pixelRatio: 1 })));
}
/** Descarga en el navegador el PNG que genera el renderizador de Qroma. */
export async function exportPNG(doc: TemplateDocument) {
  download(doc.name + ".png", await renderPNG(doc));
}
