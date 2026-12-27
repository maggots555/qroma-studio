import { techDesignOf } from "./designs";
import { diagonalBandStyles } from "./diagonals";
import type { Bounds } from "./layerLayout";
import type { LayerData, TemplateDocument } from "./model";
import { boxOverlapSize } from "./textCoverageWarning";

/**
 * Detector informativo de recortes transparentes y formas vectoriales decorativas que cruzan *detrás* de texto legible.
 *
 * Complementa a `TEXT_COVERED` (que vigila capas dibujadas encima) y a `CUTOUT_TEXT_PROXIMITY`
 * (que vigila roces laterales): captura casos como confeti, garabatos o corazones a baja opacidad
 * colocados debajo de un título o etiqueta, donde el contraste contra el fondo plano parece correcto
 * pero el ruido visual detrás de las letras dificulta leer.
 *
 * Omite automáticamente superficies pensadas para escribir encima (notas adhesivas, papel rasgado,
 * lacre, cinta washi u otras formas con `contentBox`), pinceladas/subrayados hechos para acompañar
 * texto, marcos, tramas, diagonales, fondos tecnológicos, gráficas, QR y capas casi invisibles.
 */

// Estilos gráficos estructurales, trazos de apoyo o fondos que nunca deben avisar como adorno ruidoso detrás del texto.
const excludedDecorativeGraphicStyles = new Set([
  // Contenedores rectos, globos, conectores, líneas y marcos.
  "plain", "connector", "speechBubble", "thoughtBubble", "shoutBubble",
  "spotlight", "speedLines", "arc", "ring", "frame", "ovalFrame", "photoCorners", "polaroidFrame",
  "divider", "ruleLine", "dimensionLine", "steppedAccentLine", "quoteMarks",
  // Pinceladas y subrayados pensados para resaltar o acompañar palabras.
  "underline", "handUnderline", "marker", "dryBrush", "doubleStroke", "waveStroke",
  "chalk", "inkSwipe", "paintRoller", "highlighter", "paintSwipe", "offsetStroke",
  // Datos y utilidades funcionales.
  "qrCode", "progressBar", "ratingStars", "barChart", "groupedBar", "sparkline", "multiLine",
  "donutChart", "stackedBar", "pictogramChart", "funnelChart", "dumbbellChart", "progressRing",
  "waffleChart", "timeline", "table",
]);

/** Comprueba si una capa vectorial es un adorno decorativo elegible para vigilar cruces detrás de texto. */
function isDecorativeVectorCandidate(rawLayer: LayerData, measured: MeasuredBackdropCutoutLayer): boolean {
  if (measured.kind !== "graphic" || rawLayer.assetId) return false;
  if (measured.contentBox) return false;
  if (excludedDecorativeGraphicStyles.has(rawLayer.style)) return false;
  if (rawLayer.style.startsWith("pat")) return false;
  if (techDesignOf(rawLayer.style)) return false;
  if ((diagonalBandStyles as readonly string[]).includes(rawLayer.style)) return false;
  return true;
}

// Opacidad mínima para considerar que un recorte transparente mete ruido visible detrás del texto.
const minCutoutOpacity = 0.08;
// Cruce mínimo en cada eje (en píxeles) para evitar falsos positivos por roces de un par de píxeles.
const minOverlapPx = 8;
// Porcentaje mínimo del área de texto cubierto por el recorte para avisar.
const minOverlapAreaPercent = 6;
// Fracción del área de texto dentro de una superficie (nota, papel) para tratarla como fondo intencional.
const intentionalSurfaceRatio = 0.6;
// Descarta recortes gigantes (>= 80 % del lienzo) que funcionan como fondo o textura general.
const maxBackdropCanvasRatio = 0.8;

/** Vista mínima de una capa medida para detectar recortes decorativos detrás de texto. */
export type MeasuredBackdropCutoutLayer = {
  index: number;
  name: string;
  kind: LayerData["kind"];
  bounds: Bounds;
  opaqueBounds?: Bounds;
  contentBox?: Bounds;
  clipToIndex?: number;
  decorative?: boolean;
  text?: { bounds: Bounds | null };
};

/** Aviso informativo cuando un recorte transparente cruza detrás de un bloque de texto. */
export type DecorationBehindTextWarning = {
  layer: string;
  index: number;
  code: "DECORATION_BEHIND_TEXT";
  severity: "info";
  target: string;
  targetIndex: number;
  overlapPx: { width: number; height: number };
  /** Porcentaje del área de la caja de texto tocado por el recorte (0 a 100). */
  overlapPercent: number;
  hint: string;
};

