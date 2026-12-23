/**
 * Cálculo puro de ubicación de la pastilla de etiqueta en líneas horizontales de referencia
 * (`chartRefValue` / `chartRefLabel`) para `barChart` y `sparkline`.
 *
 * Evalúa cuatro esquinas candidatas junto a la línea punteada (`left-above`, `right-above`,
 * `right-below`, `left-below`) y elige la que no tape ningún valor numérico ni cruce la curva
 * o las barras cuando existe espacio libre. Así una sola regla geométrica rige en el editor,
 * en las recetas, en el chat BYOK y en la exportación PNG.
 */

/** Rectángulo local dentro de la caja de la gráfica, expresado en píxeles. */
export type ChartBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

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

/** Calcula el área de intersección (px²) entre dos rectángulos aplicando un margen de aire opcional. */
function overlapArea(a: ChartBox, b: ChartBox, pad = 0): number {
  const left = Math.max(a.x - pad, b.x);
  const right = Math.min(a.x + a.width + pad, b.x + b.width);
  const top = Math.max(a.y - pad, b.y);
  const bottom = Math.min(a.y + a.height + pad, b.y + b.height);
  if (right <= left || bottom <= top) return 0;
  return (right - left) * (bottom - top);
}

/**
 * Estima el ancho y alto de la pastilla con la misma fórmula que usa el trazado en Konva
 * para que la detección de choques coincida con lo que realmente se pinta.
 */
export function chartRefPillSize(label: string, fontSize: number, areaW: number): { width: number; height: number } {
  const width = Math.min(
    Math.max(40, areaW - 8),
    Math.max(54, label.length * fontSize * 0.6 + 16),
  );
  const height = Math.round(fontSize * 1.45);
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

/**
 * Elige la esquina más limpia para la pastilla de una línea de referencia horizontal.
 * Prioriza: (1) permanecer dentro de `[minY, maxY]`, (2) cero solapamiento con textos de valores,
 * (3) cero cruce con barras/curva, y (4) el orden natural izquierda-arriba → derecha-arriba →
 * derecha-abajo → izquierda-abajo.
 */
export function placeChartRefPill(input: PlaceChartRefPillInput): ChartRefPillPlacement {
  const { width: pillWidth, height: pillHeight } = chartRefPillSize(input.label, input.fontSize, input.areaW);
  const shapeBoxes = input.shapeBoxes ?? [];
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
    const boundsPenalty = outOfBounds ? 1_000_000 : 0;
    const score = boundsPenalty + valueHit * 100 + shapeHit + cand.tieBreak * 0.01;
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
