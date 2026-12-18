import { localBoxOnLayer, type Bounds } from "./layerLayout";
import type { LayerData } from "./model";

/** Claves de los globos de cómic y diálogo que aceptan dirección y posición de cola. */
export const bubbleStyles = ["speechBubble", "thoughtBubble", "shoutBubble"] as const;
export type BubbleStyle = (typeof bubbleStyles)[number];

/** Lados desde los que puede salir la cola de un globo, o "none" para dibujarlo sin cola. */
export const bubbleTailSides = ["bottom", "top", "left", "right", "none"] as const;
export type BubbleTailSide = (typeof bubbleTailSides)[number];

/** Etiquetas visibles para el selector de dirección de cola en el inspector. */
export const bubbleTailSideLabels: Record<BubbleTailSide, string> = {
  bottom: "Abajo",
  top: "Arriba",
  left: "Izquierda",
  right: "Derecha",
  none: "Sin cola",
};

/** Rango permitido para la posición de la cola a lo largo del borde, en porcentaje (15 % a 85 %). */
export const bubbleTailOffsetLimits = { min: 15, max: 85 } as const;

/** Dirección inicial de la cola, compatible con el globo de diálogo clásico. */
export const defaultBubbleTailSide: BubbleTailSide = "bottom";

/** Posición inicial de la cola (25 % desde el inicio del borde, hacia la izquierda). */
export const defaultBubbleTailOffset = 25;

/** Ajustes opcionales que definen la dirección y posición de la cola de un globo. */
export type BubbleDesign = {
  bubbleTailSide?: BubbleTailSide;
  bubbleTailOffset?: number;
};

/** Comprueba si el estilo corresponde a uno de los globos paramétricos. */
export function isBubbleStyle(style: string): style is BubbleStyle {
  return (bubbleStyles as readonly string[]).includes(style);
}

/** Indica si una capa admite los controles de dirección y posición de cola de globo. */
export function acceptsBubbleTail(item: Pick<LayerData, "kind" | "style" | "assetId">) {
  return item.kind === "graphic" && !item.assetId && isBubbleStyle(item.style);
}

/** Redondea una coordenada SVG a dos decimales para producir trazados limpios y deterministas. */
function round(value: number) {
  return Math.round(value * 100) / 100;
}

/** Limita la posición porcentual de la cola dentro del intervalo seguro de 15 % a 85 %. */
export function clampBubbleOffset(offset?: number) {
  const raw = offset ?? defaultBubbleTailOffset;
  return Math.min(bubbleTailOffsetLimits.max, Math.max(bubbleTailOffsetLimits.min, raw)) / 100;
}

/**
 * Traza un círculo completo en SVG para las burbujas de la cola del globo de pensamiento.
 */
function circleSubpath(cx: number, cy: number, r: number) {
  const left = round(cx - r);
  const right = round(cx + r);
  const y = round(cy);
  const rr = round(r);
  return `M${left} ${y}A${rr} ${rr} 0 1 1 ${right} ${y}A${rr} ${rr} 0 1 1 ${left} ${y}Z`;
}

/**
 * Calcula las medidas del cuerpo y la cola de un globo de diálogo en píxeles reales.
 * Lo comparten `speechBubblePath` y `bubbleContentBox` para que el dibujo y la zona útil nunca se desfasen.
 */
export function speechBubbleMetrics(width: number, height: number, side: BubbleTailSide, inset: number) {
  const minSide = Math.max(4, Math.min(width - inset * 2, height - inset * 2));
  const tail = side === "none" ? 0 : Math.min(minSide * 0.24, Math.max(10, minSide * 0.22));
  const x0 = inset + (side === "left" ? tail : 0);
  const y0 = inset + (side === "top" ? tail : 0);
  const x1 = width - inset - (side === "right" ? tail : 0);
  const y1 = height - inset - (side === "bottom" ? tail : 0);
  const bw = Math.max(4, x1 - x0);
  const bh = Math.max(4, y1 - y0);
  const r = Math.min(bw * 0.28, bh * 0.34, minSide * 0.22);
  return { tail, x0, y0, x1, y1, bw, bh, r };
}

/**
 * Construye el trazado SVG de un globo de diálogo rectangular redondeado con cola orientable.
 * Las dimensiones `width` y `height` están en píxeles reales del anuncio (con `inset` opcional
 * para dejar lugar al borde exterior cuando `badgeBorderWidth` está activo).
 */
