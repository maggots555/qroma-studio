import { parseChartColorsString, parseChartLabelsInput } from "./chartExtras";
import { normalizeRotationPivot } from "./layerRotation";
import { aliasKey, asRecord, fold } from "./recipeValues";
import type { LayerData } from "./model";

const verticalAlignAliases: Record<string, "top" | "middle" | "bottom"> = {
  top: "top", arriba: "top", start: "top",
  middle: "middle", center: "middle", centro: "middle", medio: "middle",
  bottom: "bottom", abajo: "bottom", end: "bottom",
};
const bubbleTailSideAliases: Record<string, "bottom" | "top" | "left" | "right" | "none"> = {
  bottom: "bottom", abajo: "bottom",
  top: "top", arriba: "top",
  left: "left", izquierda: "left",
  right: "right", derecha: "right",
  none: "none", ninguna: "none", "sin cola": "none", sincola: "none",
};
const photoFadeSideAliases: Record<string, "none" | "bottom" | "top" | "left" | "right" | "radial"> = {
  none: "none", ninguno: "none", ninguna: "none", apagado: "none",
  bottom: "bottom", abajo: "bottom", inferior: "bottom",
  top: "top", arriba: "top", superior: "top",
  left: "left", izquierda: "left", izquierdo: "left",
  right: "right", derecha: "right", derecho: "right",
  radial: "radial", vineta: "radial", centro: "radial", circular: "radial",
};
const shadowStyleAliases: Record<string, "soft" | "hard"> = {
  soft: "soft", suave: "soft", difuminada: "soft", blur: "soft",
  hard: "hard", dura: "hard", solida: "hard", comic: "hard", brutal: "hard",
};
const connectorDashAliases: Record<string, "solid" | "dashed" | "dotted"> = {
  solid: "solid", continua: "solid", solida: "solid", normal: "solid",
  dashed: "dashed", guiones: "dashed", discontinua: "dashed", rayas: "dashed",
  dotted: "dotted", punteada: "dotted", puntos: "dotted",
};
const connectorRouteAliases: Record<string, "straight" | "elbow" | "chamfer" | "curve" | "bracket"> = {
  straight: "straight", recto: "straight", recta: "straight", directo: "straight",
  elbow: "elbow", codo: "elbow", codo90: "elbow", "90": "elbow", ortogonal: "elbow",
  chamfer: "chamfer", chaflan: "chamfer", bisel: "chamfer", codo45: "chamfer", "45": "chamfer",
  curve: "curve", curva: "curve", suave: "curve", bezier: "curve", arco: "curve", spline: "curve",
  bracket: "bracket", grapa: "bracket", retorno: "bracket", u: "bracket", uturn: "bracket", lazo: "bracket",
};
const qrDotStyleAliases: Record<string, "square" | "rounded" | "dots"> = {
  square: "square", cuadrado: "square", cuadrados: "square", clasico: "square",
  rounded: "rounded", redondeado: "rounded", redondeados: "rounded", suave: "rounded",
  dots: "dots", punto: "dots", puntos: "dots", circular: "dots", circulos: "dots",
};
const qrLogoShapeAliases: Record<string, "rounded" | "circle"> = {
  rounded: "rounded", cuadrado: "rounded", redondeado: "rounded", redondeada: "rounded",
  circle: "circle", circulo: "circle", circular: "circle", redondo: "circle", redonda: "circle",
};
const qrLogoFitAliases: Record<string, "contain" | "cover"> = {
  contain: "contain", ajustar: "contain", contener: "contain", completo: "contain", entero: "contain",
  cover: "cover", llenar: "cover", cubrir: "cover", recortar: "cover", rellenar: "cover",
};
const chartOrientationAliases: Record<string, "vertical" | "horizontal"> = {
  vertical: "vertical", columnas: "vertical", columna: "vertical", v: "vertical",
  horizontal: "horizontal", ranking: "horizontal", barras: "horizontal", h: "horizontal",
};
const photoFilterAliases: Record<string, string> = {
  risografia: "risograph", riso: "risograph", semitono: "risograph", halftone: "risograph",
  duotono: "duotone", byn: "bw", blanco: "bw", calido: "warm", frio: "cool", contraste: "contrast",
};

