import { bubbleContentRatios } from "./bubbleGeometry";

// Porcentajes reales de área útil derivados de la geometría para no escribir cifras fijas a mano.
const thoughtRatios = bubbleContentRatios("thoughtBubble");
const shoutRatios = bubbleContentRatios("shoutBubble");

// Estas notas explican lo que el dibujo no deja ver: hacia dónde apunta, si el texto va aparte y cuánto espacio interior útil ofrece.
// La primera oración resume el dato esencial para `compacto: true`; las siguientes amplían detalles en `recurso` y modo completo.
export const shapeNotes: Record<string, string> = {
  arrow: "Derecha. Para girar sobre su centro sin desplazar la caja usa pivot: 'center' en add/edit o la operación rotate (defecto center).",
  connector: "Conector (connect). 0..1; thickness (px, no strokeWidth), route, curve, cornerRadius (0..60 px en elbow/chamfer), dash, outlineWidth, target; text opcional con pastilla automática (fontSize y design.trackColor opcionales).",
  curvedArrow: "Derecha. Para girar sobre su centro sin desplazar la caja usa pivot: 'center' en add/edit o la operación rotate (defecto center).",
  chevrons: "Derecha. Para girar sobre su centro sin desplazar la caja usa pivot: 'center' en add/edit o la operación rotate (defecto center).",
  ribbon: "Texto aparte.",
  seal: "Texto aparte.",
  priceTag: "Texto aparte.",
  ticket: "main/stub. Boleto con muescas laterales y perforación vertical configurable (~74 %) mediante design.lineDash (solid, dashed defecto o dotted), design.stroke (1..300 %) y design.symbolColor (color de perforación); usa anchor con zone y el texto va en otra capa.",
  speechBubble: "Globo editable (texto aparte; no acepta cornerRadius). Ajusta la cola con design.bubbleTailSide (bottom, top, left, right, none) y design.bubbleTailOffset (15 a 85 %), y agrega borde cómic con design.badgeBorderWidth y design.badgeBorderColor. Usa anchor con place inside o consulta contentBox al medir para centrar el texto en el cuerpo sin la cola.",
  thoughtBubble: `Nube (área interior útil ~${thoughtRatios.widthPercent} % × ${thoughtRatios.heightWithTailPercent}–${thoughtRatios.heightWithoutTailPercent} %; texto aparte, sin cornerRadius). Acepta design.bubbleTailSide, design.bubbleTailOffset y borde opcional con design.badgeBorderWidth. Al anclar con place inside o leer contentBox se ignora la cola.`,
  shoutBubble: `Grito (área interior útil ~${shoutRatios.widthPercent} % × ${shoutRatios.heightWithTailPercent}–${shoutRatios.heightWithoutTailPercent} %; texto aparte, sin cornerRadius). Acepta design.bubbleTailSide, design.bubbleTailOffset y borde opcional con design.badgeBorderWidth. Al anclar con place inside o leer contentBox se respetan los picos interiores.`,
  spotlight: "Halo. Usa color, opacity y design.balance (10 a 90) para iluminar detrás de un producto.",
  speedLines: "Rayos. Usa color, opacity, blend, design.density (3 a 60 rayos), design.balance (10 a 90 % de claro central) y design.angle (0 a 360°).",
  patHalftone: "Semitono cómic (ink, angle). Usa ink, opacity, blend, design.density (3 a 60), design.stroke (1 a 300 %) y design.angle (0° derecha, 90° abajo, 180° izquierda, 270° arriba).",
  frame: "Marco hueco. Ajusta trazo con design.stroke (1 a 300, base 100).",
  ovalFrame: "Marco ovalado. Ajusta trazo con design.stroke (1 a 300, base 100).",
  photoCorners: "Escuadras. Ajusta trazo con design.stroke (1 a 300, base 100).",
  polaroidFrame: "Polaroid (window/caption). Ventana transparente arriba y franja ancha abajo para pie o fecha.",
  arrowThin: "Derecha. Flecha fina ideal para señalizar detalles en carteles e invitaciones.",
  divider: "Separador con rombo (simple: ruleLine). Separador ornamental con rombo central y nodos en los extremos.",
  ruleLine: "Horizontal o vertical; stroke en porcentaje (no píxeles). 100 % = 25 % del lado corto (mín. 2 px, tope el lado corto) y design.lineDash acepta solid, dashed o dotted.",
  dimensionLine: "Cota (text opc.). Horizontal o vertical; topes y flechas en color, medida en ink.",
  megaphoneIcon: "Derecha; texto aparte.",
  cometIcon: "Cae abajo a la izquierda. Usa design.flip o rotation con pivot center para cambiar su dirección.",
  progressBar: "Progreso. Usa color (y opcionalmente design.gradientFill + design.endColor) para el relleno activo, design.progress (0 a 100 %) para el avance, design.segments (1 a 12, defecto 1 continua) para dividirla en bloques estilo historias, design.trackColor para la pista de fondo y design.frameCut (0 a 50 %, defecto 50 %) para redondear esquinas.",
  ratingStars: "Estrellas. Calificación paramétrica con medias estrellas: usa color (o degradado) para llenas, design.trackColor para vacías, design.segments (1..12, defecto 5) y design.progress (0..100 %, defecto 90 % = 4.5/5).",
  barChart: "Barras (chartValues). Usa design.chartValues (2 a 12 números >= 0), design.chartOrientation (vertical defecto o horizontal para rankings), design.chartShowGrid (true para líneas guía discretas al 25/50/75/100 %), design.chartShowGridLabels (true para mostrar números de escala junto a las guías), design.patternFill (true para rayado diagonal estilo póster en la barra destacada o toda la serie), color (o design.gradientFill + design.endColor), design.chartColors (1..12 hex por barra), design.chartLabels (1..12 etiquetas cortas), design.chartValueLabels (1..12 textos de valor opcionales, ej. '2 meses'), design.chartShowValues (true para mostrar cifras), design.chartFormat (number, percent o currency), design.chartDecimals (0..2 opcional), design.chartPrefix/chartSuffix (hasta 8 caracteres, ej. '+' y ' °C'), design.chartRefValue/chartRefLabel/chartRefColor (línea de umbral opcional), design.chartFontSize (8..64 px opcional), design.chartLabelColor, design.chartHighlightIndex (0..11), design.trackColor (pistas y base), design.frameCut (0..50 %) y borde opcional.",
  sparkline: "Tendencia (chartValues). Usa design.chartValues (2 a 12 números >= 0), design.chartXValues (opcional: igual longitud, estrictamente crecientes para eje X proporcional), color (o design.gradientFill + design.endColor), design.chartColors (1..12 hex por nodo), design.chartLabels (1..12 etiquetas), design.chartValueLabels (1..12 textos de valor opcionales), design.chartShowValues (true), design.chartShowPeaks (true para destacar máximo y mínimo con pastillas), design.chartFormat (number, percent o currency), design.chartPercentSpace (true para '40 %'), design.chartDecimals (0..2 opcional), design.chartPrefix/chartSuffix (hasta 8 caracteres, ej. '+' y ' °C'), design.chartRefValue/chartRefLabel/chartRefColor (línea horizontal de umbral opcional), design.chartFontSize (8..64 px opcional), design.chartLabelColor, design.chartShowArea (true), design.chartShowDots (true), design.chartSmooth (true), design.chartHighlightIndex (0..11), design.stroke (1..300 %) y design.trackColor (guías).",
  donutChart: "Dona (chartValues). Usa design.chartValues (2 a 12 números >= 0), color (o design.gradientFill + design.endColor), design.chartColors (1..12 hex por sector), design.chartLabels (1..12 etiquetas radiales), design.chartShowValues (true para porcentajes exactos que siempre suman 100 %), design.chartShowLegend (true para leyenda horizontal adaptativa debajo del anillo), design.chartPercentSpace (true para '40 %'), design.chartCenterText/chartCenterSubtext (dato central opcional dentro del anillo), design.chartFontSize (8..64 px opcional), design.chartLabelColor, design.chartLegendColor (color independiente de la leyenda exterior), design.chartHighlightIndex (0..11, destaca y separa un sector), design.arcThickness (8..80 %, grosor del anillo), design.angle (0..360° de inicio) y design.trackColor (pista y escalones).",
  stackedBar: "Apilada 100 % (chartValues). Usa design.chartValues, chartOrientation, chartColors, chartLabels, chartShowValues, chartPercentSpace, chartFontSize, chartLabelColor, chartLegendColor (color independiente de la leyenda exterior; el % interior usa contraste automático), chartHighlightIndex y frameCut.",
  pictogramChart: "Pictograma (chartValues, density). Usa design.chartValues, density (4..50), pictogramShape (person, circle, square, star), color, trackColor, chartColors, chartLabels, chartShowValues, chartPercentSpace y chartLegendColor (color independiente de la leyenda exterior).",
  timeline: "Timeline (timelineItems). Usa design.timelineItems (2..6), timelineOrientation (horizontal/vertical), timelineLayout (single/alternate en horizontal), timelineNumbered (true para nodos numerados 1, 2, 3… con contraste automático), trackColor, chartLabelColor y chartFontSize; emite TIMELINE_TIGHT.",
  table: "Tabla editable (tableData). Usa design.tableData ({ headers: 2..8, rows: 1..12, columnWidths?, columnAligns?, columnBold?, columnFonts?, badges?: [{ match, color, ink? }], zebra?, headerInk?, highlightColumn?, highlightRow? }), font de la capa (defecto Arial; fíjalo a una fuente de palette.fonts para evitar PALETTE_FONT), color (encabezado), endColor (fondo filas), trackColor (líneas), chartLabelColor (texto), chartFontSize y cornerRadius (px); emite TABLE_TIGHT (incluye celdas truncadas con truncatedCells).",
  blobWave: "Nube (contentBox). Para franja inferior de borde a borde, extiéndela o combínala con backgroundSplit.",
  handArrow: "Derecha. Flecha curva hecha a mano; usa design.flip, design.flipY o rotation con pivot center para cambiar de dirección.",
  handCircle: "Hueco (contentBox). Círculo editorial hecho a mano para encerrar una palabra, precio o dato.",
  handBracket: "Izquierda. Llave editorial vertical «{» hecha a mano; usa design.flip: true para invertirla a «}».",
  arch: "Arco (contentBox). Semicírculo superior y base plana; admite degradado, borde, backdropBlur y clipTo.",
  qrCode: "QR (text, color, trackColor). ISO/IEC 18004 (M hasta 213 B; H hasta 119 B automático con design.qrLogoAssetId). Acepta design.qrDotStyle (square, rounded, dots), design.qrLogoShape (rounded, circle), design.qrLogoFit (contain, cover), design.qrLogoSize (12..28 %, seguro <= 24 %), design.frameCut (0..30 %) y borde/sombra.",
};

export const arcNote = "Arco (360° = anillo).";
export const ringNote = "Anillo (grosor % radio).";