function speechBubblePath(
  width: number,
  height: number,
  side: BubbleTailSide,
  t: number,
  inset: number,
) {
  const { tail, x0, y0, x1, y1, bw, bh, r } = speechBubbleMetrics(width, height, side, inset);

  // Calcula la base y la punta de la cola sobre el tramo recto del borde elegido.
  const lean = (t - 0.5) * 0.45;
  const parts: string[] = [];
  parts.push(`M${round(x0 + r)} ${round(y0)}`);

  // Borde superior (izquierda -> derecha)
  if (side === "top") {
    const span = Math.max(4, bw - r * 2);
    const half = Math.min(span * 0.26, tail * 0.72);
    const center = x0 + r + span * t;
    const left = Math.max(x0 + r, center - half);
    const right = Math.min(x1 - r, center + half);
    const tipX = Math.max(inset, Math.min(width - inset, center + tail * lean));
    parts.push(`H${round(left)}L${round(tipX)} ${round(inset)}L${round(right)} ${round(y0)}`);
  }
  parts.push(`H${round(x1 - r)}Q${round(x1)} ${round(y0)} ${round(x1)} ${round(y0 + r)}`);

  // Borde derecho (arriba -> abajo)
  if (side === "right") {
    const span = Math.max(4, bh - r * 2);
    const half = Math.min(span * 0.26, tail * 0.72);
    const center = y0 + r + span * t;
    const top = Math.max(y0 + r, center - half);
    const bottom = Math.min(y1 - r, center + half);
    const tipY = Math.max(inset, Math.min(height - inset, center + tail * lean));
    parts.push(`V${round(top)}L${round(width - inset)} ${round(tipY)}L${round(x1)} ${round(bottom)}`);
  }
  parts.push(`V${round(y1 - r)}Q${round(x1)} ${round(y1)} ${round(x1 - r)} ${round(y1)}`);

  // Borde inferior (derecha -> izquierda)
  if (side === "bottom") {
    const span = Math.max(4, bw - r * 2);
    const half = Math.min(span * 0.26, tail * 0.72);
    const center = x0 + r + span * t;
    const right = Math.min(x1 - r, center + half);
    const left = Math.max(x0 + r, center - half);
    const tipX = Math.max(inset, Math.min(width - inset, center + tail * lean));
    parts.push(`H${round(right)}L${round(tipX)} ${round(height - inset)}L${round(left)} ${round(y1)}`);
  }
  parts.push(`H${round(x0 + r)}Q${round(x0)} ${round(y1)} ${round(x0)} ${round(y1 - r)}`);

  // Borde izquierdo (abajo -> arriba)
  if (side === "left") {
    const span = Math.max(4, bh - r * 2);
    const half = Math.min(span * 0.26, tail * 0.72);
    const center = y0 + r + span * t;
    const bottom = Math.min(y1 - r, center + half);
    const top = Math.max(y0 + r, center - half);
    const tipY = Math.max(inset, Math.min(height - inset, center + tail * lean));
    parts.push(`V${round(bottom)}L${round(inset)} ${round(tipY)}L${round(x0)} ${round(top)}`);
  }
  parts.push(`V${round(y0 + r)}Q${round(x0)} ${round(y0)} ${round(x0 + r)} ${round(y0)}Z`);
  return parts.join("");
}

/**
 * Calcula la elipse base y la franja de cola de un globo de pensamiento en píxeles reales.
 * Lo comparten `thoughtBubblePath` y `bubbleContentBox` como fuente única de geometría.
 */
export function thoughtBubbleMetrics(width: number, height: number, side: BubbleTailSide, inset: number) {
  const minSide = Math.max(6, Math.min(width - inset * 2, height - inset * 2));
  const tail = side === "none" ? 0 : minSide * 0.23;
  const x0 = inset + (side === "left" ? tail : 0);
  const y0 = inset + (side === "top" ? tail : 0);
  const x1 = width - inset - (side === "right" ? tail : 0);
  const y1 = height - inset - (side === "bottom" ? tail : 0);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  // Con bulge 1.22, la cuadrática sobresale 1.11× el radio; 0.445×1.11 < 0.5 mantiene los lóbulos dentro de la caja.
  const rx = Math.max(4, (x1 - x0) * 0.445);
  const ry = Math.max(4, (y1 - y0) * 0.44);
  return { tail, x0, y0, x1, y1, cx, cy, rx, ry };
}

