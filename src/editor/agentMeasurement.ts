import Konva from "konva";
import { photoCard, photoOpaqueKey, photoOpaqueMetrics } from "./assetCard";
import { innerTextLayer } from "./badgeLayout";
import { findBubbleForText, recommendBubbleForText, type BubbleBoxRecommendation } from "./bubbleFit";
import { connectorCoversWord } from "./connectorCoverage";
import { connectorBounds, connectorPoints, connectorReportPath, connectorSettings, isConnector, type ConnectorPoint, type ConnectorRoute } from "./connectors";
import { measuredRuleLine, type MeasuredRuleLine } from "./ruleLineGeometry";
import { groupLayers } from "./layerGroups";
import { effectiveLayerBounds } from "./layerClip";
import { layerBounds, layerSelectionBounds, selectionBounds, type Bounds } from "./layerLayout";
import { layerContentBounds } from "./shapeContentBox";
import { photoVisibleBounds } from "./opaqueBounds";
import { logoCoverageWarnings, type LogoCoverageWarning } from "./logoCoverage";
import { konvaLineBoxes, wordsOnTextNode } from "./textMeasure";
import type { LayerData, TemplateDocument } from "./model";
import { artworkNodeName, withRenderedScene } from "./Scene";
import { contrastWarnings, glyphSamplePoints, type ContrastProbe, type ContrastWarning } from "./readability";
import { paletteWarnings, type PaletteWarning } from "./paletteAgreement";
import { missingGlyphWarnings, type MissingGlyphWarning } from "./glyphSupport";
import { measuredCardInnerMargins, type ContainerInnerMargins } from "./containerFit";
import { containerEmptySpaceWarnings, type EmptySpaceWarning } from "./emptySpaceWarning";
import { canvasFont } from "./fonts";
import { safeAreaForDocument } from "./safeArea";
import { canvasTextNodeName } from "./TextArtwork";
import { curvedTextNodeName } from "./CurvedTextArtwork";
import { layoutCurvedText } from "./curvedTextLayout";
import { defaultTextOutlineColor } from "./textEffects";
import { diagnoseTextShrink, type TextShrinkDiagnosis } from "./textFit";
import { highlightSplitWarnings, type HighlightSplitWarning } from "./highlightSplitWarning";
import { orphanWordWarnings, type OrphanWordWarning } from "./orphanWordWarning";
import { wordBreakWarnings, type WordBreakWarning } from "./wordBreakWarning";
import { wordTextNodeName } from "./WordTextArtwork";
import { layoutWordText } from "./wordTextLayout";

type Clearance = { left: number; top: number; right: number; bottom: number };
type LayerReference = { layer: string; index: number };
type MeasurementWarning = LogoCoverageWarning | WordBreakWarning | HighlightSplitWarning | OrphanWordWarning | MissingGlyphWarning | EmptySpaceWarning | PaletteWarning | ContrastWarning | (LayerReference & (
  | ({ code: "TEXT_SHRUNK"; reductionPx: number; recommendedBubble?: BubbleBoxRecommendation } & Partial<TextShrinkDiagnosis>)
  | { code: "TEXT_CLIPPED" }
  | { code: "OUTSIDE_SAFE_AREA"; overflowPx: Clearance }
  | { code: "CLEAR_LIGHT_ON_DARK" }
  | { code: "TEXT_COVERED"; word: number; cover: string; coverIndex: number }
));
type MeasuredLayer = {
  id?: string;
  index: number;
  name: string;
  kind: LayerData["kind"];
  bounds: Bounds;
  /** Caja segura interior en píxeles para globos, rectángulos con borde cómic y formas contenedor (sellos, círculos, estrellas, etc.). */
  contentBox?: Bounds;
  /** Márgenes internos reales (arriba, abajo, izquierda, derecha y altura recomendada) de una tarjeta `plain` con contenido. */
  innerMargins?: ContainerInnerMargins;
  /** Caja visible real sin píxeles transparentes en píxeles del anuncio, para capas photo con fondo recortado. */
  opaqueBounds?: Bounds;
  /** Nombre del marco que recorta esta capa cuando `clipTo` está activo. */
  clipTo?: string;
  /** Orientación, grosor real en píxeles y patrón de una línea divisoria (`style: "ruleLine"`). */
  ruleLine?: MeasuredRuleLine;
  text?: ReturnType<typeof measureText> | ReturnType<typeof measureWordText> | ReturnType<typeof measureCurvedText>;
  connector?: {
    start: ConnectorPoint;
    end: ConnectorPoint;
    thickness: number;
    route?: ConnectorRoute;
    curve?: number;
    dash?: "solid" | "dashed" | "dotted";
    outlineWidth?: number;
    points?: ConnectorPoint[];
    controlPoints?: [ConnectorPoint, ConnectorPoint];
  };
  safeAreaClearancePx?: Clearance;
};

