import type { Bounds } from "./layerLayout";
import type { LayerData } from "./model";

/**
 * Geometría pura para la línea de cota / medida arquitectónica (`style: "dimensionLine"`).
 *
 * Traza topes perpendiculares en ambos extremos, una línea con puntas de flecha hacia afuera
 * y un espacio despejado al centro para mostrar una medida opcional (`item.text`, ej. `"145 mm"`).
 * Al igual que `ruleLine`, se orienta automáticamente en horizontal cuando `width >= height`
 * y en vertical cuando `height > width`.
 */

/** Clave de estilo de la línea de cota / medida técnica. */
export const dimensionLineStyle = "dimensionLine" as const;

/** Tamaño mínimo en píxeles del anuncio al que se reduce la etiqueta de una cota antes de recortar con elipsis. */
export const dimensionLabelMinFontSize = 9;

/** Ajustes opcionales medidos en Konva para que el hueco del trazo coincida exactamente con el texto real. */
export type DimensionLabelOverride = {
  /** Tamaño real de letra (en píxeles) tras ajustar la etiqueta al espacio disponible entre las flechas. */
  fontSize?: number;
  /** Ancho total del hueco (texto medido + aire lateral, en píxeles). */
  labelGap?: number;
};

/** Geometría calculada en píxeles locales de la caja para dibujar `dimensionLine` en Konva. */
export type DimensionLineGeometry = {
  orientation: "horizontal" | "vertical";
  /** Longitud total a lo largo del eje principal en píxeles. */
  length: number;
  /** Altura o ancho del eje transversal (define la longitud de los topes). */
  span: number;
  /** Grosor real del trazo en píxeles del anuncio. */
  strokeWidth: number;
  /** Longitud de cada punta de flecha en píxeles. */
  arrowLength: number;
  /** Ancho de la base de cada punta de flecha en píxeles. */
  arrowWidth: number;
  /** Tamaño de la fuente efectiva de la etiqueta central cuando `item.text` no está vacío. */
  fontSize: number;
  /** Espacio máximo disponible entre ambas puntas de flecha en píxeles (para medir y ajustar la etiqueta). */
  maxGap: number;
  /** Ancho reservado en el centro del trazo para que la etiqueta nunca cruce la línea. */
  labelGap: number;
  /** Etiqueta recortada o cadena vacía cuando no se mostró medida. */
  label: string;
  /** Puntos de los dos segmentos de línea principal (si no hay etiqueta, cubre todo el recorrido). */
  shaftSegments: Array<[number, number, number, number]>;
  /** Puntos de los dos topes perpendiculares en los extremos `[x1, y1, x2, y2]`. */
  ticks: [[number, number, number, number], [number, number, number, number]];
  /** Polígonos cerrados (6 números c/u) de las dos puntas de flecha. */
  arrows: [number[], number[]];
  /** Centro y rotación (en grados) donde se dibuja la etiqueta de medida. */
  labelCenter: { x: number; y: number; rotation: number };
};

/** Indica si el estilo corresponde a la línea de cota / medida arquitectónica. */
export function isDimensionLineStyle(style: string): style is typeof dimensionLineStyle {
  return style === dimensionLineStyle;
}

/** Indica si una capa es una línea de cota paramétrica sin imagen. */
export function isDimensionLine(item: Pick<LayerData, "kind" | "style" | "assetId">): boolean {
  return item.kind === "graphic" && !item.assetId && isDimensionLineStyle(item.style);
}

/** Calcula el grosor de trazo de una cota a partir de `design.stroke` (1..300 %, base 100). */
export function dimensionLineThickness(shortSide: number, strokePercent = 100): number {
  const safeShort = Math.max(1, shortSide);
  const base = Math.max(1.5, Math.min(5, safeShort * 0.065));
  return Math.max(1, Math.min(safeShort * 0.2, base * (strokePercent / 100)));
}

/**
 * Calcula las coordenadas exactas (topes, flechas, trazo partido y etiqueta central) de
 * `dimensionLine` en píxeles locales de `item.width × item.height`.
 * Cuando se pasa `override` (desde Konva), utiliza el tamaño de fuente y el ancho reales medidos
 * para que la línea jamás cruce ni recorte el texto.
 */
