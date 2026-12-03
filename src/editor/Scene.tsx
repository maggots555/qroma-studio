import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import Konva from "konva";
import {
  Stage,
  Layer,
  Group,
  Rect,
  Text,
  Line,
  Path,
  Image as CanvasImage,
  Transformer,
} from "react-konva";
import { canvasFont, ensureDocumentFonts } from "./fonts";
import { arcPath, isArcStyle } from "./arcGeometry";
import { hasBrandArtwork, isGradientStyle, techDesignOf } from "./designs";
import { diagonalDesignOf } from "./diagonals";
import { BadgeArtwork, BrandArtwork, GradientArtwork, PatternArtwork } from "./DesignArtwork";
import { graphics, isGraphicStyle } from "./graphics";
import { acceptsShapeShadow, shapeShadowProps } from "./shapeShadow";
import { canEditCanvasText, canTransformLayer, type TemplateDocument, type LayerData } from "./model";
import { ContactShadow } from "./ContactShadow";
import { ConnectorArtwork, ConnectorHandles } from "./ConnectorArtwork";
import { connectorIsAttached, isConnector } from "./connectors";
import { photoCropBox } from "./photoCrop";
import { photoFrameClip } from "./photoFrame";
import { assets, decode, download } from "./storage";
import { canvasTextNodeName, TextArtwork } from "./TextArtwork";
import { CanvasGuides } from "./CanvasGuides";
import { canvasTextLayout, canvasWordTextLayout, CanvasTextEditor } from "./CanvasTextEditor";
import { wordTextNodeName } from "./WordTextArtwork";
import { useLayerDrag } from "./useLayerDrag";
import { useConnectorPreview } from "./useConnectorPreview";
import { photoBitmapNodeName, usePhotoCropGesture } from "./usePhotoCropGesture";
import type { LayerPosition } from "./layerLayout";
import type { SafeArea } from "./safeArea";

// Konva pinta la selección en el lienzo. Usa el mismo cobalto que el borde de la capa en la lista.
const selectionColor = "#2563eb";
// La medición encuentra las capas del anuncio en este nodo del lienzo.
export const artworkNodeName = "art";

export type Bitmap = HTMLImageElement | HTMLCanvasElement;
const bitmaps = new Map<
  string,
  { image: Promise<HTMLImageElement>; pixels: number }
>();
/**
 * Carga y decodifica una imagen por su identificador. Las capas que la necesitan comparten la misma promesa.
 * La caché conserva las imágenes recientes y libera las más antiguas según su cantidad y su costo en píxeles.
 */
export function loadImage(id: string) {
  const cached = bitmaps.get(id);
  if (cached) {
    bitmaps.delete(id);
    bitmaps.set(id, cached);
    return cached.image;
  }
  const entry = { image: assets.get(id).then(decode), pixels: 0 };
  bitmaps.set(id, entry);
  void entry.image.then(
    (image) => {
      entry.pixels = image.naturalWidth * image.naturalHeight;
      let pixels = [...bitmaps.values()].reduce(
        (sum, item) => sum + item.pixels,
        0,
      );
      for (const [key, item] of bitmaps) {
        if (pixels <= 24_000_000 && bitmaps.size <= 48) break;
        if (!item.pixels) continue;
        bitmaps.delete(key);
        pixels -= item.pixels;
      }
    },
    () => bitmaps.delete(id),
  );
  return entry.image;
}
/** Crea un lienzo auxiliar con las dimensiones indicadas en píxeles. */
export function surface(width: number, height: number) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}
/** Convierte el lienzo en un archivo PNG y avisa si el navegador falla al generarlo. */
export function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((ok, fail) =>
    canvas.toBlob(
      (b) => (b ? ok(b) : fail(Error("No se pudo generar el PNG."))),
      "image/png",
    ),
  );
}
/**
 * Prepara la foto que se dibuja en pantalla y en el PNG. Devuelve la imagen original si no requiere retoque.
 * Para aplicar contraste o una máscara usa un lienzo auxiliar de hasta 3200 píxeles por lado.
 * La transparencia de la máscara decide qué partes de la foto siguen visibles.
 */
export async function renderPhoto(
  id: string,
  mask: string | null,
  enhance: boolean,
): Promise<Bitmap> {
  const image = await loadImage(id);
  if (!mask && !enhance) return image;
  const scale = Math.min(
    1,
    3200 / Math.max(image.naturalWidth, image.naturalHeight),
  );
  const c = surface(
    Math.max(1, Math.round(image.naturalWidth * scale)),
    Math.max(1, Math.round(image.naturalHeight * scale)),
  );
  const ctx = c.getContext("2d")!;
  if (enhance) ctx.filter = "contrast(1.12) saturate(1.12)";
  ctx.drawImage(image, 0, 0, c.width, c.height);
  ctx.filter = "none";
  if (mask) {
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(await loadImage(mask), 0, 0, c.width, c.height);
  }
  return c;
}
/** Carga la combinación de foto, máscara y mejora de esta capa y muestra su estado mientras espera. */
function Photo({ item: l }: { item: LayerData }) {
  const key = [l.assetId, l.maskId, l.enhanced].join("|");
  const [loaded, set] = useState<{ key: string; image: Bitmap | null } | null>(
    null,
  );
  useEffect(() => {
    let alive = true;
    if (l.assetId)
      renderPhoto(l.assetId, l.maskId, l.enhanced)
        .then((image) => {
          if (alive) set({ key, image });
        })
        .catch(() => {
          if (alive) set({ key, image: null });
        });
    return () => {
      alive = false;
    };
  }, [key, l.assetId, l.maskId, l.enhanced]);
  const image = loaded?.key === key ? loaded.image : null;
  return (
    <PhotoArtwork
      item={l}
      image={image}
      failed={loaded?.key === key && !image}
    />
  );
}