/** Lleva las cajas de los renglones a las coordenadas del anuncio, incluido el giro de la capa. */
function textBounds(node: Konva.Node, art: Konva.Group, lines: Bounds[]) {
  const transform = node.getAbsoluteTransform(art);
  const { rotation } = transform.decompose();
  const box = selectionBounds(lines.filter(({ width }) => width > 0).map(({ x, y, width, height }) => ({
    ...transform.point({ x, y }), width, height, rotation,
  })));
  return box ? roundBox(box) : null;
}

/** Redondea una medida en píxeles a centésimas para evitar ruido de punto flotante en el informe JSON. */
function roundPx(value: number): number {
  return Number(value.toFixed(2));
}

/** Redondea una posición a centésimas de píxel para que el informe no arrastre ruido del giro. */
function roundPoint({ x, y }: ConnectorPoint): ConnectorPoint {
  return { x: roundPx(x), y: roundPx(y) };
}

/** Redondea una caja a la misma precisión que los puntos del informe. */
function roundBox(box: Bounds): Bounds {
  return {
    ...roundPoint(box),
    width: roundPx(box.width),
    height: roundPx(box.height),
  };
}

/**
 * Lleva una caja local del nodo de texto a píxeles del anuncio.
 * Incluye el giro y el desplazamiento de un distintivo o un logo.
 */
function documentWordBox(node: Konva.Node, art: Konva.Group, local: Bounds) {
  const transform = node.getAbsoluteTransform(art);
  const { rotation } = transform.decompose();
  const origin = transform.point({ x: local.x, y: local.y });
  return roundBox(layerBounds({ ...origin, width: local.width, height: local.height, rotation }));
}

/** Lee el tamaño, los renglones y la caja tipográfica que Konva usó para dibujar la capa. */
function measureText(node: Konva.Text, item: LayerData, art: Konva.Group) {
  // Usa las líneas calculadas por Konva para conservar sus saltos y anchos, incluidos los espacios entre letras.
  const lines = node.textArr.map(({ text, width }) => ({ text, width: roundPx(width) }));
  const fontSize = node.fontSize();
  // La transformación incluye el giro y el espacio para el símbolo o la placa, sin el zoom del lienzo.
  const lineBoxesOfNode = konvaLineBoxes(node);
  // Cada palabra trae su caja en píxeles del anuncio para poder anclar un adorno sin adivinar el ancho.
  const words = wordsOnTextNode(node).map((word) => ({
    index: word.index, text: word.text, line: word.line, ...documentWordBox(node, art, word),
  }));

  return {
    fontFamily: canvasFont(item.style === "wordmark" && item.kind === "logo" ? "Arial" : item.font),
    ...(item.italic && { italic: true }),
    // En Trazo de señal la fuente se calcula a partir del tamaño del símbolo.
    requestedFontSize: item.style === "wordmark" && item.kind === "logo" ? null : item.fontSize,
    fontSize,
    lines,
    words,
    // Las líneas vacías sí desplazan las siguientes, pero no ocupan espacio visible por sí mismas.
    bounds: textBounds(node, art, lineBoxesOfNode),
    // Los saltos automáticos pueden quitar espacios sin perder el contenido del anuncio.
    clipped: lines.map(({ text }) => text).join("").replace(/\s/g, "") !== item.text.replace(/\s/g, ""),
  };
}

