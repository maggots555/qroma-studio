// El texto grande usa el mínimo de títulos. El resto usa el de texto corrido. Son los umbrales de WCAG para poder leer.
export const contrastMinimums = { large: 3, body: 4.5 } as const;
const largeTextPx = 24;
const boldLargeTextPx = 18.66;

type RGB = { r: number; g: number; b: number };

export type ContrastProbe = {
  layer: string;
  index: number;
  ink: string;
  /** Colores por punto cuando el texto usa degradado lineal; si se omite, todos los puntos usan `ink`. */
  pointInks?: readonly string[];
  fontSize: number;
  bold: boolean;
  opacity: number;
  outlineColor?: string;
  outlineWidth?: number;
  word?: number;
  points: { x: number; y: number }[];
};

export type ContrastFixAdvice = {
  /** Tamaño mínimo en píxeles (19 en negrita o 24 normal) para entrar en texto grande WCAG cuando ratio >= 3. */
  largeTextFontSize?: number;
  /** True si activar negrita sin cambiar tamaño ni colores ya convierte el texto (>= 18.66 px) en texto grande WCAG. */
  largeTextWithBold?: boolean;
  /** Presente con valor 1 cuando la opacidad menor a 1 causó el fallo y subirla a 1 cumple el mínimo actual. */
  recommendedOpacity?: number;
  /** Grosor mínimo sugerido (px) cuando el color del contorno sí contrasta pero su trazo quedó muy delgado. */
  recommendedOutlineWidth?: number;
  /** Color hexadecimal sugerido (priorizando la paleta acordada) que sí cumple el contraste mínimo WCAG. */
  suggestedInk?: string;
  /** Pista corta en español que explica el ajuste más directo para resolver el aviso. */
  hint?: string;
};

export type ContrastWarning = {
  layer: string;
  index: number;
  code: "LOW_CONTRAST";
  ratio: number;
  minimum: number;
  word?: number;
  fontSize?: number;
  bold?: boolean;
} & ContrastFixAdvice;

/**
 * Calcula sugerencias concretas cuando un texto falla `LOW_CONTRAST`, evitando obligar a adivinar
 * umbrales WCAG (18.66 px en negrita / 24 px normal) o notar tarde que el problema era una opacidad baja.
 */
export function contrastFixAdvice({
  ratio,
  minimum,
  fontSize,
  bold,
  opacity,
  fullOpacityPasses,
  outlineFixesContrast,
  minOutlineWidth,
  suggestedInk,
}: {
  ratio: number;
  minimum: number;
  fontSize: number;
  bold: boolean;
  opacity: number;
  fullOpacityPasses?: boolean;
  outlineFixesContrast?: boolean;
  minOutlineWidth?: number;
  suggestedInk?: string;
}): ContrastFixAdvice {
  const advice: ContrastFixAdvice = {};
  if (suggestedInk) advice.suggestedInk = suggestedInk;
  const canFixWithOpacity = opacity < 1 && Boolean(fullOpacityPasses);
  if (canFixWithOpacity) advice.recommendedOpacity = 1;
  const canFixWithOutline = Boolean(outlineFixesContrast && minOutlineWidth !== undefined);
  if (canFixWithOutline && minOutlineWidth !== undefined) {
    advice.recommendedOutlineWidth = Math.ceil(minOutlineWidth);
  }

  // Si el contraste ya alcanza 3:1 pero se exigió 4.5:1 (texto normal), cruzar el umbral de texto grande resuelve el aviso.
  const canPassAsLarge = minimum === contrastMinimums.body && ratio >= contrastMinimums.large;
  if (canPassAsLarge) {
    advice.largeTextFontSize = bold ? Math.ceil(boldLargeTextPx) : largeTextPx;
    if (!bold && fontSize >= boldLargeTextPx) advice.largeTextWithBold = true;
  }

  if (canFixWithOutline && advice.recommendedOutlineWidth !== undefined) {
    advice.hint = `El contorno actual sí contrasta con el fondo: subir textOutlineWidth a ≥${advice.recommendedOutlineWidth} px resuelve el aviso con estos mismos colores.`;
  } else if (canFixWithOpacity && advice.largeTextFontSize !== undefined) {
    const suffix = bold ? " (en negrita)" : "";
    advice.hint = `Subir la opacidad a 1 resuelve el contraste con los mismos colores; también alcanza 3:1 si sube a texto grande (≥${advice.largeTextFontSize} px${suffix}).`;
  } else if (canFixWithOpacity) {
    advice.hint = "Subir la opacidad a 1 resuelve el contraste con los mismos colores.";
  } else if (advice.largeTextWithBold) {
    advice.hint = "El contraste ya supera 3:1: activa bold: true o sube fontSize a ≥24 px para entrar en texto grande WCAG, o mejora el contraste de color.";
  } else if (advice.largeTextFontSize !== undefined) {
    const suffix = bold ? " (en negrita)" : "";
    advice.hint = `El contraste ya supera 3:1: subir fontSize a ≥${advice.largeTextFontSize} px${suffix} entra en texto grande WCAG, o mejora el contraste de color.`;
  } else if (suggestedInk) {
    advice.hint = `Cambia ink a ${suggestedInk} (o ajusta el fondo) para superar el contraste mínimo ${minimum}:1.`;
  }
  return advice;
}

