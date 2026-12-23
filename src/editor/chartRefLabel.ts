/**
 * Cálculo puro de ancho y ubicación de la pastilla de etiqueta en líneas horizontales de referencia
 * (`chartRefValue` / `chartRefLabel`) para `barChart` y `sparkline`.
 *
 * Evalúa esquinas candidatas junto a la línea punteada (`left-above`, `right-above`,
 * `right-below`, `left-below`) y, cuando se indican costuras de columnas (`seamXs`),
 * prioriza espacios abiertos sin partir barras ni tapar valores numéricos. Una sola regla
 * geométrica rige en el editor, en las recetas, en la medición (`qroma_medir`) y en el PNG.
 */

/** Rectángulo local dentro de la caja de la gráfica, expresado en píxeles. */
export type ChartBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/** Función opcional para medir el ancho exacto (px) de un texto con una fuente y tamaño dados. */
export type ChartTextWidthMeasurer = (text: string, fontSize: number) => number;

/** Datos de entrada para posicionar la pastilla de una línea de referencia. */
export type PlaceChartRefPillInput = {
  /** Posición vertical (px) de la línea punteada de referencia. */
  refY: number;
  /** Texto visible dentro de la pastilla. */
  label: string;
  /** Tamaño de fuente (px) del texto de la pastilla. */
  fontSize: number;
  /** Borde izquierdo útil donde empieza la línea de referencia. */
  areaX: number;
  /** Ancho útil (px) de la línea de referencia. */
  areaW: number;
  /** Límite vertical superior permitido (px) para el borde superior de la pastilla. */
  minY: number;
  /** Límite vertical inferior permitido (px) para el borde inferior de la pastilla. */
  maxY: number;
  /** Cajas de texto de valores numéricos que no deben quedar tapadas (peso alto). */
  valueBoxes: readonly ChartBox[];
  /** Cajas secundarias (puntos, segmentos de curva o barras) que conviene esquivar (peso medio). */
  shapeBoxes?: readonly ChartBox[];
  /** Coordenadas X (px) de separaciones entre barras para evitar partir columnas al elegir esquina. */
  seamXs?: readonly number[];
  /** Medidor opcional de ancho real de texto (ej. Canvas 2D en el navegador). */
  measureWidth?: ChartTextWidthMeasurer;
};

/** Coordenadas y dimensiones listas para dibujar la pastilla en Konva. */
export type ChartRefPillPlacement = {
  /** Coordenada X del grupo de la pastilla (px locales). */
  labelX: number;
  /** Coordenada Y del grupo de la pastilla (px locales). */
  labelY: number;
  /** Ancho calculado de la pastilla (px). */
  pillWidth: number;
  /** Alto calculado de la pastilla (px). */
  pillHeight: number;
};

// Relleno horizontal por lado dentro de la pastilla (px) para que el texto respire sin aire excesivo.
const pillPadX = 10;

// Caché de un contexto 2D mínimo cuando se mide texto real en el navegador (null fuera del DOM).
let measureCtx: CanvasRenderingContext2D | null | undefined;

/**
 * Estima el ancho de un texto en píxeles usando proporciones por clase de carácter
 * para tipografías sans en negrita (`Inter`, `Arial`/`Arimo`, `Bricolage`), evitando el
 * exceso de aire que provoca usar un factor fijo para letras angostas (`i`, `l`, espacios).
 */
export function estimateChartTextWidth(text: string, fontSize: number, bold = true): number {
  let emSum = 0;
  for (const ch of text) {
    if ("ilIj!|:;.,'".includes(ch)) emSum += 0.3;
    else if (" -·°()[]{}".includes(ch)) emSum += 0.35;
    else if ("ftr1/\\".includes(ch)) emSum += 0.42;
    else if ("MWmwÓÚÑGCOQD@%—–".includes(ch)) emSum += 0.84;
    else if (ch >= "A" && ch <= "Z") emSum += 0.67;
    else emSum += 0.56;
  }
  const weightFactor = bold ? 1.03 : 0.96;
  return Math.ceil(emSum * fontSize * weightFactor);
}

/**
 * Mide el ancho de un texto en píxeles usando Canvas 2D cuando existe entorno de navegador;
 * en pruebas unitarias sin DOM cae en `estimateChartTextWidth` de forma determinista.
 */
export function measureChartTextWidth(
  text: string,
  fontSize: number,
  fontFamily = "Inter, Arial, sans-serif",
  bold = true,
): number {
  if (!text) return 0;
  if (typeof document !== "undefined") {
    if (measureCtx === undefined) {
      measureCtx = document.createElement("canvas").getContext("2d");
    }
    if (measureCtx) {
      measureCtx.font = `${bold ? "bold " : ""}${fontSize}px ${fontFamily}`;
      const measured = measureCtx.measureText(text).width;
      if (Number.isFinite(measured) && measured > 0) return Math.ceil(measured);
    }
  }
  return estimateChartTextWidth(text, fontSize, bold);
}