/** Indica si el recorte alberga al texto de forma intencional (ej. etiqueta sobre nota adhesiva). */
function isIntentionalTextSurface(
  textBox: Bounds,
  cutout: MeasuredBackdropCutoutLayer,
  cutoutOpacity: number,
): boolean {
  // Los recortes escribibles del catálogo ya exponen `contentBox` (notas, papel rasgado, lacre, letrero).
  if (cutout.contentBox) return true;
  // Un recorte semitransparente (como confeti o velo) no actúa como etiqueta sólida de lectura.
  if (cutoutOpacity < 0.75) return false;
  const surfaceBox = cutout.opaqueBounds ?? cutout.bounds;
  const surfaceArea = Math.max(1, surfaceBox.width * surfaceBox.height);
  const textArea = Math.max(1, textBox.width * textBox.height);
  // Si el recorte es muchísimo más grande que la frase, se comporta como adorno amplio y no como plaquita dedicada.
  if (surfaceArea > textArea * 3.5) return false;
  const overlap = boxOverlapSize(textBox, surfaceBox);
  if (overlap.width <= 0 || overlap.height <= 0) return false;
  const ratio = (overlap.width * overlap.height) / textArea;
  const cx = textBox.x + textBox.width / 2;
  const cy = textBox.y + textBox.height / 2;
  const centered =
    cx >= surfaceBox.x && cx <= surfaceBox.x + surfaceBox.width
    && cy >= surfaceBox.y && cy <= surfaceBox.y + surfaceBox.height;
  return centered && ratio >= intentionalSurfaceRatio;
}

/** Redondea una medida de píxeles a una décima para mantener legible el informe JSON. */
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Busca capas `photo` con transparencia (`opaqueBounds`) o formas vectoriales decorativas dibujadas
 * *antes* (detrás) de una capa de texto no decorativa que se crucen con su caja tipográfica de forma ruidosa.
 */
export function decorationBehindTextWarnings(
  doc: Pick<TemplateDocument, "width" | "height" | "layers">,
  measuredLayers: readonly MeasuredBackdropCutoutLayer[],
): DecorationBehindTextWarning[] {
  const canvasArea = Math.max(1, doc.width * doc.height);
  const warnings: DecorationBehindTextWarning[] = [];

  for (const textLayer of measuredLayers) {
    if (textLayer.kind !== "text" || textLayer.decorative) continue;
    const textBox = textLayer.text?.bounds;
    if (!textBox || textBox.width <= 0 || textBox.height <= 0) continue;
    const textArea = Math.max(1, textBox.width * textBox.height);

    for (const cutout of measuredLayers) {
      // Solo evalúa adornos dibujados detrás del texto (índice menor en la pila de capas).
      if (cutout.index >= textLayer.index) continue;
      const rawLayer = doc.layers[cutout.index];
      if (!rawLayer || !rawLayer.visible || rawLayer.opacity < minCutoutOpacity) continue;
      if (cutout.clipToIndex === textLayer.index || textLayer.clipToIndex === cutout.index) continue;

      // Una Polaroid ofrece su propia franja de papel inferior (`caption`), nunca es ruido detrás de su pie.
      const isPhotoCutout = cutout.kind === "photo" && Boolean(cutout.opaqueBounds) && rawLayer.style !== "photoPolaroid";
      const isVectorOrnament = isDecorativeVectorCandidate(rawLayer, cutout);
      if (!isPhotoCutout && !isVectorOrnament) continue;

      const cutoutBox = isPhotoCutout ? cutout.opaqueBounds! : cutout.bounds;
      if (cutoutBox.width * cutoutBox.height >= canvasArea * maxBackdropCanvasRatio) continue;
      if (isPhotoCutout && isIntentionalTextSurface(textBox, cutout, rawLayer.opacity)) continue;

      const overlap = boxOverlapSize(textBox, cutoutBox);
      if (overlap.width < minOverlapPx || overlap.height < minOverlapPx) continue;
      const overlapPercent = round1(((overlap.width * overlap.height) / textArea) * 100);
      if (overlapPercent < minOverlapAreaPercent) continue;

      const noun = isPhotoCutout ? "El recorte" : "El adorno";
      warnings.push({
        layer: textLayer.name,
        index: textLayer.index,
        code: "DECORATION_BEHIND_TEXT",
        severity: "info",
        target: cutout.name,
        targetIndex: cutout.index,
        overlapPx: { width: round1(overlap.width), height: round1(overlap.height) },
        overlapPercent,
        hint: `${noun} «${cutout.name}» cruza detrás de «${textLayer.name}» (${overlapPercent} % del texto). Muévelo, baja su opacidad o usa una superficie escribible para mantener lectura limpia.`,
      });
    }
  }

  return warnings;
}