/** Elige el contraste mínimo según el tamaño dibujado. Un título grande se lee con menos diferencia que una nota chica. */
export function minimumReadableContrast(fontSize: number, bold: boolean) {
  const large = fontSize >= largeTextPx || (bold && fontSize >= boldLargeTextPx);
  return large ? contrastMinimums.large : contrastMinimums.body;
}

/** Grosor mínimo de contorno (px) para que el borde se considere un soporte real de contraste frente al fondo. */
export function minimumOutlineWidth(fontSize: number) {
  // 6 % del tamaño de letra (mín. 2 px) rechaza bordes finos en títulos pero reconoce trazos gruesos de cómic o póster.
  return Math.max(2, fontSize * 0.06);
}

/** Un contorno fino no salva un relleno que se confunde con el fondo. Solo cuenta si forma un borde visible. */
export function outlineHelps(width: number, fontSize: number) {
  return width >= minimumOutlineWidth(fontSize);
}

/** Reparte puntos por el centro del renglón, donde están las letras y no el aire del interlineado. */
export function glyphSamplePoints(box: { x: number; y: number; width: number; height: number }) {
  if (box.width < 1 || box.height < 1) return [];
  const columns = Math.min(10, Math.max(3, Math.ceil(box.width / 14)));
  const rows = box.height >= 22 ? 2 : 1;
  const points: { x: number; y: number }[] = [];
  for (let row = 0; row < rows; row += 1) {
    const y = box.y + box.height * (rows === 1 ? 0.5 : 0.35 + row * 0.3);
    for (let column = 0; column < columns; column += 1) {
      // Deja un margen a los lados para no medir el hueco que queda antes de la primera letra.
      const x = box.x + box.width * (0.12 + 0.76 * ((column + 0.5) / columns));
      points.push({ x, y });
    }
  }
  return points;
}

/** Convierte un canal de 0 a 255 a la luz que usa el cálculo de contraste. */
function channel(value: number) {
  const unit = value / 255;
  return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
}

/** Lee #rrggbb. Un color ilegible no participa en el aviso. */
function rgbOf(hex: string): RGB | null {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return null;
  return {
    r: Number.parseInt(hex.slice(1, 3), 16),
    g: Number.parseInt(hex.slice(3, 5), 16),
    b: Number.parseInt(hex.slice(5, 7), 16),
  };
}

