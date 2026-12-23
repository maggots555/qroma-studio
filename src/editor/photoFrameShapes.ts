/**
 * Trazados geométricos deterministas para los marcos fotográficos creativos:
 * - `photoStamp`: borde troquelado de estampilla postal con perforaciones semicirculares.
 * - `photoTorn`: contorno orgánico de papel rasgado a mano con relieve en los cuatro lados.
 * - `photoBlob`: silueta fluida de mancha orgánica mediante curvas Bézier cúbicas continuas.
 *
 * Todos trazan una ruta cerrada dentro de `[0, width] × [0, height]` compatible con `CanvasRenderingContext2D`
 * y `Konva.Context`, sin aleatoriedad para garantizar el mismo recorte en pantalla, medición y PNG.
 */

/** Interfaz mínima de trazado compartida por `CanvasRenderingContext2D` y `Konva.Context`. */
export type FrameTraceContext = {
  moveTo: (x: number, y: number) => void;
  lineTo: (x: number, y: number) => void;
  bezierCurveTo: (cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number) => void;
  arc: (x: number, y: number, radius: number, startAngle: number, endAngle: number, counterclockwise?: boolean) => void;
};

/**
 * Traza el contorno de una estampilla postal (`photoStamp`) con cuartos de perforación en las esquinas
 * y perforaciones semicirculares cóncavas uniformemente espaciadas a lo largo de los cuatro bordes.
 */
export function tracePhotoStamp(context: FrameTraceContext, width: number, height: number) {
  const minSide = Math.max(1, Math.min(width, height));
  // El radio de perforación equivale ~4.2 % del lado corto, acotado para mantenerse nítido en miniaturas y carteles.
  const radius = Math.max(3, Math.min(20, minSide * 0.042));
  const targetStep = radius * 3.2;
  // Divide el ancho y el alto completos en intervalos iguales para garantizar simetría exacta entre las esquinas.
  const cols = Math.max(3, Math.round(width / targetStep));
  const rows = Math.max(3, Math.round(height / targetStep));
  const stepX = width / cols;
  const stepY = height / rows;
  // Acota el radio efectivo si la caja es muy estrecha para que dos perforaciones nunca se crucen.
  const holeR = Math.min(radius, stepX * 0.34, stepY * 0.34);

  // Esquina superior izquierda: cuarto de círculo cóncavo desde (0, holeR) hacia (holeR, 0).
  context.moveTo(0, holeR);
  context.arc(0, 0, holeR, Math.PI / 2, 0, true);

  // Borde superior de izquierda a derecha con semicírculos cóncavos hacia adentro (abajo).
  for (let i = 1; i < cols; i += 1) {
    const cx = i * stepX;
    context.lineTo(cx - holeR, 0);
    context.arc(cx, 0, holeR, Math.PI, 0, true);
  }
  context.lineTo(width - holeR, 0);

  // Esquina superior derecha.
  context.arc(width, 0, holeR, Math.PI, Math.PI / 2, true);

  // Borde derecho de arriba hacia abajo con semicírculos cóncavos hacia la izquierda.
  for (let j = 1; j < rows; j += 1) {
    const cy = j * stepY;
    context.lineTo(width, cy - holeR);
    context.arc(width, cy, holeR, -Math.PI / 2, Math.PI / 2, true);
  }
  context.lineTo(width, height - holeR);

  // Esquina inferior derecha.
  context.arc(width, height, holeR, -Math.PI / 2, -Math.PI, true);

  // Borde inferior de derecha a izquierda con semicírculos cóncavos hacia arriba.
  for (let i = cols - 1; i >= 1; i -= 1) {
    const cx = i * stepX;
    context.lineTo(cx + holeR, height);
    context.arc(cx, height, holeR, 0, Math.PI, true);
  }
  context.lineTo(holeR, height);

  // Esquina inferior izquierda.
  context.arc(0, height, holeR, 0, -Math.PI / 2, true);

  // Borde izquierdo de abajo hacia arriba con semicírculos cóncavos hacia la derecha.
  for (let j = rows - 1; j >= 1; j -= 1) {
    const cy = j * stepY;
    context.lineTo(0, cy + holeR);
    context.arc(0, cy, holeR, Math.PI / 2, -Math.PI / 2, true);
  }
  context.lineTo(0, holeR);
}