/** Devuelve el titular o distintivo con estilos como un solo bloque y reporta el estilo dibujado de cada palabra. */
function measureWordText(node: Konva.Shape, item: LayerData, art: Konva.Group) {
  const layout = layoutWordText(innerTextLayer(item));
  // Lee el mismo cálculo que usa el dibujo, antes del zoom aplicado al lienzo.
  return {
    fontFamily: layout.family,
    ...(item.italic && { italic: true }),
    requestedFontSize: item.fontSize,
    fontSize: layout.fontSize,
    lines: layout.lines.map(({ text, width }) => ({ text, width: roundPx(width) })),
    bounds: textBounds(node, art, layout.lines),
    clipped: !layout.fits,
    words: layout.lines.flatMap((line, lineIndex) => line.words.map((word) => ({
      index: word.index, text: word.text, ink: word.ink, bold: word.bold,
      ...(word.italic && { italic: true }),
      ...(word.highlight && { highlight: word.highlight }),
      ...(word.shadowColor && { shadowColor: word.shadowColor }),
      fontSize: word.fontSize, requestedFontSize: word.requestedSize, line: lineIndex,
      ...documentWordBox(node, art, {
        x: line.x + word.x, y: line.y, width: word.width, height: line.height,
      }),
    }))),
  };
}

/** Devuelve las medidas reales de una capa de texto curvo, con la caja de cada palabra y el arco completo. */
function measureCurvedText(node: Konva.Shape, item: LayerData, art: Konva.Group) {
  const layout = layoutCurvedText(item);
  const lineBoxes = layout.lines.map((line) => line.bounds).filter((box) => box.width > 0);
  return {
    fontFamily: layout.family,
    ...(item.italic && { italic: true }),
    requestedFontSize: item.fontSize,
    fontSize: layout.fontSize,
    curve: layout.curve,
    lines: layout.lines.map(({ text, width }) => ({ text, width: roundPx(width) })),
    bounds: textBounds(node, art, lineBoxes.length ? lineBoxes : [layout.bounds]),
    clipped: !layout.fits,
    words: layout.words.map((word) => ({
      index: word.index, text: word.text, ink: word.ink, bold: word.bold,
      ...(word.italic && { italic: true }),
      ...(word.highlight && { highlight: word.highlight }),
      ...(word.shadowColor && { shadowColor: word.shadowColor }),
      fontSize: word.fontSize, requestedFontSize: word.requestedSize, line: word.line,
      ...documentWordBox(node, art, word.bounds),
    })),
  };
}

/** Devuelve el espacio libre por borde en píxeles. Una cifra negativa indica cuánto cruza el margen. */
function clearanceOf(bounds: Bounds, safe: Bounds): Clearance {
  // Las centésimas evitan avisos falsos cuando la trigonometría deja un residuo en un borde exacto.
  return {
    left: Number((bounds.x - safe.x).toFixed(2)),
    top: Number((bounds.y - safe.y).toFixed(2)),
    right: Number((safe.x + safe.width - (bounds.x + bounds.width)).toFixed(2)),
    bottom: Number((safe.y + safe.height - (bounds.y + bounds.height)).toFixed(2)),
  };
}

/** Pasa los puntos locales del texto a píxeles del lienzo, donde se lee el fondo. */
function canvasPoints(node: Konva.Node, boxes: { x: number; y: number; width: number; height: number }[]) {
  const transform = node.getAbsoluteTransform();
  return boxes.flatMap((box) => glyphSamplePoints(box).map((point) => transform.point(point)));
}

/** Arma una sonda con la tinta, el contorno y la opacidad que realmente se dibujaron. */
function contrastProbe(
  item: LayerData,
  index: number,
  node: Konva.Node,
  boxes: { x: number; y: number; width: number; height: number }[],
  ink: string,
  fontSize: number,
  bold: boolean,
  word?: number,
): ContrastProbe | null {
  const points = canvasPoints(node, boxes);
  if (!points.length) return null;
  return {
    layer: item.name,
    index,
    ink,
    fontSize,
    bold,
    opacity: item.opacity,
    outlineColor: item.design?.textOutlineColor ?? defaultTextOutlineColor,
    outlineWidth: item.design?.textOutlineWidth ?? 0,
    ...(word !== undefined && { word }),
    points,
  };
}

/**
 * Prepara las zonas de texto que hay que comparar con el fondo.
 * Cada palabra con estilo propio se mide aparte, porque puede tener otra tinta o otro tamaño.
 */
