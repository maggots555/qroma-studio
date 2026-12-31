/**
 * Tablas estáticas de alias y claves admitidas en `layer.design` para la traducción de recetas.
 *
 * Extraídas de `recipeDesignFields.ts` para mantener ambos módulos muy por debajo del tope de
 * 500 líneas de `AGENTS.md` sin alterar el comportamiento de plegado de propiedades.
 */

export const verticalAlignAliases: Record<string, "top" | "middle" | "bottom"> = {
  top: "top", arriba: "top", start: "top",
  middle: "middle", center: "middle", centro: "middle", medio: "middle",
  bottom: "bottom", abajo: "bottom", end: "bottom",
};

export const bubbleTailSideAliases: Record<string, "bottom" | "top" | "left" | "right" | "none"> = {
  bottom: "bottom", abajo: "bottom",
  top: "top", arriba: "top",
  left: "left", izquierda: "left",
  right: "right", derecha: "right",
  none: "none", ninguna: "none", "sin cola": "none", sincola: "none",
};

export const photoFadeSideAliases: Record<string, "none" | "bottom" | "top" | "left" | "right" | "radial"> = {
  none: "none", ninguno: "none", ninguna: "none", apagado: "none",
  bottom: "bottom", abajo: "bottom", inferior: "bottom",
  top: "top", arriba: "top", superior: "top",
  left: "left", izquierda: "left", izquierdo: "left",
  right: "right", derecha: "right", derecho: "right",
  radial: "radial", vineta: "radial", centro: "radial", circular: "radial",
};

export const shadowStyleAliases: Record<string, "soft" | "hard"> = {
  soft: "soft", suave: "soft", difuminada: "soft", blur: "soft",
  hard: "hard", dura: "hard", solida: "hard", comic: "hard", brutal: "hard",
};

export const connectorDashAliases: Record<string, "solid" | "dashed" | "dotted"> = {
  solid: "solid", continua: "solid", solida: "solid", normal: "solid",
  dashed: "dashed", guiones: "dashed", discontinua: "dashed", rayas: "dashed",
  dotted: "dotted", punteada: "dotted", puntos: "dotted",
};

export const connectorRouteAliases: Record<string, "straight" | "elbow" | "chamfer" | "curve" | "bracket"> = {
  straight: "straight", recto: "straight", recta: "straight", directo: "straight",
  elbow: "elbow", codo: "elbow", codo90: "elbow", "90": "elbow", ortogonal: "elbow",
  chamfer: "chamfer", chaflan: "chamfer", bisel: "chamfer", codo45: "chamfer", "45": "chamfer",
  curve: "curve", curva: "curve", suave: "curve", bezier: "curve", arco: "curve", spline: "curve",
  bracket: "bracket", grapa: "bracket", retorno: "bracket", u: "bracket", uturn: "bracket", lazo: "bracket",
};

export const qrDotStyleAliases: Record<string, "square" | "rounded" | "dots"> = {
  square: "square", cuadrado: "square", cuadrados: "square", clasico: "square",
  rounded: "rounded", redondeado: "rounded", redondeados: "rounded", suave: "rounded",
  dots: "dots", punto: "dots", puntos: "dots", circular: "dots", circulos: "dots",
};

export const qrLogoShapeAliases: Record<string, "rounded" | "circle"> = {
  rounded: "rounded", cuadrado: "rounded", redondeado: "rounded", redondeada: "rounded",
  circle: "circle", circulo: "circle", circular: "circle", redondo: "circle", redonda: "circle",
};

export const qrLogoFitAliases: Record<string, "contain" | "cover"> = {
  contain: "contain", ajustar: "contain", contener: "contain", completo: "contain", entero: "contain",
  cover: "cover", llenar: "cover", cubrir: "cover", recortar: "cover", rellenar: "cover",
};

export const chartOrientationAliases: Record<string, "vertical" | "horizontal"> = {
  vertical: "vertical", columnas: "vertical", columna: "vertical", v: "vertical",
  horizontal: "horizontal", ranking: "horizontal", barras: "horizontal", h: "horizontal",
};

export const tapePatternAliases: Record<string, "stripes" | "polka" | "grain"> = {
  stripes: "stripes", rayas: "stripes", rayado: "stripes", diagonal: "stripes", diagonales: "stripes",
  polka: "polka", lunares: "polka", puntos: "polka", puntitos: "polka", dots: "polka",
  grain: "grain", fibra: "grain", papel: "grain", grano: "grain", paper: "grain",
};