/**
 * Construye un globo de pensamiento en forma de nube con contorno continuo y dos bolitas de cola.
 * Los lóbulos se trazan con arcos suaves alrededor de una elipse para que el borde exterior quede limpio.
 */
function thoughtBubblePath(
  width: number,
  height: number,
  side: BubbleTailSide,
  t: number,
  inset: number,
) {
  const { tail, x0, y0, x1, y1, cx, cy, rx, ry } = thoughtBubbleMetrics(width, height, side, inset);
  const lobes = 10;
  const bulge = 1.22;

  const cloud: string[] = [];
  for (let i = 0; i < lobes; i++) {
    const a0 = (i / lobes) * Math.PI * 2 - Math.PI / 2;
    const a1 = ((i + 1) / lobes) * Math.PI * 2 - Math.PI / 2;
    const mid = (a0 + a1) / 2;
    const px = cx + Math.cos(a0) * rx;
    const py = cy + Math.sin(a0) * ry;
    const qx = cx + Math.cos(mid) * rx * bulge;
    const qy = cy + Math.sin(mid) * ry * bulge;
    const nx = cx + Math.cos(a1) * rx;
    const ny = cy + Math.sin(a1) * ry;
    if (i === 0) cloud.push(`M${round(px)} ${round(py)}`);
    cloud.push(`Q${round(qx)} ${round(qy)} ${round(nx)} ${round(ny)}`);
  }
  cloud.push("Z");

  if (side === "none") return cloud.join("");

  // Dos círculos decrecientes salen desde la nube hacia el borde elegido con separación visible incluso con borde grueso.
  const rBig = Math.max(2, tail * 0.23);
  const rSmall = Math.max(1.5, tail * 0.14);
  let xBig = cx;
  let yBig = cy;
  let xSmall = cx;
  let ySmall = cy;
  const lean = (t - 0.5) * 0.35;
  if (side === "bottom") {
    const anchorX = x0 + (x1 - x0) * t;
    xBig = anchorX;
    yBig = y1 + tail * 0.38;
    xSmall = Math.max(inset + rSmall, Math.min(width - inset - rSmall, anchorX + tail * lean));
    ySmall = height - inset - rSmall;
  } else if (side === "top") {
    const anchorX = x0 + (x1 - x0) * t;
    xBig = anchorX;
    yBig = y0 - tail * 0.38;
    xSmall = Math.max(inset + rSmall, Math.min(width - inset - rSmall, anchorX + tail * lean));
    ySmall = inset + rSmall;
  } else if (side === "left") {
    const anchorY = y0 + (y1 - y0) * t;
    xBig = x0 - tail * 0.38;
    yBig = anchorY;
    xSmall = inset + rSmall;
    ySmall = Math.max(inset + rSmall, Math.min(height - inset - rSmall, anchorY + tail * lean));
  } else {
    const anchorY = y0 + (y1 - y0) * t;
    xBig = x1 + tail * 0.38;
    yBig = anchorY;
    xSmall = width - inset - rSmall;
    ySmall = Math.max(inset + rSmall, Math.min(height - inset - rSmall, anchorY + tail * lean));
  }
  return `${cloud.join("")} ${circleSubpath(xBig, yBig, rBig)} ${circleSubpath(xSmall, ySmall, rSmall)}`;
}

// Proporción de los valles internos del globo de grito; la comparten el trazado y la caja útil de texto.
const shoutValleyFactor = 0.77;

/**
 * Calcula el cuerpo principal y la franja reservada para la cola direccional de un globo de grito.
 * Lo comparten `shoutBubblePath` y `bubbleContentBox` para que la cola sobresalga sin invadir el texto.
 */
export function shoutBubbleMetrics(width: number, height: number, side: BubbleTailSide, inset: number) {
  const minSide = Math.max(6, Math.min(width - inset * 2, height - inset * 2));
  // Reserva un margen en el borde elegido para que la punta de la cola sobresalga con claridad sobre el resto de picos.
  const tail = side === "none" ? 0 : minSide * 0.2;
  const x0 = inset + (side === "left" ? tail : 0);
  const y0 = inset + (side === "top" ? tail : 0);
  const x1 = width - inset - (side === "right" ? tail : 0);
  const y1 = height - inset - (side === "bottom" ? tail : 0);
  const bw = Math.max(6, x1 - x0);
  const bh = Math.max(6, y1 - y0);
  return { tail, x0, y0, x1, y1, bw, bh, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, rx: bw / 2, ry: bh / 2 };
}

