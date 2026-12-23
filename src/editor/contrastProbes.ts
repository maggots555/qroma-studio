import type Konva from "konva";
import { backdropBlurRadius } from "./backdropBlur";
import { innerTextLayer } from "./badgeLayout";
import { layoutCurvedText } from "./curvedTextLayout";
import type { Bounds } from "./layerLayout";
import type { LayerData } from "./model";
import { glyphSamplePoints, type ContrastProbe } from "./readability";
import { defaultTextOutlineColor } from "./textEffects";
import { hasTextGradient, sampleTextGradientHex, textGradientBox } from "./textGradient";
import { isTextHollow, textHollowStrokeColor } from "./textHollow";
import { konvaLineBoxes } from "./textMeasure";
import { layoutWordText } from "./wordTextLayout";

/**
 * Convierte puntos locales del texto a coordenadas del lienzo y, cuando hay degradado lineal,
 * calcula el color hexadecimal real en cada punto para medir el contraste WCAG a lo largo de toda la frase.
 */
function sampleProbePoints(
  node: Konva.Node,
  boxes: { x: number; y: number; width: number; height: number }[],
  gradient?: { item: LayerData; box: Bounds } | null,
) {
  const transform = node.getAbsoluteTransform();
  const localPoints = boxes.flatMap((box) => glyphSamplePoints(box));
  const points = localPoints.map((point) => transform.point(point));
  const pointInks = gradient
    ? localPoints.map((point) => sampleTextGradientHex(gradient.item, gradient.box, point))
    : undefined;
  return { points, pointInks };
}

/**
 * Devuelve la opacidad real con la que se dibujan las letras de la capa.
 * En distintivos con vidrio esmerilado (`backdropBlur > 0`), `item.opacity` solo regula el tinte
 * translúcido de la placa, mientras el texto se mantiene al 100 % para conservar nitidez.
 */
export function effectiveTextOpacity(item: Pick<LayerData, "kind" | "style" | "assetId" | "opacity" | "design">): number {
  return item.kind === "badge" && backdropBlurRadius(item) > 0 ? 1 : item.opacity;
}

/** Arma una sonda individual con la tinta (o gradiente por punto), el contorno y la opacidad dibujados. */
function buildContrastProbe(
  item: LayerData,
  index: number,
  node: Konva.Node,
  boxes: { x: number; y: number; width: number; height: number }[],
  ink: string,
  fontSize: number,
  bold: boolean,
  word?: number,
  gradientBox?: Bounds | null,
): ContrastProbe | null {
  const { points, pointInks } = sampleProbePoints(node, boxes, gradientBox ? { item, box: gradientBox } : null);
  if (!points.length) return null;
  const hollow = isTextHollow(item);
  return {
    layer: item.name,
    index,
    ink: hollow ? (item.design?.textOutlineColor ?? ink) : ink,
    ...(!hollow && pointInks && { pointInks }),
    fontSize,
    bold,
    opacity: effectiveTextOpacity(item),
    outlineColor: item.design?.textOutlineColor ?? defaultTextOutlineColor,
    outlineWidth: hollow ? 0 : (item.design?.textOutlineWidth ?? 0),
    ...(word !== undefined && { word }),
    points,
  };
}

/**
 * Prepara las zonas de texto de una capa que se compararán contra el fondo real en `readability.ts`.
 * Soporta texto recto, texto con estilos por palabra y texto curvo, evaluando punto por punto
 * el color del degradado lineal cuando `design.gradientFill` está activo en la capa de texto.
 */
export function buildLayerContrastProbes(
  item: LayerData,
  index: number,
  curved: Konva.Shape | undefined,
  styled: Konva.Shape | undefined,
  textNode: Konva.Text | undefined,
  marqueeNode?: Konva.Text | undefined,
): ContrastProbe[] {
  if (!item.text.trim()) return [];
  const hollow = isTextHollow(item);
  const gradientActive = !hollow && hasTextGradient(item);
  if (marqueeNode) {
    // La banda repetida ocupa toda la caja visible: muestrea su rectángulo `width × height` contra el fondo real.
    const box = { x: 0, y: 0, width: item.width, height: item.height };
    const gradientBox = gradientActive ? box : null;
    const probe = buildContrastProbe(
      item,
      index,
      marqueeNode,
      [box],
      hollow ? textHollowStrokeColor(item) : item.ink,
      item.fontSize,
      item.bold,
      undefined,
      gradientBox,
    );
    return probe ? [probe] : [];
  }
  if (curved) {
    const transform = curved.getAbsoluteTransform();
    const layout = layoutCurvedText(item);
    const gradientBox = gradientActive
      ? textGradientBox(layout.lines.map((line) => line.bounds), item.width, item.height)
      : null;
    return layout.words.flatMap((word) => {
      const points = word.samplePoints.map((point) => transform.point(point));
      if (!points.length) return [];
      // Si la palabra no sobrescribió ink en wordStyles, muestrea el color exacto del degradado en cada glifo.
      const pointInks = gradientBox && !word.customInk
        ? word.samplePoints.map((point) => sampleTextGradientHex(item, gradientBox, point))
        : undefined;
      return [{
        layer: item.name,
        index,
        ink: hollow ? (item.design?.textOutlineColor ?? word.ink) : word.ink,
        ...(pointInks && { pointInks }),
        fontSize: word.fontSize,
        bold: word.bold,
        opacity: effectiveTextOpacity(item),
        outlineColor: item.design?.textOutlineColor ?? defaultTextOutlineColor,
        outlineWidth: hollow ? 0 : (item.design?.textOutlineWidth ?? 0),
        word: word.index,
        points,
      }];
    });
  }
  if (styled) {
    const layout = layoutWordText(innerTextLayer(item));
    const gradientBox = gradientActive ? textGradientBox(layout.lines, item.width, item.height) : null;
    return layout.lines.flatMap((line) => line.words.flatMap((word) => {
      const probe = buildContrastProbe(
        item,
        index,
        styled,
        [{ x: line.x + word.x, y: line.y, width: word.width, height: line.height }],
        word.ink,
        word.fontSize,
        word.bold,
        word.index,
        word.customInk ? null : gradientBox,
      );
      return probe ? [probe] : [];
    }));
  }
  if (!textNode) return [];
  const boxes = konvaLineBoxes(textNode);
  const gradientBox = gradientActive ? textGradientBox(boxes, item.width, item.height) : null;
  const probe = buildContrastProbe(
    item,
    index,
    textNode,
    boxes,
    hollow ? textHollowStrokeColor(item) : item.ink,
    textNode.fontSize(),
    item.bold,
    undefined,
    gradientBox,
  );
  return probe ? [probe] : [];
}