function contrastProbes(
  item: LayerData,
  index: number,
  curved: Konva.Shape | undefined,
  styled: Konva.Shape | undefined,
  textNode: Konva.Text | undefined,
) {
  if (!item.text.trim()) return [];
  if (curved) {
    const transform = curved.getAbsoluteTransform();
    return layoutCurvedText(item).words.flatMap((word) => {
      const points = word.samplePoints.map((point) => transform.point(point));
      if (!points.length) return [];
      return [{
        layer: item.name,
        index,
        ink: word.ink,
        fontSize: word.fontSize,
        bold: word.bold,
        opacity: item.opacity,
        outlineColor: item.design?.textOutlineColor ?? defaultTextOutlineColor,
        outlineWidth: item.design?.textOutlineWidth ?? 0,
        word: word.index,
        points,
      }];
    });
  }
  if (styled) {
    return layoutWordText(innerTextLayer(item)).lines.flatMap((line) => line.words.flatMap((word) => {
      const probe = contrastProbe(item, index, styled, [{
        x: line.x + word.x, y: line.y, width: word.width, height: line.height,
      }], word.ink, word.fontSize, word.bold, word.index);
      return probe ? [probe] : [];
    }));
  }
  if (!textNode) return [];
  const probe = contrastProbe(item, index, textNode, konvaLineBoxes(textNode), item.ink, textNode.fontSize(), item.bold);
  return probe ? [probe] : [];
}

// Un filete o un subrayado que apenas roza la caja no es una tapa. Ocho píxeles en cada eje sí lo son.
const coverMinimumPx = 8;

/** Cruce de dos cajas. Un valor negativo significa que no se tocan. */
function overlapSize(a: Bounds, b: Bounds) {
  return {
    width: Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x),
    height: Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y),
  };
}

/**
 * Avisa cuando una capa dibujada encima tapa una palabra.
 * Una placa o una retícula que quedó detrás no avisa: el texto se pinta después y se lee.
 */
function coveredTextWarnings(layers: readonly MeasuredLayer[], connectors: ReadonlyMap<number, Konva.Node>): MeasurementWarning[] {
  const warnings: MeasurementWarning[] = [];
  for (const textLayer of layers) {
    const words = textLayer.text?.words;
    if (!words?.length) continue;
    for (const word of words) {
      const box = { x: word.x, y: word.y, width: word.width, height: word.height };
      for (const cover of layers) {
        if (cover.index <= textLayer.index) continue;
        // En recortes transparentes compara contra su silueta visible real para que el aire vacío no dispare falsos positivos.
        const overlap = overlapSize(box, cover.opaqueBounds ?? cover.bounds);
        if (overlap.width < coverMinimumPx || overlap.height < coverMinimumPx) continue;
        const connector = connectors.get(cover.index);
        if (connector && !connectorCoversWord(connector, box, coverMinimumPx)) continue;
        warnings.push({
          layer: textLayer.name, index: textLayer.index, code: "TEXT_COVERED",
          word: word.index, cover: cover.name, coverIndex: cover.index,
        });
      }
    }
  }
  return warnings;
}

/**
 * Reúne las medidas en píxeles e identifica las capas cuya clave ya existía antes de la receta.
 * También revisa el contraste, los logos cubiertos y qué caja conservaría el tamaño del texto.
 */