/**
 * Construye un globo de grito o impacto con picos estilo cómic alrededor del cuerpo.
 * Cuando la cola está activa, el pico más cercano al borde elegido se proyecta hasta la punta
 * exacta de `bubbleTailOffset` en el borde exterior para señalar con claridad quién habla.
 */
function shoutBubblePath(
  width: number,
  height: number,
  side: BubbleTailSide,
  t: number,
  inset: number,
) {
  const { x0, y0, bw, bh, cx, cy, rx, ry } = shoutBubbleMetrics(width, height, side, inset);

  // Calcula la punta exterior exacta sobre el borde elegido cuando el globo lleva cola direccional.
  let tip: { x: number; y: number } | null = null;
  if (side === "bottom") tip = { x: x0 + bw * t, y: height - inset };
  else if (side === "top") tip = { x: x0 + bw * t, y: inset };
  else if (side === "left") tip = { x: inset, y: y0 + bh * t };
  else if (side === "right") tip = { x: width - inset, y: y0 + bh * t };

  // 16 picos (múltiplo de 4) colocan un pico exacto en top, right, bottom y left para colas simétricas al 50 %.
  const spikes = 16;
  // Variación fija por pico para lograr ritmo de cómic sin depender de números aleatorios.
  const rhythm = [0.92, 0.86, 0.95, 0.88, 0.93, 0.85, 0.95, 0.87, 0.93, 0.86, 0.95, 0.88, 0.92, 0.87, 0.94, 0.89];
  let bestSpike = -1;
  if (tip) {
    const targetAngle = Math.atan2((tip.y - cy) / ry, (tip.x - cx) / rx);
    let bestDiff = Infinity;
    for (let i = 0; i < spikes; i++) {
      const angle = (i / spikes) * Math.PI * 2 - Math.PI / 2;
      const diff = Math.abs(Math.atan2(Math.sin(angle - targetAngle), Math.cos(angle - targetAngle)));
      if (diff < bestDiff) {
        bestDiff = diff;
        bestSpike = i;
      }
    }
  }

  const points: string[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const isPeak = i % 2 === 0;
    const spikeIndex = Math.floor(i / 2);
    if (isPeak && spikeIndex === bestSpike && tip) {
      points.push(`${i === 0 ? "M" : "L"}${round(tip.x)} ${round(tip.y)}`);
      continue;
    }
    const angle = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
    const factor = isPeak ? rhythm[spikeIndex % rhythm.length] : shoutValleyFactor;
    const px = cx + Math.cos(angle) * rx * factor;
    const py = cy + Math.sin(angle) * ry * factor;
    points.push(`${i === 0 ? "M" : "L"}${round(px)} ${round(py)}`);
  }
  points.push("Z");
  return points.join("");
}

/**
 * Devuelve el margen interior en píxeles (medio trazo seguro) que reserva un globo
 * cuando tiene borde activo, acotado al 20 % del lado menor para no aplastar el dibujo.
 */
export function bubbleBorderInset(width: number, height: number, borderWidth = 0): number {
  if (!(borderWidth > 0)) return 0;
  const safeStroke = Math.min(borderWidth, Math.min(width, height) * 0.2);
  return safeStroke / 2;
}

/**
 * Calcula la caja segura interior en coordenadas locales de un globo (`speechBubble`,
 * `thoughtBubble` o `shoutBubble`), descontando la cola, el borde y los lóbulos o picos.
 * Recibe medidas en píxeles reales del diseño y devuelve `{ x, y, width, height }` listos
 * para centrar texto dentro del cuerpo visible sin tocar los bordes del globo.
 */