/** Calcula el área de intersección (px²) entre dos rectángulos aplicando un margen de aire opcional. */
export function chartOverlapSize(a: ChartBox, b: ChartBox, pad = 0): { width: number; height: number } {
  const width = Math.min(a.x + a.width + pad, b.x + b.width) - Math.max(a.x - pad, b.x);
  const height = Math.min(a.y + a.height + pad, b.y + b.height) - Math.max(a.y - pad, b.y);
  return { width: Math.max(0, width), height: Math.max(0, height) };
}

/** Calcula el área de intersección (px²) entre dos rectángulos con margen opcional. */
function overlapArea(a: ChartBox, b: ChartBox, pad = 0): number {
  const size = chartOverlapSize(a, b, pad);
  return size.width * size.height;
}

/**
 * Estima el ancho y alto de la pastilla con la misma fórmula que usa el trazado en Konva
 * para que la detección de choques coincida con lo que realmente se pinta.
 */
export function chartRefPillSize(
  label: string,
  fontSize: number,
  areaW: number,
  measureWidth?: ChartTextWidthMeasurer,
): { width: number; height: number } {
  const textW = measureWidth ? measureWidth(label, fontSize) : estimateChartTextWidth(label, fontSize, true);
  const rawWidth = Math.max(48, textW + pillPadX * 2);
  const width = Math.min(Math.max(40, areaW - 8), Math.ceil(rawWidth));
  const height = Math.round(fontSize * 1.48);
  return { width, height };
}

/**
 * Construye cajas envolventes del trazo y nodos de una serie `sparkline` para que la pastilla
 * de referencia prefiera zonas abiertas (por ejemplo, debajo de una curva ascendente a la derecha).
 */
export function sparklineShapeBoxes(
  points: readonly { x: number; y: number }[],
  strokeWidth: number,
  dotRadius: number,
): ChartBox[] {
  const boxes: ChartBox[] = [];
  const nodePad = Math.max(dotRadius, strokeWidth) + 4;
  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i];
    boxes.push({
      x: pt.x - nodePad,
      y: pt.y - nodePad,
      width: nodePad * 2,
      height: nodePad * 2,
    });
    if (i < points.length - 1) {
      const next = points[i + 1];
      // Divide cada tramo en subsegmentos pequeños para seguir la diagonal sin inflar una caja gigante.
      const steps = 4;
      for (let s = 0; s < steps; s += 1) {
        const t0 = s / steps;
        const t1 = (s + 1) / steps;
        const x0 = pt.x + (next.x - pt.x) * t0;
        const y0 = pt.y + (next.y - pt.y) * t0;
        const x1 = pt.x + (next.x - pt.x) * t1;
        const y1 = pt.y + (next.y - pt.y) * t1;
        const half = Math.max(2, strokeWidth / 2 + 2);
        boxes.push({
          x: Math.min(x0, x1) - half,
          y: Math.min(y0, y1) - half,
          width: Math.abs(x1 - x0) + half * 2,
          height: Math.abs(y1 - y0) + half * 2,
        });
      }
    }
  }
  return boxes;
}

/** Cuenta cuántas costuras entre barras cruza horizontalmente una pastilla que sí toca al menos una barra. */
function seamCrossings(pillBox: ChartBox, shapeBoxes: readonly ChartBox[], seamXs: readonly number[]): number {
  if (!seamXs.length) return 0;
  const touchesBar = shapeBoxes.some((bar) => overlapArea(pillBox, bar, 0) > 0);
  if (!touchesBar) return 0;
  let count = 0;
  for (const sx of seamXs) {
    if (sx > pillBox.x + 2 && sx < pillBox.x + pillBox.width - 2) count += 1;
  }
  return count;
}

/**
 * Despeja verticalmente las etiquetas de valores numéricos cuando la línea horizontal de referencia
 * atraviesa su banda de texto (ej. `41%` bajo una línea de `50 %` o `+1.38 °C` bajo `+1.5 °C`).
 * Sube el texto sobre la línea si cabe dentro de la caja; de lo contrario lo baja debajo de ella.
 */
export function resolveValueYForRefLine(
  valueY: number,
  valHeight: number,
  refY: number,
  maxHeight: number,
): number {
  if (refY >= valueY - 2 && refY <= valueY + valHeight + 2) {
    const aboveY = refY - valHeight - 5;
    return aboveY >= 0 ? aboveY : Math.min(maxHeight - valHeight, refY + 5);
  }
  return valueY;
}

/**
 * Construye el descriptor completo de la línea horizontal de referencia: despeja los valores
 * numéricos atravesados por `refY` y después ubica la pastilla en la zona más libre.
 */