/**
 * Ajusta la foto a su caja y aplica el zoom sobre esa escala base. La posición decide qué zona
 * queda visible. La sombra de apoyo se dibuja detrás del producto, en el mismo marco.
 * El reflejo usa la parte inferior de la caja para dibujar una copia invertida.
 * El marco recorta la caja final, incluido el reflejo, tanto en el lienzo como al exportar.
 */
function PhotoArtwork({
  item: l,
  image,
  failed = false,
}: {
  item: LayerData;
  image: Bitmap | null;
  failed?: boolean;
}) {
  const clipFunc = photoFrameClip(l);
  // La caja temporal usa grises neutros y texto oscuro para distinguirse de una foto cargada.
  if (!image)
    return (
      <Group clipFunc={clipFunc}>
        <Rect
          width={l.width}
          height={l.height}
          fill="#e2e8f0"
          dash={[7, 6]}
          stroke="#64748b"
        />
        <Text
          width={l.width}
          height={l.height}
          align="center"
          verticalAlign="middle"
          text={
            failed
              ? "Imagen no disponible"
              : l.assetId
                ? "Cargando imagen…"
                : "Agregar imagen"
          }
          fill="#334155"
          fontFamily={canvasFont("Arial")}
          fontSize={Math.max(12, Math.min(28, l.width / 12))}
        />
      </Group>
    );
  // Usa el mismo cálculo que el gesto directo para que el píxel bajo el puntero siga en su lugar.
  const { width: w, imageHeight: dh, height: h, x, y } = photoCropBox(l, image);
  return (
    <Group clipWidth={l.width} clipHeight={l.height} clipFunc={clipFunc}>
      <Group clipWidth={l.width} clipHeight={h}>
        <ContactShadow item={l} image={image} />
        <CanvasImage
          name={photoBitmapNodeName}
          image={image}
          x={x}
          y={y}
          width={w}
          height={dh}
        />
      </Group>
      {l.reflection && (
        <Group y={h} clipWidth={l.width} clipHeight={l.height - h}>
          <CanvasImage
            image={image}
            x={x}
            y={h - y}
            width={w}
            height={dh}
            scaleY={-1}
            opacity={0.22}
          />
        </Group>
      )}
    </Group>
  );
}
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
    <Group x={design?.flip ? width : 0} scaleX={design?.flip ? -1 : 1}>{shapes}</Group>
  </Group>;
}