export function dimensionLineGeometry(
  item: Pick<LayerData, "width" | "height" | "text" | "fontSize" | "design">,
  override?: DimensionLabelOverride,
): DimensionLineGeometry {
  const w = Math.max(1, item.width);
  const h = Math.max(1, item.height);
  const orientation: "horizontal" | "vertical" = w >= h ? "horizontal" : "vertical";
  const length = orientation === "horizontal" ? w : h;
  const span = orientation === "horizontal" ? h : w;
  const strokeWidth = dimensionLineThickness(span, item.design?.stroke ?? 100);
  const inset = Math.max(1, strokeWidth / 2);
  const tickHalf = Math.max(4, span * 0.42);
  const arrowLength = Math.max(5, Math.min(length * 0.22, Math.max(strokeWidth * 3.8, span * 0.34)));
  const arrowWidth = arrowLength * 0.72;
  const label = item.text.replace(/\s+/g, " ").trim();
  const baseFontSize = Math.max(10, Math.min(Math.max(10, span * 0.78), item.fontSize || 20));
  const fontSize = override?.fontSize !== undefined
    ? Math.max(dimensionLabelMinFontSize, Math.min(baseFontSize, override.fontSize))
    : baseFontSize;
  const maxGap = Math.max(0, length - arrowLength * 2 - 12);
  // Sin medición de Konva estima el hueco necesario; con `override.labelGap` usa el ancho real de los glifos.
  const estimatedTextW = label ? label.length * fontSize * 0.62 + fontSize * 0.8 : 0;
  const rawGap = override?.labelGap !== undefined ? override.labelGap : estimatedTextW;
  const labelGap = label ? Math.max(0, Math.min(maxGap, rawGap)) : 0;
  const mid = length / 2;
  const crossMid = span / 2;

  if (orientation === "horizontal") {
    const xStart = inset;
    const xEnd = Math.max(inset, w - inset);
    const leftInner = Math.max(xStart, mid - labelGap / 2);
    const rightInner = Math.min(xEnd, mid + labelGap / 2);
    const shaftSegments: Array<[number, number, number, number]> = labelGap > 2
      ? [
        [xStart + arrowLength * 0.4, crossMid, leftInner, crossMid],
        [rightInner, crossMid, xEnd - arrowLength * 0.4, crossMid],
      ]
      : [[xStart + arrowLength * 0.4, crossMid, xEnd - arrowLength * 0.4, crossMid]];
    return {
      orientation,
      length,
      span,
      strokeWidth,
      arrowLength,
      arrowWidth,
      fontSize,
      maxGap,
      labelGap,
      label,
      shaftSegments,
      ticks: [
        [xStart, crossMid - tickHalf, xStart, crossMid + tickHalf],
        [xEnd, crossMid - tickHalf, xEnd, crossMid + tickHalf],
      ],
      arrows: [
        [xStart, crossMid, xStart + arrowLength, crossMid - arrowWidth / 2, xStart + arrowLength, crossMid + arrowWidth / 2],
        [xEnd, crossMid, xEnd - arrowLength, crossMid - arrowWidth / 2, xEnd - arrowLength, crossMid + arrowWidth / 2],
      ],
      labelCenter: { x: mid, y: crossMid, rotation: 0 },
    };
  }

  const yStart = inset;
  const yEnd = Math.max(inset, h - inset);
  const topInner = Math.max(yStart, mid - labelGap / 2);
  const bottomInner = Math.min(yEnd, mid + labelGap / 2);
  const shaftSegments: Array<[number, number, number, number]> = labelGap > 2
    ? [
      [crossMid, yStart + arrowLength * 0.4, crossMid, topInner],
      [crossMid, bottomInner, crossMid, yEnd - arrowLength * 0.4],
    ]
    : [[crossMid, yStart + arrowLength * 0.4, crossMid, yEnd - arrowLength * 0.4]];
  return {
    orientation,
    length,
    span,
    strokeWidth,
    arrowLength,
    arrowWidth,
    fontSize,
    maxGap,
    labelGap,
    label,
    shaftSegments,
    ticks: [
      [crossMid - tickHalf, yStart, crossMid + tickHalf, yStart],
      [crossMid - tickHalf, yEnd, crossMid + tickHalf, yEnd],
    ],
    arrows: [
      [crossMid, yStart, crossMid - arrowWidth / 2, yStart + arrowLength, crossMid + arrowWidth / 2, yStart + arrowLength],
      [crossMid, yEnd, crossMid - arrowWidth / 2, yEnd - arrowLength, crossMid + arrowWidth / 2, yEnd - arrowLength],
    ],
    labelCenter: { x: crossMid, y: mid, rotation: -90 },
  };
}

/**
 * Calcula la caja envolvente de la etiqueta de medida de una `dimensionLine` en coordenadas
 * globales del anuncio (incluyendo la rotación de la capa y el giro `-90°` en cotas verticales).
 * Devuelve `null` cuando la cota no tiene texto, para que `CONNECTOR_CROSSING` solo proteja
 * la lectura de la cifra y no bloquee cruces inocuos sobre el aire o el hilo fino de guía.
 */
export function dimensionLineLabelBounds(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "x" | "y" | "width" | "height" | "rotation" | "text" | "fontSize" | "design">,
  override?: DimensionLabelOverride,
): Bounds | null {
  if (!isDimensionLine(item)) return null;
  const geo = dimensionLineGeometry(item, override);
  if (!geo.label) return null;
  const labelW = Math.max(12, geo.maxGap > 0 ? Math.min(geo.maxGap, geo.labelGap) : geo.labelGap);
  const labelH = Math.max(10, geo.fontSize * 1.25);
  // Qroma gira la capa alrededor de su esquina superior izquierda `(item.x, item.y)`.
  const layerRad = (item.rotation * Math.PI) / 180;
  const cosL = Math.cos(layerRad);
  const sinL = Math.sin(layerRad);
  const worldCx = item.x + geo.labelCenter.x * cosL - geo.labelCenter.y * sinL;
  const worldCy = item.y + geo.labelCenter.x * sinL + geo.labelCenter.y * cosL;
  // Suma el giro propio de la etiqueta (-90° en cotas verticales) para hallar sus ejes reales.
  const totalRad = ((item.rotation + geo.labelCenter.rotation) * Math.PI) / 180;
  const cosT = Math.abs(Math.cos(totalRad));
  const sinT = Math.abs(Math.sin(totalRad));
  const boxW = labelW * cosT + labelH * sinT;
  const boxH = labelW * sinT + labelH * cosT;
  return {
    x: worldCx - boxW / 2,
    y: worldCy - boxH / 2,
    width: boxW,
    height: boxH,
  };
}