export function bubbleContentBox(
  style: BubbleStyle,
  width: number,
  height: number,
  design?: BubbleDesign,
  inset = 0,
): Bounds {
  const side = design?.bubbleTailSide ?? defaultBubbleTailSide;
  if (style === "speechBubble") {
    const { x0, y0, bw, bh, r } = speechBubbleMetrics(width, height, side, inset);
    // Deja aire respecto al borde y a las esquinas redondeadas del cuerpo del globo.
    const padX = Math.min(bw * 0.25, Math.max(6, Math.min(bw * 0.12, r * 0.72)));
    const padY = Math.min(bh * 0.25, Math.max(6, Math.min(bh * 0.12, r * 0.65)));
    return {
      x: round(x0 + padX),
      y: round(y0 + padY),
      width: round(Math.max(1, bw - padX * 2)),
      height: round(Math.max(1, bh - padY * 2)),
    };
  }
  if (style === "thoughtBubble") {
    const { cx, cy, rx, ry } = thoughtBubbleMetrics(width, height, side, inset);
    // Rectángulo inscrito en la elipse base de la nube (0.74² + 0.67² < 1) para aprovechar altura sin tocar ningún valle.
    const halfW = rx * 0.74;
    const halfH = ry * 0.67;
    return {
      x: round(cx - halfW),
      y: round(cy - halfH),
      width: round(Math.max(1, halfW * 2)),
      height: round(Math.max(1, halfH * 2)),
    };
  }
  // En shoutBubble los valles internos están en shoutValleyFactor; inscribe el rectángulo dentro del cuerpo sin la cola.
  const { cx, cy, rx, ry } = shoutBubbleMetrics(width, height, side, inset);
  const halfW = rx * shoutValleyFactor * 0.74;
  const halfH = ry * shoutValleyFactor * 0.67;
  return {
    x: round(cx - halfW),
    y: round(cy - halfH),
    width: round(Math.max(1, halfW * 2)),
    height: round(Math.max(1, halfH * 2)),
  };
}

/**
 * Porcentajes aproximados del área interior útil (`contentBox`) de un globo frente a su caja total,
 * medidos sobre una caja de referencia de 1000 × 1000 px para informar al catálogo y las notas.
 */
export type BubbleContentRatios = {
  /** Porcentaje aproximado del ancho total disponible para texto (con cola vertical o sin cola). */
  widthPercent: number;
  /** Porcentaje aproximado del alto total disponible cuando el globo lleva cola abajo o arriba. */
  heightWithTailPercent: number;
  /** Porcentaje aproximado del alto total disponible cuando el globo no lleva cola (`bubbleTailSide: "none"`). */
  heightWithoutTailPercent: number;
};

/**
 * Calcula los porcentajes reales del área interior útil de un globo (`speechBubble`, `thoughtBubble`
 * o `shoutBubble`) directamente a partir de `bubbleContentBox` para que las notas del catálogo
 * nunca queden desincronizadas de la geometría real.
 */
export function bubbleContentRatios(style: BubbleStyle): BubbleContentRatios {
  const sample = 1000;
  const withTail = bubbleContentBox(style, sample, sample, { bubbleTailSide: "bottom" }, 0);
  const withoutTail = bubbleContentBox(style, sample, sample, { bubbleTailSide: "none" }, 0);
  return {
    widthPercent: Math.round((withoutTail.width / sample) * 100),
    heightWithTailPercent: Math.round((withTail.height / sample) * 100),
    heightWithoutTailPercent: Math.round((withoutTail.height / sample) * 100),
  };
}

/**
 * Proyecta la caja segura interior de un globo a las coordenadas del diseño (en píxeles),
 * respetando su posición, borde exterior y rotación.
 */
export function bubbleContentBounds(item: Pick<LayerData, "x" | "y" | "width" | "height" | "rotation" | "style" | "design">): Bounds {
  const style: BubbleStyle = isBubbleStyle(item.style) ? item.style : "speechBubble";
  const inset = bubbleBorderInset(item.width, item.height, item.design?.badgeBorderWidth ?? 0);
  const local = bubbleContentBox(style, item.width, item.height, item.design, inset);
  return localBoxOnLayer(item, local);
}

/**
 * Devuelve el trazado SVG en píxeles reales para cualquiera de los tres globos de diálogo/cómic.
 * `inset` reserva medio grosor del borde exterior cuando la capa activa `badgeBorderWidth`.
 */
export function bubblePath(
  style: BubbleStyle,
  width: number,
  height: number,
  design?: BubbleDesign,
  inset = 0,
): string {
  const side = design?.bubbleTailSide ?? defaultBubbleTailSide;
  const offset = clampBubbleOffset(design?.bubbleTailOffset);
  if (style === "thoughtBubble") return thoughtBubblePath(width, height, side, offset, inset);
  if (style === "shoutBubble") return shoutBubblePath(width, height, side, offset, inset);
  return speechBubblePath(width, height, side, offset, inset);
}
