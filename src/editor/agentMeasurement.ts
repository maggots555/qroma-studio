import Konva from "konva";
import { photoCard, photoOpaqueKey, photoOpaqueMetrics } from "./assetCard";
import { innerTextLayer } from "./badgeLayout";
import { findBubbleForText, recommendBubbleForText, type BubbleBoxRecommendation } from "./bubbleFit";
import { bubbleOverlapWarnings, type BubbleOverlapWarning } from "./bubbleOverlapWarning";
import { bubbleTextEdgeWarnings, type BubbleTextEdgeWarning } from "./bubbleTextEdgeWarning";
import { connectorCrossingWarnings, type ConnectorCrossingWarning } from "./connectorClearance";
import { connectorLabelGeometry } from "./connectorLabel";
import { connectorLabelTightWarnings, type ConnectorLabelTightWarning } from "./connectorLabelWarning";
import { connectorBounds, connectorPoints, connectorReportPath, connectorSettings, isConnector, type ConnectorPoint, type ConnectorRoute } from "./connectors";
import { measuredRuleLine, type MeasuredRuleLine } from "./ruleLineGeometry";
import { groupLayers } from "./layerGroups";
import { effectiveLayerBounds } from "./layerClip";
import { layerBounds, layerSelectionBounds, selectionBounds, type Bounds } from "./layerLayout";
import { layerContentBounds, layerContentZones, type ContentZoneName } from "./shapeContentBox";
import { cutoutContentBounds, cutoutContentZones } from "./cutoutContentBox";
import { cutoutContentOverflowWarnings, type CutoutContentOverflowWarning } from "./cutoutOverflowWarning";
import { defaultLineHeight } from "./designs";
import { photoVisibleBounds } from "./opaqueBounds";
import { measurePhotoMetrics, photoMetricWarnings, type MeasuredPhoto, type PhotoMetricWarning } from "./photoMetrics";
import { photoCameraKeepZoneWarnings, type PhotoCameraKeepZoneWarning } from "./photoCameraKeepZones";
import { projectPhotoKeepZones } from "./photoKeepZones";
import { logoCoverageWarnings, type LogoCoverageWarning } from "./logoCoverage";
import { konvaLineBoxes, wordsOnTextNode } from "./textMeasure";
import type { LayerData, TemplateDocument } from "./model";
import { artworkNodeName, withRenderedScene } from "./Scene";
import { contrastWarnings, type ContrastProbe, type ContrastWarning } from "./readability";
import { backdropBlurRadius } from "./backdropBlur";
import { buildLayerContrastProbes } from "./contrastProbes";
import { paletteWarnings, type PaletteWarning, type PaletteWarningOptions } from "./paletteAgreement";
import { missingGlyphWarnings, type MissingGlyphWarning } from "./glyphSupport";
import { measuredCardInnerMargins, type ContainerInnerMargins } from "./containerFit";
import { containerEmptySpaceWarnings, type EmptySpaceWarning } from "./emptySpaceWarning";
import { canvasFont } from "./fonts";
import { measureQromaTextWidth } from "./canvasTextMeasure";
import { safeAreaForDocument, safeAreaOverflowFix } from "./safeArea";
import { canvasTextNodeName } from "./TextArtwork";
import { marqueeTextNodeName } from "./TextMarqueeArtwork";
import { curvedTextNodeName } from "./CurvedTextArtwork";
import { layoutCurvedText } from "./curvedTextLayout";
import { diagnoseTextShrink, textShrinkSubpixelTolerancePx, type TextShrinkDiagnosis } from "./textFit";
import { textLineWarnings, type TextLineWarning } from "./textLineWarnings";
import { isTextBalanced } from "./textBalance";
import { spatialLayoutWarnings, type SpatialLayoutWarning } from "./layoutWarnings";
import { isDecorativeLayer } from "./textDecorative";
import { isTextRing } from "./textRing";
import { textExtrusionNodeName } from "./textExtrusion";
import { chartInternalWarnings, type ChartInternalWarning } from "./chartWarnings";
import { tableWarnings, type TableTightWarning } from "./tableGeometry";
import { timelineWarnings, type TimelineTightWarning } from "./timelineGeometry";
import { measureQrCode, type MeasuredQrCode, type QrCodeWarning } from "./qrCodeWarnings";
import { measuredDocumentMotion, motionWarnings, type MotionMeasurementWarning } from "./motionWarnings";
import type { UnknownStyleWarning, WrongPaintFieldWarning } from "./recipeAudit";
import { wordTextNodeName } from "./WordTextArtwork";
import { layoutWordText } from "./wordTextLayout";