export async function measureDocument(doc: TemplateDocument, originalLayerIds?: ReadonlySet<string>) {
  const { name, width, height } = doc;
  const safeArea = safeAreaForDocument(doc) ?? null;
  // Precarga las cajas opacas de los recortes transparentes (incluidas fotos retocadas con maskId).
  const photoMetrics = await photoOpaqueMetrics(
    doc.layers.flatMap((item) => item.visible && item.opacity > 0 && item.kind === "photo" && item.assetId
      ? [{ assetId: item.assetId, maskId: item.maskId }] : []),
  );
  // La superficie solo sirve para montar los nodos. Las medidas se leen antes de aplicar esta escala.
  const scale = Math.min(1, 640 / Math.max(width, height));
  return withRenderedScene(doc, (stage) => {
    const art = stage.findOne<Konva.Group>(`.${artworkNodeName}`);
    if (!art) throw Error("No se encontraron las capas del anuncio.");
    const drawnLayers = new Map(art.getChildren().map((node) => [node.id(), node]));
    const layers: MeasuredLayer[] = [];
    const frames = new Map(doc.layers.map((item) => [item.id, item]));
    const connectorNodes = new Map<number, Konva.Node>();
    const warnings: MeasurementWarning[] = [];
    const probes: ContrastProbe[] = [];

    for (const [index, item] of doc.layers.entries()) {
      // El índice sigue la pila final de capas, incluso cuando hay capas ocultas o nombres repetidos.
      if (!item.visible || item.opacity === 0) continue;
      // Solo las claves guardadas en el archivo seguirán siendo válidas en la próxima llamada del dibujante.
      const clipFrame = item.clipTo ? frames.get(item.clipTo) : undefined;
      const contentBox = layerContentBounds(item);
      const bounds = roundBox(item.clipTo ? effectiveLayerBounds(item, frames) : layerBounds(item));
      const photoInfo = item.kind === "photo" && item.assetId ? photoMetrics.get(photoOpaqueKey(item.assetId, item.maskId)) : undefined;
      const opaqueBounds = photoInfo
        ? photoVisibleBounds(item, photoInfo, photoInfo.opaqueBounds, item.clipTo ? bounds : null)
        : null;
      const ruleLine = measuredRuleLine(item);
      const layer: MeasuredLayer = {
        index, name: item.name, kind: item.kind, bounds,
        ...(contentBox && { contentBox: roundBox(contentBox) }),
        ...(opaqueBounds && { opaqueBounds: roundBox(opaqueBounds) }),
        ...(clipFrame && { clipTo: clipFrame.name }),
        ...(ruleLine && { ruleLine }),
      };
      if (originalLayerIds?.has(item.id)) layer.id = item.id;
      layers.push(layer);
      const reference = { layer: item.name, index };
      // Los distintivos y logos pueden tener grupos internos antes de llegar al nodo de texto.
      const layerNode = drawnLayers.get(item.id);
      if (layerNode && isConnector(item)) {
        // El informe reporta los extremos, la ruta y la trayectoria real (`points` y, en curvas, `controlPoints`).
        const points = connectorPoints(item, frames);
        const settings = connectorSettings(item);
        const { points: path, controlPoints } = connectorReportPath(item, points);
        layer.bounds = roundBox(connectorBounds(item, points));
        layer.connector = {
          start: roundPoint(points.start), end: roundPoint(points.end), thickness: settings.thickness,
          ...(settings.route !== "straight" && { route: settings.route, points: path.map(roundPoint) }),
          ...(controlPoints && { controlPoints: [roundPoint(controlPoints[0]), roundPoint(controlPoints[1])] }),
          ...(settings.route === "curve" && settings.curve !== 0 && { curve: settings.curve }),
          ...(settings.dash !== "solid" && { dash: settings.dash }),
          ...(settings.outlineWidth > 0 && { outlineWidth: settings.outlineWidth }),
        };
        connectorNodes.set(index, layerNode);
      }
      if (layerNode instanceof Konva.Group && item.text.trim()) {
        const curved = layerNode.findOne<Konva.Shape>(`.${curvedTextNodeName}`);
        const styled = layerNode.findOne<Konva.Shape>(`.${wordTextNodeName}`);
        const textNode = layerNode.findOne<Konva.Text>(`.${canvasTextNodeName}`);
        layer.text = curved
          ? measureCurvedText(curved, item, art)
          : styled ? measureWordText(styled, item, art) : textNode && measureText(textNode, item, art);
        probes.push(...contrastProbes(item, index, curved, styled, textNode));
      }
      if (layer.text) {
        const text = layer.text;
        if (text.requestedFontSize !== null && text.fontSize < text.requestedFontSize) {
          // Diagnostica causa (alto, ancho o salto extra de renglón), tamaño sugerido y cajas en los ejes de la capa.
          const diagnosis = diagnoseTextShrink(item, text.fontSize, text.lines.length);
          const recommendedBox = diagnosis?.recommendedBox;
          const hostBubble = recommendedBox ? findBubbleForText(item, doc.layers) : null;
          const recommendedBubble = hostBubble && recommendedBox
            ? recommendBubbleForText(hostBubble.bubble, hostBubble.index, item, recommendedBox) : undefined;
          warnings.push({
            ...reference, code: "TEXT_SHRUNK", reductionPx: text.requestedFontSize - text.fontSize,
            ...diagnosis, ...(recommendedBubble && { recommendedBubble }),
          });
        }
        if (text.clipped) warnings.push({ ...reference, code: "TEXT_CLIPPED" });
        warnings.push(...wordBreakWarnings(item.name, index, item.text, text.lines));
        warnings.push(...highlightSplitWarnings(item.name, index, item.text, text.words));
        if (!text.clipped) warnings.push(...orphanWordWarnings(item.name, index, item.text, text.lines));
      }

      // El texto usa sus renglones. En logos y distintivos importa toda la caja, incluido su gráfico.
      // Otros recursos pueden llegar al borde del anuncio como parte del diseño.
      const marginBounds = item.kind === "text" ? layer.text?.bounds
        : item.kind === "logo" || item.kind === "badge" ? layer.bounds : null;
      if (safeArea && marginBounds) {
        const clearance = clearanceOf(marginBounds, safeArea);
        layer.safeAreaClearancePx = clearance;
        if (Object.values(clearance).some((value) => value < 0)) {
          warnings.push({
            ...reference,
            code: "OUTSIDE_SAFE_AREA",
            overflowPx: {
              left: Math.max(0, -clearance.left), top: Math.max(0, -clearance.top),
              right: Math.max(0, -clearance.right), bottom: Math.max(0, -clearance.bottom),
            },
          });
        }
      }
    }
    // Mide el logo completo antes de ocultar letras para leer el contraste.
    warnings.push(...logoCoverageWarnings(doc, art));
    // Oculta las letras para leer el fondo real. El lienzo se descarta al terminar, así que no hace falta restaurarlas.
    if (probes.length) {
      for (const node of [
        ...art.find(`.${canvasTextNodeName}`),
        ...art.find(`.${wordTextNodeName}`),
        ...art.find(`.${curvedTextNodeName}`),
      ]) node.hide();
      const pixels = stage.toCanvas({ pixelRatio: 1 });
      warnings.push(...contrastWarnings(pixels, probes));
    }
    warnings.push(...coveredTextWarnings(layers, connectorNodes));
    warnings.push(...paletteWarnings(doc));
    warnings.push(...missingGlyphWarnings(doc));
    warnings.push(...containerEmptySpaceWarnings(doc, layers));
    for (const [cardIndex, margins] of measuredCardInnerMargins(doc, layers)) {
      const target = layers.find((entry) => entry.index === cardIndex);
      if (target) target.innerMargins = margins;
    }
    // El grupo reporta la caja de todos sus miembros, que es la esquina que usa transform-group.
    const groups = doc.groups?.map((group) => {
      const members = groupLayers(doc, group);
      return { name: group.name, layers: members.map((item) => item.name), bounds: layerSelectionBounds(members, doc.layers) };
    });
    return { name, width, height, units: "px" as const, safeArea, layers, warnings, ...(groups?.length && { groups }) };
  }, scale);
}

