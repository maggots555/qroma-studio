// Estas claves identifican las formas circulares en el documento, la galería y el MCP.
export const arcStyles = ["arc", "ring"] as const;
type ArcStyle = (typeof arcStyles)[number];

// El ángulo empieza arriba y crece en sentido horario. El grosor es un porcentaje del radio.
export const arcLimits = {
  arcStart: { min: 0, max: 360 },
  arcSweep: { min: 1, max: 360 },
  arcThickness: { min: 2, max: 80 },
};
// Cada valor indica qué extremos del arco terminan en punta.
export const arcArrowheads = ["none", "start", "end", "both"] as const;
type ArcDesign = {
  arcStart: number;
  arcSweep: number;
  arcThickness: number;
  arcArrowheads: (typeof arcArrowheads)[number];
};

/** Indica si el estilo usa el trazado editable de un arco o un anillo. */
export function isArcStyle(style: string): style is ArcStyle {
  return style === "arc" || style === "ring";
}

/** Completa los ajustes omitidos para que el inspector, la galería y el PNG usen los mismos valores. */
export function arcSettings(design?: Partial<ArcDesign>): ArcDesign {
  return {
    arcStart: design?.arcStart ?? 220,
    arcSweep: design?.arcSweep ?? 270,
    arcThickness: design?.arcThickness ?? 22,
    arcArrowheads: design?.arcArrowheads ?? "none",
  };
}

// Los dos dibujos usan una caja de 100 unidades. El lienzo la escala al ancho y alto de la capa.
const radius = 50;

/** Convierte un ángulo horario y un radio en una coordenada del trazado dentro de la caja. */
function point(distance: number, angle: number) {
  const radians = (angle - 90) * Math.PI / 180;
  const x = radius + Math.cos(radians) * distance;
  const y = radius + Math.sin(radians) * distance;
  // Basta esta precisión para el lienzo máximo de Qroma y evita residuos en los puntos cardinales.
  return Number(x.toFixed(6)) + " " + Number(y.toFixed(6));
}

/** Traza una curva circular hasta el ángulo indicado en el sentido que necesita el contorno. */
function arcTo(distance: number, end: number, sweep: number, clockwise: boolean) {
  // SVG distingue los recorridos de más de media vuelta y el sentido en dos indicadores.
  return `A${distance} ${distance} 0 ${sweep > 180 ? 1 : 0} ${clockwise ? 1 : 0} ${point(distance, end)}`;
}

/** Cierra una circunferencia con dos medias vueltas para que el inicio y el final coincidan. */
function circlePath(distance: number, clockwise: boolean) {
  return `M${point(distance, 0)} ${arcTo(distance, 180, 180, clockwise)} ${arcTo(distance, 0, 180, clockwise)} Z`;
}

/** Genera el contorno relleno del arco o anillo para que la galería y Konva dibujen la misma forma. */
export function arcPath(style: ArcStyle, design?: Partial<ArcDesign>) {
  const { arcStart: start, arcSweep: sweep, arcThickness, arcArrowheads: heads } = arcSettings(design);
  const thickness = radius * arcThickness / 100;
  if (style === "ring" || sweep === 360) {
    // El recorrido interior se invierte para que el hueco quede transparente.
    return circlePath(radius, true) + " " + circlePath(radius - thickness, false);
  }

  const startHead = heads === "start" || heads === "both";
  const endHead = heads === "end" || heads === "both";
  const end = start + sweep;
  // Reserva espacio radial para las puntas y limita su longitud en arcos cortos para que no se crucen.
  const spread = startHead || endHead ? Math.min(thickness * 0.44, (radius - thickness) * 0.4) : 0;
  const outer = radius - spread;
  const inner = outer - thickness;
  const middle = (outer + inner) / 2;
  const headAngle = Math.min(sweep / 3, 32, thickness * 1.5 / middle * 180 / Math.PI);
  const bodyStart = startHead ? start + headAngle : start;
  const bodyEnd = endHead ? end - headAngle : end;
  const bodySweep = bodyEnd - bodyStart;

  const path = [`M${point(outer, bodyStart)}`, arcTo(outer, bodyEnd, bodySweep, true)];
  // Une cada punta al mismo contorno del arco para evitar uniones visibles al exportar.
  if (endHead) path.push(`L${point(outer + spread, bodyEnd)}`, `L${point(middle, end)}`, `L${point(inner - spread, bodyEnd)}`);
  path.push(`L${point(inner, bodyEnd)}`, arcTo(inner, bodyStart, bodySweep, false));
  if (startHead) path.push(`L${point(inner - spread, bodyStart)}`, `L${point(middle, start)}`, `L${point(outer + spread, bodyStart)}`);
  return path.join(" ") + " Z";
}