// El segundo color no vive en la capa. El documento lo guarda dentro de design.
const designKeys = new Set([
  "endColor", "gradientFill", "badgeBorderWidth", "badgeBorderColor", "badgeBorderEndColor", "badgeBorderDash", "lineDash",
  "progress", "segments", "trackColor", "qrDotStyle", "qrLogoAssetId", "qrLogoSize", "qrLogoShape", "qrLogoFit", "middleColor", "symbolColor", "textOutlineColor",
  "angle", "density", "stroke", "balance", "tracking", "leading", "textCurve", "textRingUprightBottom", "verticalAlign", "decorative", "textBalance", "padding",
  "textOutlineWidth", "textHollow", "textHighlightColor", "textHighlightOpacity",
  "textShadowOpacity", "textShadowColor", "textShadowOffsetX", "textShadowOffsetY", "textExtrude", "shapeShadowColor", "shadowStyle", "frameCut", "cornerRadius", "reflectionOpacity", "reflectionHeight",
  "photoOverlayColor", "photoOverlayOpacity", "photoFilter", "photoFilterIntensity",
  "photoBrightness", "photoContrast", "photoSaturation",
  "photoFadeSide", "photoFadeAmount", "photoVignette", "photoStickerWidth", "photoStickerColor",
  "photoShadowOpacity", "photoShadowColor", "photoShadowBlur", "photoShadowOffsetX", "photoShadowOffsetY",
  "blur", "backdropBlur",
  "chartValues", "chartSeries", "chartColors", "chartLabels", "chartValueLabels", "chartShowValues", "chartShowGrid", "chartShowGridLabels", "chartLabelColor", "chartLegendColor", "chartFontSize", "chartFormat", "chartScale", "chartMin", "chartMax", "chartValueMode", "chartDecimals", "chartPrefix", "chartSuffix", "chartRefValue", "chartRefLabel", "chartRefColor", "chartShowArea", "chartShowDots", "chartSmooth", "chartShowPeaks", "chartOrientation", "chartCenterText", "chartCenterSubtext", "patternFill", "chartHighlightIndex", "chartShowLegend", "stackedRows", "chartCallouts", "timelineLayout", "timelineNumbered", "tableData",
  "accentBarSide", "accentBarWidth", "accentBarColor", "accentBarEndColor",
  "bubbleTailSide", "bubbleTailOffset",
  "arcStart", "arcSweep", "arcThickness", "arcArrowheads", "flip", "flipY",
]);
const endColorAliases = new Set([
  "colorb", "color2", "secondarycolor", "secondary", "endcolor", "gradientend", "colorend", "tocolor", "stop2",
]);
const middleColorAliases = new Set(["colorc", "color3", "tertiarycolor", "middlecolor"]);
// El relleno sólido y el primer color de un degradado se guardan en el color principal de la capa.
const startColorAliases = new Set(["colora", "color1", "primarycolor", "startcolor", "fill"]);

/**
 * Acomoda los colores de la receta. fill y el color inicial van en set.color,
 * mientras que colorB y los otros nombres del color final van en design.endColor.
 * Un campo que no es un color, como sombra, se deja para que la validación lo nombre.
 */