/** Localiza la capa que la receta retocó, por nombre único o por la clave que ya traía el documento. */
function retouchTarget(doc: TemplateDocument, reference: unknown) {
  if (reference && typeof reference === "object" && "id" in reference && typeof reference.id === "string") {
    return doc.layers.find((item) => item.id === reference.id);
  }
  if (typeof reference !== "string") return undefined;
  const found = doc.layers.filter((item) => item.name === reference);
  return found.length === 1 ? found[0] : undefined;
}

/**
 * Avisa si clear-light se aplicó a una foto de fondo oscuro.
 * No detiene la exportación: el retoque ya quedó en la máscara y la persona puede revisarlo.
 */
export async function clearLightOnDarkWarnings(input: unknown, doc: TemplateDocument) {
  const changes = input && typeof input === "object" && "changes" in input && Array.isArray(input.changes)
    ? input.changes : [];
  const warnings: MeasurementWarning[] = [];
  const reported = new Set<number>();
  for (const change of changes) {
    if (!change || typeof change !== "object" || !("op" in change) || change.op !== "retouch") continue;
    if (!("actions" in change) || !Array.isArray(change.actions)) continue;
    if (!change.actions.some((action: unknown) => action && typeof action === "object" && "op" in action && action.op === "clear-light")) continue;
    const item = retouchTarget(doc, "layer" in change ? change.layer : undefined);
    if (!item?.assetId || item.kind !== "photo") continue;
    const index = doc.layers.indexOf(item);
    if (reported.has(index)) continue;
    let background: string;
    try {
      background = (await photoCard(item.assetId)).background;
    } catch {
      // Una foto que no se pudo abrir no debe ocultar el resto del informe.
      continue;
    }
    if (background !== "dark") continue;
    reported.add(index);
    warnings.push({ layer: item.name, index, code: "CLEAR_LIGHT_ON_DARK" });
  }
  return warnings;
}