/** Dibuja cada capa. El editor y el PNG comparten el mismo ajuste de texto y el mismo dibujo. */
function Artwork({
  item: l,
  image,
  fontsReady,
}: {
  item: LayerData;
  image?: Bitmap;
  // Hasta que los archivos cargan, no se pinta el texto: si no, el
  // navegador lo mediría con Arial del sistema y luego lo movería.
  fontsReady: boolean;
}) {
  const w = l.width,
    h = l.height;
  // Las fotos y logos con imagen usan el recurso guardado. Un logo de texto se dibuja en el lienzo.
  if (l.assetId || l.kind === "photo" || (l.kind === "logo" && !hasBrandArtwork(l)))
    return image ? <PhotoArtwork item={l} image={image} /> : <Photo item={l} />;
  if (diagonalDesignOf(l)) {
    return <DiagonalBands item={l} />;
  }
  if (l.kind === "graphic" && l.style !== "plain" && isGraphicStyle(l.style)) {
    const graphic = graphics[l.style];
    // Los arcos usan sus ajustes guardados. Cada forma escala su trazado a la caja de la capa.
    const path = isArcStyle(l.style) ? arcPath(l.style, l.design) : graphic.path;
    const scaleX = w / graphic.width;
    const scaleY = h / graphic.height;
    // La forma está ampliada para llenar la capa. La sombra se calcula en píxeles del anuncio y se compensa esa escala.
    return <Path data={path} fill={l.color} scaleX={scaleX} scaleY={scaleY}
      {...shapeShadowProps(l.shapeShadow ?? 0, w, h, { x: scaleX, y: scaleY })} />;
  }
  if (l.kind === "background" && isGradientStyle(l.style)) return <GradientArtwork item={l} />;
  const pattern = l.kind === "graphic" && techDesignOf(l.style);
  if (pattern) return <PatternArtwork item={l} style={pattern.id} />;
  if (hasBrandArtwork(l)) return <BrandArtwork item={l} fontsReady={fontsReady} />;
  if (l.kind === "badge") return <BadgeArtwork item={l} fontsReady={fontsReady} />;
  if (l.kind === "text") return <TextArtwork item={l} fontsReady={fontsReady} />;
  // El rectángulo suelto también es la forma «plain». Un fondo sólido no lleva esta sombra.
  const shadow = acceptsShapeShadow(l) ? shapeShadowProps(l.shapeShadow ?? 0, w, h) : {};
  return <Rect width={w} height={h} fill={l.color} {...shadow} />;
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
  stageRef?: React.RefObject<Konva.Stage | null>;
  images?: ReadonlyMap<string, Bitmap>;
  fontsReady?: boolean;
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
  stageRef,
  images,
  fontsReady = true,
}: SceneProps) {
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
  const interactive = Boolean(onSelect);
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
    // Los estilos por palabra siguen usando un solo campo de texto para reescribir el título completo.
    const styled = group.findOne<Konva.Shape>(`.${wordTextNodeName}`);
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
              return <Group
                key={l.id}
                id={l.id}
                listening={transformable}
                x={l.x}
                y={l.y}
                width={l.width}
                height={l.height}
                rotation={l.rotation}
                opacity={l.opacity}
                draggable={draggable}
                onClick={transformable ? ({ evt }) => onSelect?.(l.id, evt.shiftKey) : undefined}
                onTap={transformable ? () => onSelect?.(l.id) : undefined}
                onDblClick={editableText ? ({ currentTarget }) => beginTextEdit(l, currentTarget) : undefined}
                onDblTap={editableText ? ({ currentTarget }) => beginTextEdit(l, currentTarget) : undefined}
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
                {connector ? <ConnectorArtwork item={l} points={connectors.localPoints(l)} /> : <>
                  <Rect width={l.width} height={l.height} fill="transparent" />
                  <Artwork
                    item={l.id === photoCropTarget?.id && crop.preview ? { ...l, ...crop.preview } : l}
                    image={images?.get(l.id)}
                    fontsReady={fontsReady}
                  />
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
          <ConnectorHandles item={connectorSelection} points={connectors.points(connectorSelection)} scale={scale}
            onPreview={(end, point) => connectors.moveEnd(connectorSelection.id, end, point)}
            onCommit={(end, point, free) => connectors.commitEnd(connectorSelection, end, point, free)} />
        )}
      </Layer>
      {(activeGuides || safeArea) && (
        <CanvasGuides positions={activeGuides} safeArea={safeArea} width={doc.width} height={doc.height} />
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
 * La escala reduce la superficie cuando solo se necesita leer las medidas lógicas de las capas.
 * La superficie opcional se mide en píxeles y permite exportar regiones sin reservar el lienzo completo.
 */
export async function withRenderedScene<T>(
  doc: TemplateDocument,
  useStage: (stage: Konva.Stage) => T | Promise<T>,
  scale = 1,
  renderViewport?: SceneProps["renderViewport"],
): Promise<T> {
  const visible = doc.layers.filter((layer) => layer.visible);
  const images = new Map<string, Bitmap>();
  for (const l of visible) {
    // Un logo dibujado con texto y símbolo ya tiene lo necesario para exportarse.
    if (
      (l.kind === "photo" || l.kind === "logo") &&
      !l.assetId &&
      !hasBrandArtwork(l)
    )
      throw Error("Agrega una imagen en «" + l.name + "».");
    if (l.assetId) {
      try {
        images.set(l.id, await renderPhoto(l.assetId, l.maskId, l.enhanced));
      } catch {
        throw Error("No se pudo cargar la imagen de «" + l.name + "».");
      }
    }
  }
  // Sin esto, Konva mediría el texto con la fuente del sistema.
  await ensureDocumentFonts(doc);
  const root = createRoot(document.createElement("div"));
  const ref = { current: null as Konva.Stage | null };
  try {
    const originalRatio = Konva.pixelRatio;
    try {
      // Usa un píxel físico por unidad del lienzo aunque el equipo tenga una pantalla de alta densidad.
      Konva.pixelRatio = 1;
      flushSync(() =>
        root.render(
          <Scene doc={doc} scale={scale} renderViewport={renderViewport} images={images} stageRef={ref} />,
        ),
      );
    } finally {
      Konva.pixelRatio = originalRatio;
    }
    const stage = ref.current;
    if (!stage) throw Error("No se pudo preparar el lienzo del anuncio.");
    return await useStage(stage);
  } finally {
    root.unmount();
  }
}

/** Devuelve el PNG al tamaño original en píxeles, independientemente del zoom del editor. */
export function renderPNG(doc: TemplateDocument) {
  return withRenderedScene(doc, (stage) => toBlob(stage.toCanvas({ pixelRatio: 1 })));
}
/** Descarga en el navegador el PNG que genera el renderizador de Qroma. */
export async function exportPNG(doc: TemplateDocument) {
  download(doc.name + ".png", await renderPNG(doc));
}