export function foldDesignFields(set: Record<string, unknown>) {
  const originalDesign = asRecord(set.design);
  const design = { ...originalDesign };
  let askedForGradient = false;
  for (const key of designKeys) {
    if (set[key] !== undefined && design[key] === undefined) design[key] = set[key];
    delete set[key];
  }
  // Acepta flipX como sinónimo de flip tanto en set como dentro de design para facilitar recetas.
  if (set.flipX !== undefined && design.flip === undefined) design.flip = set.flipX;
  delete set.flipX;
  if (design.flipX !== undefined && design.flip === undefined) design.flip = design.flipX;
  delete design.flipX;
  for (const source of [set, design]) {
    for (const key of Object.keys(source)) {
      if (designKeys.has(key) || key === "color") continue;
      const folded = aliasKey(key);
      if (endColorAliases.has(folded)) {
        if (design.endColor === undefined) design.endColor = source[key];
        askedForGradient = true;
        delete source[key];
      } else if (middleColorAliases.has(folded)) {
        if (design.middleColor === undefined) design.middleColor = source[key];
        delete source[key];
      } else if (startColorAliases.has(folded)) {
        if (set.color === undefined) set.color = source[key];
        delete source[key];
      }
    }
  }
  const colors = Array.isArray(set.colors) ? set.colors : null;
  if (colors) {
    const [start, second, third] = colors;
    if (set.color === undefined && typeof start === "string") set.color = start;
    if (design.endColor === undefined && typeof second === "string") {
      design.endColor = second;
      askedForGradient = true;
    }
    if (design.middleColor === undefined && typeof third === "string") design.middleColor = third;
    delete set.colors;
  }
  const gradient = asRecord(set.gradient);
  if (gradient) {
    const start = gradient.from ?? gradient.start ?? gradient.color;
    const end = gradient.to ?? gradient.end ?? gradient.colorB;
    if (set.color === undefined && typeof start === "string") set.color = start;
    if (design.endColor === undefined && typeof end === "string") {
      design.endColor = end;
      askedForGradient = true;
    }
    delete set.gradient;
  }
  if (askedForGradient && design.gradientFill === undefined) {
    // Formas con estilo propio (placa, ícono, barra) activan gradientFill; en plain o sin estilo decide el tipo de capa.
    const backgroundGradStyles = new Set(["gradientLinear", "gradientRadial", "gradientTrio", "backgroundAurora", "spectrum"]);
    if (set.style === undefined || set.style === "plain") set.style = "gradientLinear";
    else if (typeof set.style === "string" && !backgroundGradStyles.has(set.style)) design.gradientFill = true;
  }
  // La sombra corta vive en la capa, como la de la foto. Si llegó dentro de design, se sube antes de validar.
  if (design.shapeShadow !== undefined && set.shapeShadow === undefined) set.shapeShadow = design.shapeShadow;
  delete design.shapeShadow;
  // Normaliza ángulos negativos o mayores a una vuelta al rango canónico 0..360 del documento v1 (ej. -18 -> 342).
  for (const angleKey of ["angle", "arcStart"] as const) {
    const raw = design[angleKey];
    if (typeof raw === "number" && Number.isFinite(raw) && (raw < 0 || raw > 360)) {
      design[angleKey] = ((raw % 360) + 360) % 360;
    }
  }
  // Si el velo de color llegó como texto numérico o porcentaje (por ejemplo "45" o 45), se normaliza a 0..1.
  if (typeof design.photoOverlayOpacity === "string") {
    const parsed = Number(design.photoOverlayOpacity.trim().replace(/%$/, ""));
    if (Number.isFinite(parsed)) design.photoOverlayOpacity = parsed;
  }
  if (typeof design.photoOverlayOpacity === "number" && design.photoOverlayOpacity > 1 && design.photoOverlayOpacity <= 100) {
    design.photoOverlayOpacity = design.photoOverlayOpacity / 100;
  }
  // Normaliza también la opacidad del resaltado por renglón si llegó como porcentaje (2..100).
  if (typeof design.textHighlightOpacity === "string") {
    const parsed = Number(design.textHighlightOpacity.trim().replace(/%$/, ""));
    if (Number.isFinite(parsed)) design.textHighlightOpacity = parsed;
  }
  if (typeof design.textHighlightOpacity === "number" && design.textHighlightOpacity > 1 && design.textHighlightOpacity <= 100) {
    design.textHighlightOpacity = design.textHighlightOpacity / 100;
  }
  // Normaliza la intensidad del acabado fotográfico si llegó como porcentaje (2..100) o texto con "%".
  if (typeof design.photoFilterIntensity === "string") {
    const parsed = Number(design.photoFilterIntensity.trim().replace(/%$/, ""));
    if (Number.isFinite(parsed)) design.photoFilterIntensity = parsed;
  }
  if (typeof design.photoFilterIntensity === "number" && design.photoFilterIntensity > 1 && design.photoFilterIntensity <= 100) {
    design.photoFilterIntensity = design.photoFilterIntensity / 100;
  }
  // Limpia el símbolo "%" en los ajustes básicos de brillo, contraste y saturación (-100..100).
  for (const toneKey of ["photoBrightness", "photoContrast", "photoSaturation"] as const) {
    const rawTone = design[toneKey];
    if (typeof rawTone === "string") {
      const parsed = Number(rawTone.trim().replace(/%$/, ""));
      if (Number.isFinite(parsed)) design[toneKey] = parsed;
    }
  }
  // Normaliza la opacidad de la sombra de silueta de foto si llegó como porcentaje (2..100) o texto numérico.
  if (typeof design.photoShadowOpacity === "string") {
    const parsed = Number(design.photoShadowOpacity.trim().replace(/%$/, ""));
    if (Number.isFinite(parsed)) design.photoShadowOpacity = parsed;
  }
  if (typeof design.photoShadowOpacity === "number" && design.photoShadowOpacity > 1 && design.photoShadowOpacity <= 100) {
    design.photoShadowOpacity = design.photoShadowOpacity / 100;
  }
  // Limpia "px" si los desplazamientos de sombra de texto llegaron como cadena (p. ej. "6px" o "-4px").
  for (const offsetKey of ["textShadowOffsetX", "textShadowOffsetY"] as const) {
    const rawOffset = design[offsetKey];
    if (typeof rawOffset === "string") {
      const parsed = Number(rawOffset.trim().replace(/px$/i, ""));
      if (Number.isFinite(parsed)) design[offsetKey] = parsed;
    }
  }
  // Acepta chartValues como cadena separada por comas (p. ej. "20, 45, 80") y convierte a números.
  if (typeof design.chartValues === "string") {
    const parts = design.chartValues.split(/[\s,;]+/).map((token) => token.trim()).filter(Boolean).map(Number);
    if (parts.length > 0 && parts.every((value) => Number.isFinite(value))) {
      design.chartValues = parts;
    }
  }
  // Acepta chartColors como cadena separada por comas o espacios (p. ej. "#bc91be, #634161").
  if (typeof design.chartColors === "string") {
    const parsedColors = parseChartColorsString(design.chartColors);
    if (parsedColors) design.chartColors = parsedColors;
  }
  // Normaliza chartDecimals, chartRefValue, chartMin y chartMax si llegaron como texto numérico.
  for (const numKey of ["chartDecimals", "chartRefValue", "chartMin", "chartMax"] as const) {
    if (typeof design[numKey] === "string") {
      const parsed = Number((design[numKey] as string).trim());
      if (Number.isFinite(parsed)) design[numKey] = parsed;
    }
  }
  // Acepta chartLabels y chartValueLabels como cadena separada por comas (p. ej. "Ene, Feb, Mar" o "75 años, 2 meses").
  for (const labelKey of ["chartLabels", "chartValueLabels"] as const) {
    if (typeof design[labelKey] === "string") {
      const parsedLabels = parseChartLabelsInput(design[labelKey] as string);
      if ("labels" in parsedLabels && parsedLabels.labels.length > 0) {
        design[labelKey] = parsedLabels.labels;
      }
    }
  }
  // Normaliza photoVignette si llegó como texto numérico o porcentaje (2..100 -> 0..1).
  if (typeof design.photoVignette === "string") {
    const parsed = Number(design.photoVignette.trim().replace(/%$/, ""));
    if (Number.isFinite(parsed)) design.photoVignette = parsed;
  }
  if (typeof design.photoVignette === "number" && design.photoVignette > 1 && design.photoVignette <= 100) {
    design.photoVignette = design.photoVignette / 100;
  }
  // Acepta alias frecuentes como "center", "arriba", "centro" o "abajo" para la alineación vertical.
  if (typeof design.verticalAlign === "string") {
    const mapped = verticalAlignAliases[fold(design.verticalAlign)];
    if (mapped) design.verticalAlign = mapped;
  }
  // Acepta direcciones de desvanecimiento en español o inglés y limpia "%" en photoFadeAmount.
  if (typeof design.photoFadeSide === "string") {
    const mapped = photoFadeSideAliases[fold(design.photoFadeSide)];
    if (mapped) design.photoFadeSide = mapped;
  }
  if (typeof design.photoFadeAmount === "string") {
    const parsed = Number(design.photoFadeAmount.trim().replace(/%$/, ""));
    if (Number.isFinite(parsed)) design.photoFadeAmount = parsed;
  }
  // Acepta direcciones de cola en español o inglés para los globos de cómic.
  if (typeof design.bubbleTailSide === "string") {
    const mapped = bubbleTailSideAliases[fold(design.bubbleTailSide)];
    if (mapped) design.bubbleTailSide = mapped;
  }
  // Acepta alias frecuentes como "suave", "dura" o "comic" para el estilo de sombra.
  if (typeof design.badgeBorderDash === "string") {
    const mapped = connectorDashAliases[fold(design.badgeBorderDash)];
    if (mapped) design.badgeBorderDash = mapped;
  }
  // Acepta alias en español ("continua", "guiones", "punteada") para el trazo de una línea divisoria ruleLine.
  if (typeof design.lineDash === "string") {
    const mapped = connectorDashAliases[fold(design.lineDash)];
    if (mapped) design.lineDash = mapped;
  }
  if (typeof design.shadowStyle === "string") {
    const mapped = shadowStyleAliases[fold(design.shadowStyle)];
    if (mapped) design.shadowStyle = mapped;
  }
  // Acepta alias en español para el estilo de módulos y la forma del logo central en códigos QR.
  if (typeof design.qrDotStyle === "string") {
    const mapped = qrDotStyleAliases[fold(design.qrDotStyle)];
    if (mapped) design.qrDotStyle = mapped;
  }
  if (typeof design.qrLogoShape === "string") {
    const mapped = qrLogoShapeAliases[fold(design.qrLogoShape)];
    if (mapped) design.qrLogoShape = mapped;
  }
  if (typeof design.qrLogoFit === "string") {
    const mapped = qrLogoFitAliases[fold(design.qrLogoFit)];
    if (mapped) design.qrLogoFit = mapped;
  }
  if (typeof design.qrLogoSize === "string") {
    const parsed = Number(design.qrLogoSize.trim().replace(/%$/, ""));
    if (Number.isFinite(parsed)) design.qrLogoSize = parsed;
  }
  // Acepta alias en español o inglés para la orientación de barChart (horizontal/ranking o vertical/columnas).
  if (typeof design.chartOrientation === "string") {
    const mapped = chartOrientationAliases[fold(design.chartOrientation)];
    if (mapped) design.chartOrientation = mapped;
  }
  // Acepta alias en español para filtros fotográficos (p. ej. "risografia", "semitono", "duotono").
  if (typeof design.photoFilter === "string") {
    const mapped = photoFilterAliases[fold(design.photoFilter)];
    if (mapped) design.photoFilter = mapped;
  }
  // Acepta alias en español para dash y route, y convierte curve porcentual (-100..100 fuera de -1..1) a -1..1.
  const connector = asRecord(set.connector);
  if (connector) {
    const nextConnector = { ...connector };
    let changedConnector = false;
    if (typeof nextConnector.dash === "string") {
      const mapped = connectorDashAliases[fold(nextConnector.dash)];
      if (mapped && mapped !== nextConnector.dash) {
        nextConnector.dash = mapped;
        changedConnector = true;
      }
    }
    if (typeof nextConnector.route === "string") {
      const mapped = connectorRouteAliases[fold(nextConnector.route)];
      if (mapped && mapped !== nextConnector.route) {
        nextConnector.route = mapped;
        changedConnector = true;
      }
    }
    if (typeof nextConnector.curve === "string") {
      const parsed = Number(nextConnector.curve.trim().replace(/%$/, ""));
      if (Number.isFinite(parsed)) {
        nextConnector.curve = parsed;
        changedConnector = true;
      }
    }
    if (typeof nextConnector.curve === "number" && Math.abs(nextConnector.curve) > 1 && Math.abs(nextConnector.curve) <= 100) {
      nextConnector.curve = nextConnector.curve / 100;
      changedConnector = true;
    }
    if (typeof nextConnector.bracketOffset === "string") {
      const parsed = Number(nextConnector.bracketOffset.trim().replace(/px$/i, ""));
      if (Number.isFinite(parsed)) { nextConnector.bracketOffset = parsed; changedConnector = true; }
    }
    if (changedConnector) set.connector = nextConnector;
  }
  // Reemplaza el objeto original aunque quede vacío después de mover su único color a la capa.
  if (originalDesign || Object.keys(design).length) set.design = design;
}