export function buildChartRefLine<T extends { valueText: string; valueY: number }>(input: {
  refY: number;
  refValue: number;
  label: string;
  color: string;
  fontSize: number;
  areaX: number;
  areaW: number;
  minY: number;
  maxY: number;
  maxHeight: number;
  showValues: boolean;
  valHeight: number;
  items: readonly T[];
  valueBoxOf: (item: T) => ChartBox;
  shapeBoxes: readonly ChartBox[];
  seamXs?: readonly number[];
  measureWidth: ChartTextWidthMeasurer;
}) {
  if (input.showValues) {
    for (const entry of input.items) {
      if (!entry.valueText) continue;
      entry.valueY = resolveValueYForRefLine(entry.valueY, input.valHeight, input.refY, input.maxHeight);
    }
  }
  const pill = placeChartRefPill({
    refY: input.refY,
    label: input.label,
    fontSize: input.fontSize,
    areaX: input.areaX,
    areaW: input.areaW,
    minY: input.minY,
    maxY: input.maxY,
    valueBoxes: input.showValues
      ? input.items.filter((entry) => entry.valueText).map(input.valueBoxOf)
      : [],
    shapeBoxes: input.shapeBoxes,
    seamXs: input.seamXs,
    measureWidth: input.measureWidth,
  });
  return { y: input.refY, value: input.refValue, label: input.label, color: input.color, ...pill, fontSize: input.fontSize };
}

/**
 * Elige la ubicación más limpia para la pastilla de una línea de referencia horizontal.
 * Prioriza: (1) permanecer dentro de `[minY, maxY]`, (2) cero solapamiento con textos de valores,
 * (3) cero cruce con barras/curva, (4) menor cruce de costuras entre barras, y (5) el orden
 * natural izquierda-arriba → derecha-arriba → derecha-abajo → izquierda-abajo.
 */
export function placeChartRefPill(input: PlaceChartRefPillInput): ChartRefPillPlacement {
  const { width: pillWidth, height: pillHeight } = chartRefPillSize(
    input.label,
    input.fontSize,
    input.areaW,
    input.measureWidth,
  );
  const shapeBoxes = input.shapeBoxes ?? [];
  const seamXs = input.seamXs ?? [];
  const leftX = input.areaX + 4;
  const rightX = Math.max(leftX, input.areaX + input.areaW - pillWidth - 4);
  const aboveY = input.refY - pillHeight - 5;
  const belowY = input.refY + 6;
  const safeMaxY = Math.max(input.minY, input.maxY - pillHeight);

  // Orden de preferencia natural en caso de empate perfecto.
  const candidates: Array<{ x: number; y: number; tieBreak: number }> = [
    { x: leftX, y: aboveY, tieBreak: 0 },
    { x: rightX, y: aboveY, tieBreak: 1 },
    { x: rightX, y: belowY, tieBreak: 2 },
    { x: leftX, y: belowY, tieBreak: 3 },
  ];

  // Si la pastilla cabe dentro de una sola barra (margen 2 px), añade esa posición alineada como candidata.
  for (const bar of shapeBoxes) {
    if (seamXs.length && bar.width >= pillWidth + 4) {
      const alignedX = Math.max(leftX, Math.min(rightX, bar.x + (bar.width - pillWidth) / 2));
      candidates.push({ x: alignedX, y: aboveY, tieBreak: 4 });
      candidates.push({ x: alignedX, y: belowY, tieBreak: 5 });
    }
  }

  let best = {
    x: leftX,
    y: Math.max(input.minY, Math.min(safeMaxY, aboveY)),
    score: Number.POSITIVE_INFINITY,
  };

  for (const cand of candidates) {
    const outOfBounds = cand.y < input.minY || cand.y > safeMaxY;
    const clampedY = Math.max(input.minY, Math.min(safeMaxY, cand.y));
    const pillBox: ChartBox = { x: cand.x, y: clampedY, width: pillWidth, height: pillHeight };
    // Los textos de valores reciben un margen de 4 px y peso 100× mayor que las formas de fondo.
    const valueHit = input.valueBoxes.reduce((sum, box) => sum + overlapArea(pillBox, box, 4), 0);
    const shapeHit = shapeBoxes.reduce((sum, box) => sum + overlapArea(pillBox, box, 2), 0);
    // Penaliza ligeramente partir la unión visual entre dos columnas contiguas.
    const seamPenalty = seamCrossings(pillBox, shapeBoxes, seamXs) * 280;
    const boundsPenalty = outOfBounds ? 1_000_000 : 0;
    const score = boundsPenalty + valueHit * 100 + shapeHit + seamPenalty + cand.tieBreak * 0.01;
    if (score < best.score) {
      best = { x: cand.x, y: clampedY, score };
    }
  }

  return {
    labelX: best.x,
    labelY: best.y,
    pillWidth,
    pillHeight,
  };
}
