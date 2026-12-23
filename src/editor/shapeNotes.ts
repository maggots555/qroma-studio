import { bubbleContentRatios } from "./bubbleGeometry";

// Porcentajes reales de área útil derivados de la geometría para no escribir cifras fijas a mano.
const thoughtRatios = bubbleContentRatios("thoughtBubble");
const shoutRatios = bubbleContentRatios("shoutBubble");

// Estas notas explican lo que el dibujo no deja ver: hacia dónde apunta, si el texto va aparte y cuánto espacio interior útil ofrece.
// La primera oración resume el dato esencial para `compacto: true`; las siguientes amplían detalles en `recurso` y modo completo.
export const shapeNotes: Record<string, string> = {
  arrow: "Apunta a la derecha. Para girar sobre su centro sin desplazar la caja usa pivot: 'center' en add/edit o la operación rotate (defecto center).",
  connector: "Conector vía connect. En set.connector, start y end son proporciones de 0 a 1 dentro de su caja; acepta route (straight, elbow a 90° en bend, chamfer a 45° o curve Bézier suave), bend (0.1 a 0.9), curve (-1 a 1), dash y outlineWidth.",
  curvedArrow: "Derecha. Para girar sobre su centro sin desplazar la caja usa pivot: 'center' en add/edit o la operación rotate (defecto center).",
  chevrons: "Derecha. Para girar sobre su centro sin desplazar la caja usa pivot: 'center' en add/edit o la operación rotate (defecto center).",
  ribbon: "Solo dibujo. El texto va en otra capa.",
  seal: "Solo dibujo. El texto va en otra capa.",
  priceTag: "Solo dibujo. El texto va en otra capa.",
  ticket: "Zonas main y stub. Boleto con muescas laterales y perforaciones verticales (~74 %); usa anchor con zone y el texto va en otra capa.",
  speechBubble: "Globo de diálogo editable (el texto va en otra capa). Ajusta la cola con design.bubbleTailSide (bottom, top, left, right, none) y design.bubbleTailOffset (15 a 85 %), y agrega borde cómic con design.badgeBorderWidth y design.badgeBorderColor. Usa anchor con place inside o consulta contentBox al medir para centrar el texto en el cuerpo sin la cola.",
  thoughtBubble: `Nube (área interior útil ~${thoughtRatios.widthPercent} % × ${thoughtRatios.heightWithTailPercent}–${thoughtRatios.heightWithoutTailPercent} %; texto aparte). Acepta design.bubbleTailSide, design.bubbleTailOffset y borde opcional con design.badgeBorderWidth. Al anclar con place inside o leer contentBox se ignora la cola.`,
  shoutBubble: `Grito (área interior útil ~${shoutRatios.widthPercent} % × ${shoutRatios.heightWithTailPercent}–${shoutRatios.heightWithoutTailPercent} %; texto aparte). Acepta design.bubbleTailSide, design.bubbleTailOffset y borde opcional con design.badgeBorderWidth. Al anclar con place inside o leer contentBox se respetan los picos interiores.`,
  spotlight: "Halo radial suave. Usa color, opacity y design.balance (10 a 90) para iluminar detrás de un producto.",
  speedLines: "Rayos radiales. Usa color, opacity, blend, design.density (3 a 60 rayos), design.balance (10 a 90 % de claro central) y design.angle (0 a 360°).",
  patHalftone: "Trama de semitono cómic (puntos en degradado). Usa ink, opacity, blend, design.density (3 a 60), design.stroke (1 a 300 %) y design.angle (0° derecha, 90° abajo, 180° izquierda, 270° arriba).",
  frame: "Marco hueco. Ajusta el trazo con design.stroke (1 a 300, base 100).",
  ovalFrame: "Marco ovalado. Ajusta el trazo con design.stroke (1 a 300, base 100).",
  photoCorners: "Escuadras de encuadre. Ajusta el trazo con design.stroke (1 a 300, base 100).",
  polaroidFrame: "Marco polaroid con zonas window y caption (anchor zone). Ventana transparente arriba y franja ancha abajo para pie o fecha.",
  arrowThin: "Derecha. Flecha fina ideal para señalizar detalles en carteles e invitaciones.",
  divider: "Separador con rombo (simple: ruleLine). Separador ornamental con rombo central y nodos en los extremos.",
  ruleLine: "Horizontal o vertical; stroke en porcentaje (no píxeles). 100 % = 25 % del lado corto (mín. 2 px, tope el lado corto) y design.lineDash acepta solid, dashed o dotted.",
  megaphoneIcon: "Derecha; texto aparte. Es solo el icono.",
  cometIcon: "Cae abajo a la izquierda. Usa design.flip o rotation con pivot center para cambiar su dirección.",
  progressBar: "Barra de progreso. Usa color (y opcionalmente design.gradientFill + design.endColor) para el relleno activo, design.progress (0 a 100 %) para el avance, design.segments (1 a 12, defecto 1 continua) para dividirla en bloques estilo historias, design.trackColor para la pista de fondo y design.frameCut (0 a 50 %, defecto 50 %) para redondear esquinas.",
  ratingStars: "Estrellas. Calificación paramétrica con medias estrellas: usa color (o degradado) para llenas, design.trackColor para vacías, design.segments (1..12, defecto 5) y design.progress (0..100 %, defecto 90 % = 4.5/5).",
  barChart: "Barras con datos reales. Usa design.chartValues (2 a 12 números >= 0), color (o design.gradientFill + design.endColor), design.chartColors (1..12 hex por barra), design.chartLabels (1..12 etiquetas cortas), design.chartShowValues (true para mostrar cifras), design.chartLabelColor, design.chartHighlightIndex (0..11), design.trackColor (pistas y base), design.frameCut (0..50 %) y borde opcional.",
  sparkline: "Tendencia con datos reales. Usa design.chartValues (2 a 12 números >= 0), color (o design.gradientFill + design.endColor), design.chartColors (1..12 hex por nodo), design.chartLabels (1..12 etiquetas), design.chartShowValues (true), design.chartLabelColor, design.chartShowArea (true), design.chartShowDots (true), design.chartSmooth (true), design.chartHighlightIndex (0..11), design.stroke (1..300 %) y design.trackColor (guías).",
  donutChart: "Dona con datos reales. Usa design.chartValues (2 a 12 números >= 0), color (o design.gradientFill + design.endColor), design.chartColors (1..12 hex por sector), design.chartLabels (1..12 etiquetas radiales), design.chartShowValues (true para porcentajes), design.chartLabelColor, design.chartHighlightIndex (0..11, destaca y separa un sector), design.arcThickness (8..80 %, grosor del anillo), design.angle (0..360° de inicio) y design.trackColor (pista y escalones).",
  blobWave: "Nube lobulada (contentBox al centro). Para franja inferior de borde a borde, extiéndela o combínala con backgroundSplit.",
  handArrow: "Derecha. Flecha curva hecha a mano; usa design.flip, design.flipY o rotation con pivot center para cambiar de dirección.",
  handCircle: "Hueco (contentBox). Círculo editorial hecho a mano para encerrar una palabra, precio o dato.",
  handBracket: "Izquierda. Llave editorial vertical «{» hecha a mano; usa design.flip: true para invertirla a «}».",
};

export const arcNote = "Arco horario. Una apertura de 360° dibuja un anillo cerrado.";
export const ringNote = "Anillo hueco. Su grosor se mide como porcentaje del radio.";