/** Aplica al distintivo, gráfico relleno o texto el degradado que pidió una receta a través del estilo lineal. */
export function resolveRecipeGradient(
  target: Pick<LayerData, "kind" | "style">,
  set: Partial<LayerData>,
): Partial<LayerData> {
  if ((target.kind !== "badge" && target.kind !== "graphic" && target.kind !== "text") || set.style !== "gradientLinear") return set;
  // Las recetas que piden degradado sobre un distintivo, tarjeta plain o texto conservan el estilo base con gradientFill activo.
  const style = target.style === "gradientLinear" ? "plain" : target.style;
  return { ...set, style, design: { ...set.design, gradientFill: set.design?.gradientFill ?? true } };
}

const spatialSideAliases: Record<string, string> = {
  left: "left", right: "right", top: "top", bottom: "bottom", center: "center",
  izquierda: "left", derecha: "right", arriba: "top", abajo: "bottom", centro: "center",
  auto: "auto", automatico: "auto",
};
// Alias en inglés y español para el modo de colocación de `anchor` (`outside`, `inside`, `edge`).
const anchorPlaceAliases: Record<string, string> = {
  outside: "outside", inside: "inside", edge: "edge",
  fuera: "outside", dentro: "inside", borde: "edge", orilla: "edge", sobre: "edge",
};
const fitContainerAxisAliases: Record<string, "height" | "both"> = {
  height: "height", alto: "height", altura: "height", vertical: "height", y: "height",
  both: "both", ambos: "both", ambas: "both", todo: "both", xy: "both",
};