/** Mezcla la tinta con el fondo según la opacidad de la capa. Una capa translúcida se lee peor. */
function blend(ink: RGB, background: RGB, opacity: number): RGB {
  const cover = Math.min(1, Math.max(0, opacity));
  return {
    r: ink.r * cover + background.r * (1 - cover),
    g: ink.g * cover + background.g * (1 - cover),
    b: ink.b * cover + background.b * (1 - cover),
  };
}

/** Devuelve la relación de contraste entre dos colores. 1 significa que son iguales. */
export function contrastRatio(foreground: RGB, background: RGB) {
  const first = 0.2126 * channel(foreground.r) + 0.7152 * channel(foreground.g) + 0.0722 * channel(foreground.b);
  const second = 0.2126 * channel(background.r) + 0.7152 * channel(background.g) + 0.0722 * channel(background.b);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Compone un píxel transparente sobre blanco, que es como se ve el PNG si el anuncio no cubre esa zona. */
function overWhite(r: number, g: number, b: number, alpha: number): RGB {
  const cover = alpha / 255;
  return {
    r: r * cover + 255 * (1 - cover),
    g: g * cover + 255 * (1 - cover),
    b: b * cover + 255 * (1 - cover),
  };
}

/**
 * Avisa si una parte importante del texto no se separa del fondo.
 * Usa la mediana y el percentil 35; cuando el texto usa degradado (`checkExtremes: true`),
 * revisa además el tramo extremo más débil (percentil 12) para detectar si un extremo del
 * degradado desaparece contra el fondo aunque el resto sea legible.
 * Devuelve null si hay pocas muestras o si el texto sí se lee.
 */
function unreadRatio(ratios: number[], minimum: number, checkExtremes = false) {
  if (ratios.length < 3) return null;
  const sorted = [...ratios].sort((left, right) => left - right);
  const median = sorted[Math.floor((sorted.length - 1) / 2)];
  // El percentil 35 representa una franja del texto, no un solo píxel suelto.
  const weak = sorted[Math.floor((sorted.length - 1) * 0.35)];
  // En textos degradados, el percentil 12 vigila que ningún extremo del gradiente quede ilegible.
  const extreme = checkExtremes ? sorted[Math.floor((sorted.length - 1) * 0.12)] : weak;
  if (median >= minimum && weak >= minimum && extreme >= minimum) return null;
  return Number(Math.min(median, weak, extreme).toFixed(2));
}

/**
 * Elige un color hexadecimal de tinta que sí cumpla `minimum` sobre los píxeles de fondo muestreados.
 * Prioriza los colores ya presentes en `paletteColors` para no provocar `PALETTE_COLOR`, y si ninguno
 * alcanza el mínimo recurre a negro (`#111111`) o blanco (`#ffffff`).
 */
export function suggestReadableInk(
  backgrounds: readonly RGB[],
  minimum: number,
  opacity: number,
  paletteColors?: readonly string[],
): string | undefined {
  if (!backgrounds.length) return undefined;
  const evaluate = (hex: string): number | null => {
    const rgb = rgbOf(hex);
    if (!rgb) return null;
    const ratios = backgrounds.map((bg) => contrastRatio(blend(rgb, bg, opacity), bg));
    const minRatio = Math.min(...ratios);
    if (ratios.length < 3) return minRatio >= minimum ? minRatio : null;
    if (unreadRatio(ratios, minimum, false) !== null) return null;
    return minRatio;
  };
  const pickBest = (candidates: readonly string[]): string | undefined => {
    let bestHex: string | undefined;
    let bestRatio = -1;
    for (const hex of candidates) {
      const score = evaluate(hex);
      if (score !== null && score > bestRatio) {
        bestRatio = score;
        bestHex = hex.toLowerCase();
      }
    }
    return bestHex;
  };
  if (paletteColors?.length) {
    const fromPalette = pickBest(paletteColors);
    if (fromPalette) return fromPalette;
  }
  return pickBest(["#111111", "#ffffff"]);
}

/** Compara cada sonda con los píxeles que quedaron detrás de las letras y deja un aviso por capa. */
export function contrastWarnings(
  canvas: HTMLCanvasElement,
  probes: ContrastProbe[],
  paletteColors?: readonly string[],
): ContrastWarning[] {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context || !probes.length) return [];
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  const worst = new Map<number, ContrastWarning>();

  for (const probe of probes) {
    const ink = rgbOf(probe.ink);
    if (!ink) continue;
    const minimum = minimumReadableContrast(probe.fontSize, probe.bold);
    const outline = probe.outlineColor ? rgbOf(probe.outlineColor) : null;
    const useOutline = outline !== null && outlineHelps(probe.outlineWidth ?? 0, probe.fontSize);
    const ratios: number[] = [];
    const backgrounds: RGB[] = [];
    const fullOpacityRatios: number[] = [];
    const outlineCandidateRatios: number[] = [];
    const checkFullOpacity = probe.opacity < 1;
    const hasThinOutline = outline !== null && !useOutline && (probe.outlineWidth ?? 0) > 0;
    for (let pointIndex = 0; pointIndex < probe.points.length; pointIndex += 1) {
      const point = probe.points[pointIndex];
      const x = Math.round(point.x);
      const y = Math.round(point.y);
      if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) continue;
      // En textos con degradado lineal, usa el color interpolado exactamente en esta coordenada.
      const pointInk = (probe.pointInks?.[pointIndex] ? rgbOf(probe.pointInks[pointIndex]) : null) ?? ink;
      const offset = (y * canvas.width + x) * 4;
      const background = overWhite(pixels[offset], pixels[offset + 1], pixels[offset + 2], pixels[offset + 3]);
      backgrounds.push(background);
      const fill = contrastRatio(blend(pointInk, background, probe.opacity), background);
      const edge = useOutline && outline
        ? contrastRatio(blend(outline, background, probe.opacity), background)
        : 0;
      // Si el contorno es grueso, basta con que el borde o el relleno se distingan del fondo.
      ratios.push(Math.max(fill, edge));
      if (hasThinOutline && outline) {
        const candidateEdge = contrastRatio(blend(outline, background, probe.opacity), background);
        outlineCandidateRatios.push(Math.max(fill, candidateEdge));
      }
      if (checkFullOpacity) {
        const fullFill = contrastRatio(pointInk, background);
        const fullEdge = useOutline && outline ? contrastRatio(outline, background) : 0;
        fullOpacityRatios.push(Math.max(fullFill, fullEdge));
      }
    }
    const isGradient = Boolean(probe.pointInks?.length);
    const ratio = unreadRatio(ratios, minimum, isGradient);
    if (ratio === null) continue;
    const current = worst.get(probe.index);
    if (current && current.ratio <= ratio) continue;
    const fullOpacityPasses = checkFullOpacity && unreadRatio(fullOpacityRatios, minimum, isGradient) === null;
    const outlineFixesContrast = hasThinOutline && unreadRatio(outlineCandidateRatios, minimum, isGradient) === null;
    const suggestedInk = suggestReadableInk(backgrounds, minimum, probe.opacity, paletteColors);
    const advice = contrastFixAdvice({
      ratio,
      minimum,
      fontSize: probe.fontSize,
      bold: probe.bold,
      opacity: probe.opacity,
      fullOpacityPasses,
      outlineFixesContrast,
      minOutlineWidth: outlineFixesContrast ? minimumOutlineWidth(probe.fontSize) : undefined,
      suggestedInk,
    });
    worst.set(probe.index, {
      layer: probe.layer,
      index: probe.index,
      code: "LOW_CONTRAST",
      ratio,
      minimum,
      fontSize: Number(probe.fontSize.toFixed(2)),
      bold: probe.bold,
      ...advice,
      ...(probe.word !== undefined && { word: probe.word }),
    });
  }
  return [...worst.values()].sort((left, right) => left.index - right.index);
}