/**
 * Señal determinista irregular en `[0, 1]` que combina varias frecuencias armónicas para imitar
 * el perfil fibroso de papel rasgado a mano sin depender de aleatoriedad.
 */
function tornWave(t: number, seed: number): number {
  const raw =
    0.42 * Math.sin(t * Math.PI * 7 + seed)
    + 0.31 * Math.sin(t * Math.PI * 17 + seed * 2.1)
    + 0.18 * Math.cos(t * Math.PI * 31 + seed * 3.7)
    + 0.09 * Math.sin(t * Math.PI * 53 + seed * 0.6);
  return Math.max(0, Math.min(1, 0.5 + raw * 0.5));
}

/**
 * Traza un contorno orgánico de papel rasgado (`photoTorn`) en los cuatro lados de la fotografía.
 * Mantiene los dientes dentro de una franja proporcional al lado corto para que nunca se salgan de la caja.
 */
export function tracePhotoTorn(context: FrameTraceContext, width: number, height: number) {
  const minSide = Math.max(1, Math.min(width, height));
  // Profundidad máxima de la irregularidad: ~4.5 % del lado corto (entre 4 y 24 px).
  const depth = Math.max(4, Math.min(24, minSide * 0.045));
  const cornerInset = depth * 0.9;
  const stepsX = Math.max(16, Math.min(48, Math.round(width / 16)));
  const stepsY = Math.max(16, Math.min(48, Math.round(height / 16)));

  const offset = (t: number, seed: number) => {
    // Suaviza ligeramente el relieve en los extremos para cerrar las esquinas sin picos rotos.
    const edgeEnvelope = Math.sin(Math.min(1, Math.max(0, t)) * Math.PI);
    const wave = tornWave(t, seed);
    return depth * (0.28 + (0.22 + 0.78 * edgeEnvelope) * wave * 0.72);
  };

  // Arranca en la esquina superior izquierda retraída y recorre en sentido horario.
  context.moveTo(cornerInset, cornerInset);

  // Borde superior: izquierda -> derecha.
  for (let i = 1; i < stepsX; i += 1) {
    const t = i / stepsX;
    const x = cornerInset + t * (width - cornerInset * 2);
    context.lineTo(x, offset(t, 1.3));
  }
  context.lineTo(width - cornerInset, cornerInset);

  // Borde derecho: arriba -> abajo.
  for (let j = 1; j < stepsY; j += 1) {
    const t = j / stepsY;
    const y = cornerInset + t * (height - cornerInset * 2);
    context.lineTo(width - offset(t, 4.7), y);
  }
  context.lineTo(width - cornerInset, height - cornerInset);

  // Borde inferior: derecha -> izquierda.
  for (let i = 1; i < stepsX; i += 1) {
    const t = i / stepsX;
    const x = width - cornerInset - t * (width - cornerInset * 2);
    context.lineTo(x, height - offset(t, 8.2));
  }
  context.lineTo(cornerInset, height - cornerInset);

  // Borde izquierdo: abajo -> arriba.
  for (let j = 1; j < stepsY; j += 1) {
    const t = j / stepsY;
    const y = height - cornerInset - t * (height - cornerInset * 2);
    context.lineTo(offset(t, 11.9), y);
  }
}

/**
 * Traza una silueta fluida de mancha orgánica (`photoBlob`) escalada exactamente a `width × height`.
 * Sus cuatro curvas Bézier cúbicas continuas despejan las esquinas y enmarcan retratos o productos con suavidad.
 */
export function tracePhotoBlob(context: FrameTraceContext, width: number, height: number) {
  const x = (nx: number) => nx * width;
  const y = (ny: number) => ny * height;
  context.moveTo(x(0.54), y(0.03));
  context.bezierCurveTo(x(0.79), y(0.02), x(0.98), y(0.20), x(0.98), y(0.46));
  context.bezierCurveTo(x(0.99), y(0.72), x(0.83), y(0.97), x(0.55), y(0.98));
  context.bezierCurveTo(x(0.27), y(0.99), x(0.04), y(0.84), x(0.02), y(0.56));
  context.bezierCurveTo(x(0.00), y(0.28), x(0.26), y(0.04), x(0.54), y(0.03));
}