type Clearance = { left: number; top: number; right: number; bottom: number };
type LayerReference = { layer: string; index: number };
type MeasurementWarning =
  | LogoCoverageWarning | TextLineWarning | MissingGlyphWarning | EmptySpaceWarning | BubbleOverlapWarning | BubbleTextEdgeWarning
  | ConnectorCrossingWarning | ConnectorLabelTightWarning | PaletteWarning | ContrastWarning | WrongPaintFieldWarning | UnknownStyleWarning
  | SpatialLayoutWarning | CutoutContentOverflowWarning | PhotoMetricWarning | PhotoCameraKeepZoneWarning | QrCodeWarning | ChartInternalWarning | TimelineTightWarning | TableTightWarning | MotionMeasurementWarning
  | (LayerReference & (
    | ({ code: "TEXT_SHRUNK"; reductionPx: number; recommendedBubble?: BubbleBoxRecommendation } & Partial<TextShrinkDiagnosis>)
    | { code: "TEXT_CLIPPED" }
    | { code: "OUTSIDE_SAFE_AREA"; overflowPx: Clearance; suggestedX?: number; suggestedY?: number }
    | { code: "CLEAR_LIGHT_ON_DARK" }
  ));
type MeasuredLayer = {
  id?: string;
  index: number;
  name: string;
  kind: LayerData["kind"];
  bounds: Bounds;
  /** Caja segura interior en píxeles para globos, rectángulos con borde cómic y formas contenedor (sellos, círculos, estrellas, etc.). */
  contentBox?: Bounds;
  /** Zonas interiores nombradas en píxeles para formas compuestas (`ticket`: `main`/`stub`; `polaroidFrame`: `window`/`caption`). */
  contentZones?: Partial<Record<ContentZoneName, Bounds>>;
  /** Márgenes internos reales (arriba, abajo, izquierda, derecha y altura recomendada) de una tarjeta `plain` con contenido. */
  innerMargins?: ContainerInnerMargins;
  /** Caja visible real sin píxeles transparentes en píxeles del anuncio, para capas photo con fondo recortado. */
  opaqueBounds?: Bounds;
  /** Resolución nativa, factor de ampliación y porcentaje de recorte real de una capa de foto. */
  photo?: MeasuredPhoto;
  /** Nombre del marco que recorta esta capa cuando `clipTo` está activo. */
  clipTo?: string;
  /** Índice interno del marco `clipTo` (usado para no marcar como cobertura las capas que rellenan una máscara de texto). */
  clipToIndex?: number;
  /** Orientación, grosor real en píxeles y patrón de una línea divisoria (`style: "ruleLine"`). */
  ruleLine?: MeasuredRuleLine;
  /** Ficha técnica y estado de escaneabilidad de un código QR vectorial (`style: "qrCode"`). */
  qr?: MeasuredQrCode;
  /** true cuando la capa de texto o gráfico está marcada como elemento decorativo (`design.decorative`). */
  decorative?: true;
  text?: ReturnType<typeof measureText> | ReturnType<typeof measureWordText> | ReturnType<typeof measureCurvedText>;
  connector?: {
    start: ConnectorPoint;
    end: ConnectorPoint;
    thickness: number;
    route?: ConnectorRoute;
    curve?: number;
    dash?: "solid" | "dashed" | "dotted";
    outlineWidth?: number;
    cornerRadius?: number;
    points?: ConnectorPoint[];
    controlPoints?: [ConnectorPoint, ConnectorPoint];
    label?: { text: string; bounds: Bounds; fontSize: number; pillFill: string; textColor: string };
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
function measureCurvedText(
  node: Konva.Shape,
  item: LayerData,
  art: Konva.Group,
  layerIndex: number,
  curvedWordGlyphs: Map<string, Bounds[]>,
) {
  const layout = layoutCurvedText(item);
  const lineBoxes = layout.lines.map((line) => line.bounds).filter((box) => box.width > 0);
  for (const word of layout.words) {
    curvedWordGlyphs.set(
      `${layerIndex}:${word.index}`,
      word.glyphBoxes.map((gbox) => documentWordBox(node, art, gbox)),
    );
  }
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

/**
 * Reúne las medidas en píxeles e identifica las capas cuya clave ya existía antes de la receta.
 * También revisa el contraste, los logos cubiertos y qué caja conservaría el tamaño del texto.
 */
export async function measureDocument(
  doc: TemplateDocument,
  originalLayerIds?: ReadonlySet<string>,
  paletteOptions?: PaletteWarningOptions & { sharedLayerNames?: ReadonlySet<string> },
) {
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
    const frameIndices = new Map(doc.layers.map((item, idx) => [item.id, idx]));
    // Identifica las capas de texto usadas como máscara por alguna capa visible encima (su relleno real viene de la hija).
    const maskedTextIds = new Set(
      doc.layers
        .filter((entry, idx) => {
          if (!entry.visible || entry.opacity <= 0 || !entry.clipTo) return false;
          const targetIdx = frameIndices.get(entry.clipTo);
          return targetIdx !== undefined && idx > targetIdx && frames.get(entry.clipTo)?.kind === "text";
        })
        .map((entry) => entry.clipTo!),
    );
    const connectorNodes = new Map<number, Konva.Node>();
    const curvedWordGlyphs = new Map<string, Bounds[]>();
    const warnings: MeasurementWarning[] = [];
    const probes: ContrastProbe[] = [];

    for (const [index, item] of doc.layers.entries()) {
      // El índice sigue la pila final de capas, incluso cuando hay capas ocultas o nombres repetidos.
      // Una capa de vidrio esmerilado con opacidad 0 sigue dibujando el fondo difuminado y el texto del distintivo.
      if (!item.visible || (item.opacity === 0 && backdropBlurRadius(item) === 0)) continue;
      // Solo las claves guardadas en el archivo seguirán siendo válidas en la próxima llamada del dibujante.
      const clipFrame = item.clipTo ? frames.get(item.clipTo) : undefined;
      const bounds = roundBox(item.clipTo ? effectiveLayerBounds(item, frames) : layerBounds(item));
      const photoInfo = item.kind === "photo" && item.assetId ? photoMetrics.get(photoOpaqueKey(item.assetId, item.maskId)) : undefined;
      // En recortes con superficie escribible (letrero, hoja, nota o marco instantáneo), proyecta usando el tamaño real y clipTo.
      const contentBox = item.kind === "photo" && item.style !== "photoPolaroid"
        ? (cutoutContentBounds(item, photoInfo, item.clipTo ? bounds : null) ?? layerContentBounds(item))
        : layerContentBounds(item);
      const rawZones = item.kind === "photo" && item.style !== "photoPolaroid"
        ? (cutoutContentZones(item, photoInfo, item.clipTo ? bounds : null) ?? layerContentZones(item))
        : layerContentZones(item);
      const contentZones = rawZones
        ? Object.fromEntries(
          Object.entries(rawZones).map(([zone, zoneBox]) => [zone, roundBox(zoneBox)]),
        ) as Partial<Record<ContentZoneName, Bounds>>
        : null;
      const opaqueBounds = photoInfo?.opaqueBounds
        ? photoVisibleBounds(item, photoInfo, photoInfo.opaqueBounds, item.clipTo ? bounds : null)
        : null;
      const rawPhoto = photoInfo ? measurePhotoMetrics(item, photoInfo, photoInfo.opaqueBounds, photoInfo.dominantColors) : null;
      const keepZones = rawPhoto && photoInfo ? projectPhotoKeepZones(item, photoInfo) : [];
      const photo = rawPhoto ? (keepZones.length ? { ...rawPhoto, keepZones } : rawPhoto) : null;
      const ruleLine = measuredRuleLine(item);
      const qrResult = measureQrCode(item, index);
      const decorative = isDecorativeLayer(item);
      const layer: MeasuredLayer = {
        index, name: item.name, kind: item.kind, bounds,
        ...(contentBox && { contentBox: roundBox(contentBox) }),
        ...(contentZones && { contentZones }),
        ...(opaqueBounds && { opaqueBounds: roundBox(opaqueBounds) }),
        ...(photo && { photo }),
        ...(clipFrame && { clipTo: clipFrame.name, clipToIndex: frameIndices.get(clipFrame.id) }),
        ...(ruleLine && { ruleLine }),
        ...(qrResult && { qr: qrResult.qr }),
        ...(decorative && { decorative: true }),
      };
      if (originalLayerIds?.has(item.id)) layer.id = item.id;
      layers.push(layer);
      if (photo) warnings.push(...photoMetricWarnings(item, index, photo));
      if (photo && photoInfo) warnings.push(...photoCameraKeepZoneWarnings(item, index, photoInfo, keepZones));
      if (qrResult) warnings.push(...qrResult.warnings);
      const reference = { layer: item.name, index };
      // Los distintivos y logos pueden tener grupos internos antes de llegar al nodo de texto.
      const layerNode = drawnLayers.get(item.id);
      if (layerNode && isConnector(item)) {
        // El informe reporta los extremos, la ruta y la trayectoria real (`points` y, en curvas, `controlPoints`).
        const points = connectorPoints(item, frames);
        const settings = connectorSettings(item);
        const { points: path, controlPoints } = connectorReportPath(item, points);
        const rawLabel = item.text.replace(/\s+/g, " ").trim();
        const labelMeasure = rawLabel
          ? connectorLabelGeometry(
            item,
            points,
            measureQromaTextWidth({
              text: rawLabel,
              font: item.font,
              bold: Boolean(item.bold),
              fontSize: Math.max(9, Math.min(48, Math.round(item.fontSize > 0 ? item.fontSize : 14))),
            }),
          )
          : null;
        layer.bounds = roundBox(connectorBounds(item, points));
        layer.connector = {
          start: roundPoint(points.start), end: roundPoint(points.end), thickness: settings.thickness,
          ...(settings.route !== "straight" && { route: settings.route, points: path.map(roundPoint) }),
          ...(controlPoints && { controlPoints: [roundPoint(controlPoints[0]), roundPoint(controlPoints[1])] }),
          ...(settings.route === "curve" && settings.curve !== 0 && { curve: settings.curve }),
          ...(settings.dash !== "solid" && { dash: settings.dash }),
          ...(settings.outlineWidth > 0 && { outlineWidth: settings.outlineWidth }),
          ...(settings.cornerRadius > 0 && (settings.route === "elbow" || settings.route === "chamfer" || settings.route === "bracket") && { cornerRadius: settings.cornerRadius }), ...(settings.route === "bracket" && { bracketOffset: settings.bracketOffset }),
          ...(labelMeasure && {
            label: {
              text: labelMeasure.text,
              bounds: roundBox(labelMeasure.bounds),
              fontSize: labelMeasure.fontSize,
              pillFill: labelMeasure.pillFill,
              textColor: labelMeasure.textColor,
            },
          }),
        };
        connectorNodes.set(index, layerNode);
      }
      if (layerNode instanceof Konva.Group && item.text.trim()) {
        const curved = layerNode.findOne<Konva.Shape>(`.${curvedTextNodeName}`);
        const styled = layerNode.findOne<Konva.Shape>(`.${wordTextNodeName}`);
        const textNode = layerNode.findOne<Konva.Text>(`.${canvasTextNodeName}`);
        const marqueeNode = layerNode.findOne<Konva.Text>(`.${marqueeTextNodeName}`);
        layer.text = curved
          ? measureCurvedText(curved, item, art, index, curvedWordGlyphs)
          : styled ? measureWordText(styled, item, art) : textNode && measureText(textNode, item, art);
        // El texto decorativo de fondo y el texto usado como máscara rellenada por otra capa omiten contraste de tinta plana.
        if (!decorative && !maskedTextIds.has(item.id)) {
          probes.push(...buildLayerContrastProbes(item, index, curved, styled, textNode, marqueeNode));
        }
      }
      if (layer.text) {
        const text = layer.text;
        // Ignora micro-ajustes subpíxel (<= 0.6 px) provocados por el redondeo de métricas de fuente.
        if (text.requestedFontSize !== null && text.requestedFontSize - text.fontSize > textShrinkSubpixelTolerancePx) {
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
        const lineTypography = isTextRing(item)
          ? undefined
          : { font: item.font, fontSize: text.fontSize, leading: item.design?.leading ?? defaultLineHeight };
        warnings.push(...textLineWarnings(item.name, index, item.text, text, isTextBalanced(item), lineTypography));
      }

      // El texto usa sus renglones (salvo si es decorativo de fondo, que puede sangrar más allá del margen).
      // En logos y distintivos importa toda la caja, incluido su gráfico.
      const marginBounds = item.kind === "text" ? (decorative ? null : layer.text?.bounds)
        : item.kind === "logo" || item.kind === "badge" ? layer.bounds : null;
      if (safeArea && marginBounds) {
        const clearance = clearanceOf(marginBounds, safeArea);
        layer.safeAreaClearancePx = clearance;
        if (Object.values(clearance).some((value) => value < 0)) {
          warnings.push({ ...reference, code: "OUTSIDE_SAFE_AREA", ...safeAreaOverflowFix(item, clearance) });
        }
      }
    }
    // Mide el logo completo antes de ocultar letras para leer el contraste.
    warnings.push(...logoCoverageWarnings(doc, art));
    // Oculta las letras para leer el fondo real. El lienzo se descarta al terminar, así que no hace falta restaurarlas.
    if (probes.length) {
      for (const node of [...art.find(`.${canvasTextNodeName}`), ...art.find(`.${textExtrusionNodeName}`), ...art.find(`.${wordTextNodeName}`), ...art.find(`.${curvedTextNodeName}`), ...art.find(`.${marqueeTextNodeName}`)]) node.hide();
      const pixels = stage.toCanvas({ pixelRatio: 1 });
      warnings.push(...contrastWarnings(pixels, probes, doc.palette?.colors));
    }
    warnings.push(...spatialLayoutWarnings(doc, layers, connectorNodes, curvedWordGlyphs));
    warnings.push(...cutoutContentOverflowWarnings(doc, layers));
    warnings.push(...bubbleTextEdgeWarnings(doc, layers));
    // Limpia clipToIndex auxiliar antes de emitir el informe público (el campo público es `clipTo` con el nombre).
    for (const entry of layers) delete entry.clipToIndex;
    warnings.push(...bubbleOverlapWarnings(doc, layers));
    warnings.push(...connectorCrossingWarnings(doc, layers));
    warnings.push(...connectorLabelTightWarnings(doc, layers));
    warnings.push(...chartInternalWarnings(doc));
    warnings.push(...timelineWarnings(doc));
    warnings.push(...tableWarnings(doc, { measureText: measureQromaTextWidth }));
    warnings.push(...paletteWarnings(doc, paletteOptions));
    warnings.push(...missingGlyphWarnings(doc));
    warnings.push(...containerEmptySpaceWarnings(doc, layers));
    warnings.push(...motionWarnings(doc, paletteOptions));
    for (const [cardIndex, margins] of measuredCardInnerMargins(doc, layers)) {
      const target = layers.find((entry) => entry.index === cardIndex);
      if (target) target.innerMargins = margins;
    }
    const groups = doc.groups?.map((group) => {
      const members = groupLayers(doc, group);
      return { name: group.name, layers: members.map((item) => item.name), bounds: layerSelectionBounds(members, doc.layers), ...(group.motion && { motion: group.motion }) };
    });
    const motion = measuredDocumentMotion(doc);
    return { name, width, height, units: "px" as const, safeArea, layers, warnings, ...(motion && { motion }), ...(groups?.length && { groups }) };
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
