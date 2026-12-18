import { bubbleContentRatios } from "./bubbleGeometry";

// Porcentajes reales de área útil derivados de la geometría para no escribir cifras fijas a mano.
const thoughtRatios = bubbleContentRatios("thoughtBubble");
const shoutRatios = bubbleContentRatios("shoutBubble");

// Estas notas explican lo que el dibujo no deja ver: hacia dónde apunta, si el texto va aparte y cuánto espacio interior útil ofrece.
// La primera oración resume el dato esencial para `compacto: true`; las siguientes amplían detalles en `recurso` y modo completo.
export const shapeNotes: Record<string, string> = {
  arrow: "Apunta a la derecha. Para girar sobre su centro sin desplazar la caja usa pivot: 'center' en add/edit o la operación rotate (defecto center).",
  connector: "Conector con extremos libres o fijos vía connect. En set.connector, start y end son proporciones de 0 a 1 dentro de su caja; acepta route (straight, elbow a 90° en bend, chamfer a 45° o curve Bézier suave), bend (0.1 a 0.9), curve (-1 a 1), dash y outlineWidth.",
  curvedArrow: "Apunta a la derecha. Para girar sobre su centro sin desplazar la caja usa pivot: 'center' en add/edit o la operación rotate (defecto center).",
  chevrons: "Apunta a la derecha. Para girar sobre su centro sin desplazar la caja usa pivot: 'center' en add/edit o la operación rotate (defecto center).",
  ribbon: "Solo dibujo; texto aparte.",
  seal: "Solo dibujo; texto aparte.",
  priceTag: "Solo dibujo; texto aparte.",
  speechBubble: "Globo de diálogo editable (el texto va en otra capa). Ajusta la cola con design.bubbleTailSide (bottom, top, left, right, none) y design.bubbleTailOffset (15 a 85 %), y agrega borde cómic con design.badgeBorderWidth y design.badgeBorderColor. Usa anchor con place inside o consulta contentBox al medir para centrar el texto en el cuerpo sin la cola.",
  thoughtBubble: `Globo en nube (área interior útil ~${thoughtRatios.widthPercent} % × ${thoughtRatios.heightWithTailPercent}–${thoughtRatios.heightWithoutTailPercent} %; texto aparte). Acepta design.bubbleTailSide, design.bubbleTailOffset y borde opcional con design.badgeBorderWidth. Al anclar con place inside o leer contentBox se ignora la cola.`,
  shoutBubble: `Globo de grito (área interior útil ~${shoutRatios.widthPercent} % × ${shoutRatios.heightWithTailPercent}–${shoutRatios.heightWithoutTailPercent} %; texto aparte). Acepta design.bubbleTailSide, design.bubbleTailOffset y borde opcional con design.badgeBorderWidth. Al anclar con place inside o leer contentBox se respetan los picos interiores.`,
  spotlight: "Halo radial suave hacia los bordes. Usa color, opacity y design.balance (10 a 90) para iluminar detrás de un producto.",
  speedLines: "Rayos radiales estilo cómic alrededor del centro. Usa color, opacity, blend, design.density (3 a 60 rayos), design.balance (10 a 90 % de claro central) y design.angle (0 a 360°).",
  patHalftone: "Trama de semitono cómic (puntos en degradado). Usa ink, opacity, blend, design.density (3 a 60), design.stroke (1 a 300 %) y design.angle (0° derecha, 90° abajo, 180° izquierda, 270° arriba).",
  frame: "Marco rectangular hueco con grosor uniforme. Ajusta el trazo con design.stroke (1 a 300, base 100).",
  ovalFrame: "Marco ovalado hueco con grosor uniforme. Ajusta el trazo con design.stroke (1 a 300, base 100).",
  photoCorners: "Cuatro escuadras de encuadre con grosor uniforme. Ajusta el trazo con design.stroke (1 a 300, base 100).",
  polaroidFrame: "Marco polaroid con ventana arriba y franja para pie.",
  arrowThin: "Flecha fina que apunta a la derecha. Ideal para señalizar detalles en carteles e invitaciones.",
  divider: "Separador ornamental con rombo (para línea simple usa ruleLine).",
  ruleLine: "Línea horizontal o vertical; design.stroke es porcentaje (1–300 %, no píxeles). 100 % = 25 % del lado corto (mín. 2 px, tope el lado corto) y design.lineDash acepta solid, dashed o dotted.",
  megaphoneIcon: "Apunta a la derecha; el texto va aparte.",
  cometIcon: "Cae hacia abajo a la izquierda. Usa design.flip o rotation con pivot center para cambiar su dirección.",
  progressBar: "Barra de progreso paramétrica. Usa color (y opcionalmente design.gradientFill + design.endColor) para el relleno activo, design.progress (0 a 100 %) para el avance, design.segments (1 a 12, defecto 1 continua) para dividirla en bloques estilo historias, design.trackColor para la pista de fondo y design.frameCut (0 a 50 %, defecto 50 %) para redondear esquinas.",
};

export const arcNote = "Arco horario desde arriba. Una apertura de 360° dibuja un anillo cerrado.";
export const ringNote = "Anillo cerrado con centro transparente. Su grosor se mide como porcentaje del radio.";