/**
 * Normaliza los campos espaciales de `anchor`, `connect`, `fit-container`, `rotate`, `add` y `edit`
 * en una receta, subiendo propiedades que el modelo colocó dentro de `set` y traduciendo alias en español.
 */
export function normalizeSpatialChange(hinted: string, next: Record<string, unknown>, set: Record<string, unknown>) {
  if (hinted === "add" || hinted === "edit") {
    // Permite que `pivot` venga en la raíz del cambio o dentro de `set` (p. ej. "centro" o "topLeft").
    if (next.pivot === undefined && set.pivot !== undefined) {
      next.pivot = set.pivot;
    }
    delete set.pivot;
    const mappedPivot = normalizeRotationPivot(next.pivot);
    if (mappedPivot) next.pivot = mappedPivot;
    return;
  }
  if (hinted === "transform-group" || hinted === "duplicate-group" || hinted === "insert-group" || hinted === "transform-layers") {
    for (const key of ["angle", "pivot"] as const) {
      if (next[key] === undefined && set[key] !== undefined) {
        next[key] = set[key];
        delete set[key];
      }
    }
    for (const alias of ["rotation", "degrees", "grados", "angulo", "ángulo"] as const) {
      if (next.angle === undefined && next[alias] !== undefined) {
        next.angle = next[alias];
        delete next[alias];
      }
      if (next.angle === undefined && set[alias] !== undefined) {
        next.angle = set[alias];
        delete set[alias];
      }
    }
    if (typeof next.angle === "string") {
      const parsed = Number(next.angle.trim().replace(/(?:deg|°)$/i, ""));
      if (Number.isFinite(parsed)) next.angle = parsed;
    }
    const mappedPivot = normalizeRotationPivot(next.pivot);
    if (mappedPivot) next.pivot = mappedPivot;
    return;
  }
  if (hinted === "rotate") {
    for (const key of ["angle", "pivot", "relative"] as const) {
      if (next[key] === undefined && set[key] !== undefined) {
        next[key] = set[key];
        delete set[key];
      }
    }
    // Acepta alias frecuentes para el ángulo en grados (`rotation`, `degrees`, `grados`, `angulo`).
    for (const alias of ["rotation", "degrees", "grados", "angulo", "ángulo"] as const) {
      if (next.angle === undefined && next[alias] !== undefined) {
        next.angle = next[alias];
        delete next[alias];
      }
      if (next.angle === undefined && set[alias] !== undefined) {
        next.angle = set[alias];
        delete set[alias];
      }
    }
    if (typeof next.angle === "string") {
      const parsed = Number(next.angle.trim().replace(/(?:deg|°)$/i, ""));
      if (Number.isFinite(parsed)) next.angle = parsed;
    }
    const mappedPivot = normalizeRotationPivot(next.pivot);
    if (mappedPivot) next.pivot = mappedPivot;
    return;
  }
  // Zonas interiores de formas compuestas (ticket y polaroidFrame), con alias en español.
  const anchorZoneAliases: Record<string, "main" | "stub" | "window" | "caption"> = {
    main: "main", cuerpo: "main", principal: "main", centro: "main",
    stub: "stub", talon: "stub", folio: "stub", derecha: "stub",
    window: "window", ventana: "window", foto: "window", imagen: "window",
    caption: "caption", pie: "caption", leyenda: "caption", nota: "caption",
  };
  if (hinted === "anchor") {
    for (const key of ["to", "word", "match", "occurrence", "line", "zone", "side", "gap", "place", "fit", "fitWidth", "offsetX", "offsetY", "matchRotation"] as const) {
      if (next[key] === undefined && set[key] !== undefined) {
        next[key] = set[key];
        delete set[key];
      }
    }
    // Acepta alias frecuentes en español o inglés para frase, renglón, ajuste de ancho y rotación heredada en anchor.
    const anchorFieldAliases: Array<[string, "match" | "line" | "fitWidth" | "matchRotation"]> = [
      ["frase", "match"], ["phrase", "match"], ["texto", "match"],
      ["renglon", "line"], ["renglón", "line"], ["linea", "line"], ["línea", "line"],
      ["matchWidth", "fitWidth"], ["ajustarAncho", "fitWidth"], ["igualarAncho", "fitWidth"],
      ["heredarRotacion", "matchRotation"], ["heredarRotación", "matchRotation"], ["igualarRotacion", "matchRotation"], ["igualarRotación", "matchRotation"],
    ];
    for (const [alias, canonical] of anchorFieldAliases) {
      if (next[canonical] === undefined && next[alias] !== undefined) {
        next[canonical] = next[alias];
        delete next[alias];
      }
      if (next[canonical] === undefined && set[alias] !== undefined) {
        next[canonical] = set[alias];
        delete set[alias];
      }
    }
    if (typeof next.side === "string") {
      const mapped = spatialSideAliases[fold(next.side)];
      if (mapped && mapped !== "auto") next.side = mapped;
    }
    if (typeof next.place === "string" && anchorPlaceAliases[fold(next.place)]) {
      next.place = anchorPlaceAliases[fold(next.place)];
    }
    if (typeof next.zone === "string" && anchorZoneAliases[fold(next.zone)]) {
      next.zone = anchorZoneAliases[fold(next.zone)];
    }
  } else if (hinted === "connect") {
    for (const key of ["end", "to", "side", "x", "y", "gap"] as const) {
      if (next[key] === undefined && set[key] !== undefined) {
        next[key] = set[key];
        delete set[key];
      }
    }
    if (typeof next.side === "string" && spatialSideAliases[fold(next.side)]) {
      next.side = spatialSideAliases[fold(next.side)];
    }
  } else if (hinted === "fit-container") {
    for (const key of ["padding", "axis", "layers"] as const) {
      if (next[key] === undefined && set[key] !== undefined) {
        next[key] = set[key];
        delete set[key];
      }
    }
    if (typeof next.axis === "string" && fitContainerAxisAliases[fold(next.axis)]) {
      next.axis = fitContainerAxisAliases[fold(next.axis)];
    }
  }
}