export const textRingShapeAliases: Record<string, "circle" | "ellipse"> = {
  circle: "circle", circulo: "circle", circular: "circle", redondo: "circle",
  ellipse: "ellipse", elipse: "ellipse", eliptico: "ellipse", ovalo: "ellipse", ovalado: "ellipse", oval: "ellipse",
};

export const photoFilterAliases: Record<string, string> = {
  risografia: "risograph", riso: "risograph", semitono: "risograph", halftone: "risograph",
  duotono: "duotone", byn: "bw", blanco: "bw", calido: "warm", frio: "cool", contraste: "contrast",
  pelicula: "warmFilm", "pelicula calida": "warmFilm", peliculacalida: "warmFilm", warmfilm: "warmFilm", analogico: "warmFilm",
  instantanea: "pastelInstant", "instantanea suave": "pastelInstant", pastel: "pastelInstant", pastelinstant: "pastelInstant", polaroid: "pastelInstant",
  mate: "editorialMatte", editorial: "editorialMatte", "mate editorial": "editorialMatte", editorialmatte: "editorialMatte", zine: "editorialMatte",
};

/** Claves válidas de `layer.design` que el normalizador mueve desde `set` hacia `set.design`. */
export const designKeys = new Set([
  "endColor", "gradientFill", "badgeBorderWidth", "badgeBorderColor", "badgeBorderEndColor", "badgeBorderDash", "lineDash",
  "progress", "segments", "trackColor", "photoWindowColor", "tapePattern", "filmLabel", "qrDotStyle", "qrLogoAssetId", "qrLogoSize", "qrLogoShape", "qrLogoFit", "middleColor", "symbolColor", "textOutlineColor",
  "angle", "density", "stroke", "balance", "tracking", "leading", "textCurve", "textRingUprightBottom", "textRingShape", "textRingRepeat", "verticalAlign", "decorative", "textBalance", "padding",
  "textOutlineWidth", "textHollow", "textHighlightColor", "textHighlightOpacity",
  "textShadowOpacity", "textShadowColor", "textShadowOffsetX", "textShadowOffsetY", "textExtrude", "shapeShadowColor", "shadowStyle", "frameCut", "cornerRadius", "reflectionOpacity", "reflectionHeight",
  "photoOverlayColor", "photoOverlayOpacity", "photoFilter", "photoFilterIntensity",
  "photoBrightness", "photoContrast", "photoSaturation",
  "photoFadeSide", "photoFadeAmount", "photoVignette", "photoKeepZones", "photoStickerWidth", "photoStickerColor",
  "photoShadowOpacity", "photoShadowColor", "photoShadowBlur", "photoShadowOffsetX", "photoShadowOffsetY",
  "blur", "backdropBlur",
  "chartValues", "chartSeries", "chartColors", "chartLabels", "chartValueLabels", "chartShowValues", "chartShowGrid", "chartShowGridLabels", "chartLabelColor", "chartLegendColor", "chartFontSize", "chartFormat", "chartScale", "chartMin", "chartMax", "chartTickStep", "chartValueMode", "chartDecimals", "chartCompact", "chartPrefix", "chartSuffix", "chartRefValue", "chartRefLabel", "chartRefColor", "chartShowArea", "chartShowDots", "chartSmooth", "chartShowPeaks", "chartOrientation", "chartCenterText", "chartCenterSubtext", "patternFill", "chartHighlightIndex", "chartShowLegend", "stackedRows", "chartCallouts", "timelineLayout", "timelineNumbered", "tableData",
  "accentBarSide", "accentBarWidth", "accentBarColor", "accentBarEndColor",
  "bubbleTailSide", "bubbleTailOffset",
  "arcStart", "arcSweep", "arcThickness", "arcArrowheads", "flip", "flipY",
]);

export const endColorAliases = new Set([
  "colorb", "color2", "secondarycolor", "secondary", "endcolor", "gradientend", "colorend", "tocolor", "stop2",
]);
export const middleColorAliases = new Set(["colorc", "color3", "tertiarycolor", "middlecolor"]);
/** El relleno sólido y el primer color de un degradado se guardan en `color`. */
export const startColorAliases = new Set(["colora", "color1", "primarycolor", "startcolor", "fill"]);
