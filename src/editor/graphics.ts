import { arcPath, arcStyles } from "./arcGeometry";
import { bubblePath } from "./bubbleGeometry";
import { collageGraphics, collageGraphicStyles } from "./collageGraphics";
import { editorialGraphics, editorialGraphicStyles } from "./editorialGraphics";
import { generalGraphicGroups, generalGraphics, generalGraphicStyles } from "./generalGraphics";
import { handDrawnGraphics, handDrawnGraphicStyles } from "./handDrawnGraphics";
import { infographicGraphicGroups, infographicGraphics, infographicGraphicStyles } from "./infographicGraphics";
import { reactionGraphicGroups, reactionGraphics, reactionGraphicStyles } from "./reactionGraphics";
import { speedLinesPath } from "./speedLinesGeometry";

/** Claves que se guardan en las plantillas, en el orden en que aparecen en la galería. */
export const graphicStyles = [
  "plain", "arrow", "connector", "curvedArrow", "chevrons", "ribbon", "seal", "priceTag",
  "ticket", "speechBubble", "thoughtBubble", "shoutBubble", "sparkle", "frame", "ovalFrame", "photoCorners",
  "underline", "marker", "dryBrush", "doubleStroke", "waveStroke",
  "chalk", "inkSwipe", "paintRoller", "circle", "spotlight", "speedLines", ...arcStyles, "diamond", "divider", "ruleLine", "dimensionLine", "shield",
  "laptopIcon", "monitorIcon", "towerIcon", "keyboardIcon", "mouseIcon", "ssdIcon", "routerIcon",
  "highlighter", "paintSwipe", "offsetStroke", "ramIcon", "usbIcon", "batteryIcon",
  "packageIcon", "shippingIcon", "wrenchIcon", "clockIcon", "pinIcon", "receiptIcon", "checkSeal", "serviceChat", "qrCode",
  "steppedAccentLine",
  ...generalGraphicStyles,
  ...editorialGraphicStyles,
  ...collageGraphicStyles,
  ...handDrawnGraphicStyles,
  ...reactionGraphicStyles,
  ...infographicGraphicStyles,
] as const;
export type GraphicStyle = (typeof graphicStyles)[number];

// Orden compartido por la galería y el selector de formas del inspector.
export const graphicGroups = [
  "Gráficos", ...generalGraphicGroups, ...reactionGraphicGroups, ...infographicGraphicGroups, "Tramas", "Tecnología", "Equipos", "Venta y servicio", "Pinceladas",
] as const;

/** Cada recurso tiene un nombre visible, una categoría y un contorno SVG dibujado en su propia caja de ancho y alto. */
type Graphic = {
  name: string;
  group: Exclude<(typeof graphicGroups)[number], "Tecnología" | "Tramas">;
  width: number;
  height: number;
  path: string;
};

// El lienzo y las miniaturas comparten el contorno para que se vea lo que se elige.
export const graphics: Record<GraphicStyle, Graphic> = {
  plain: {
    name: "Rectángulo", group: "Gráficos", width: 100, height: 54,
    path: "M0 0H100V54H0Z",
  },
  arrow: {
    name: "Flecha", group: "Gráficos", width: 120, height: 48,
    path: "M0 16H80V0L120 24L80 48V32H0Z",
  },
  connector: {
    name: "Conector", group: "Gráficos", width: 120, height: 26,
    // La galería muestra el trazo inicial con flecha. En el lienzo se calcula con los dos extremos guardados.
    path: "M0 11H100V3L120 13L100 23V15H0Z",
  },
  curvedArrow: {
    name: "Flecha curva", group: "Gráficos", width: 116, height: 65,
    path: "M0 62Q28 12 81 16L78 0L116 22L85 49L83 33Q39 26 4 65Z",
  },
  chevrons: {
    name: "Doble flecha", group: "Gráficos", width: 96, height: 54,
    path: "M0 0H22L49 27L22 54H0L27 27Z M47 0H69L96 27L69 54H47L74 27Z",
  },
  ribbon: {
    name: "Cinta", group: "Gráficos", width: 132, height: 42,
    path: "M0 0Q66 8 132 0L122 20L132 35Q66 49 0 35L10 20Z",
  },
  seal: {
    name: "Sello de oferta", group: "Gráficos", width: 100, height: 100,
    path: "M50 0L58 9L69 4L73 15L85 15L85 27L96 31L91 42L100 50L91 58L96 69L85 73L85 85L73 85L69 96L58 91L50 100L42 91L31 96L27 85L15 85L15 73L4 69L9 58L0 50L9 42L4 31L15 27L15 15L27 15L31 4L42 9Z",
  },
  frame: {
    name: "Marco para foto", group: "Gráficos", width: 100, height: 80,
    // El segundo rectángulo se recorre en sentido contrario para dejar ver la foto a través del centro.
    path: "M0 0H100V80H0Z M5 5V75H95V5Z",
  },
  priceTag: {
    name: "Etiqueta de precio", group: "Gráficos", width: 120, height: 58,
    path: "M0 29L27 0H115Q120 0 120 5V53Q120 58 115 58H27Z M20 29A5 5 0 1 0 30 29A5 5 0 1 0 20 29Z",
  },
  ticket: {
    name: "Cupón", group: "Gráficos", width: 120, height: 62,
    path: "M4 0H116Q120 0 120 4V21C106 21 106 41 120 41V58Q120 62 116 62H4Q0 62 0 58V41C14 41 14 21 0 21V4Q0 0 4 0Z M88 6V14H90V6Z M88 20V28H90V20Z M88 34V42H90V34Z M88 48V56H90V48Z",
  },
  speechBubble: {
    name: "Globo de diálogo", group: "Gráficos", width: 108, height: 80,
    // Getter diferido: evita evaluar bubblePath durante el ciclo de importación con layerLayout/shapeShadow.
    get path() { return bubblePath("speechBubble", 108, 80); },
  },
  thoughtBubble: {
    name: "Globo de pensamiento", group: "Gráficos", width: 108, height: 86,
    get path() { return bubblePath("thoughtBubble", 108, 86); },
  },
  shoutBubble: {
    name: "Globo de grito", group: "Gráficos", width: 112, height: 86,
    get path() { return bubblePath("shoutBubble", 112, 86); },
  },
  sparkle: {
    name: "Destellos", group: "Gráficos", width: 90, height: 74,
    path: "M32 0Q35 29 64 37Q35 41 32 74Q28 43 0 37Q28 31 32 0Z M75 0Q77 13 90 16Q77 19 75 33Q73 19 60 16Q73 14 75 0Z",
  },
  ovalFrame: {
    name: "Marco ovalado", group: "Gráficos", width: 110, height: 82,
    path: "M110 41A55 41 0 1 1 0 41A55 41 0 1 1 110 41Z M104 41A49 35 0 1 0 6 41A49 35 0 1 0 104 41Z",
  },
  photoCorners: {
    name: "Esquinas de foto", group: "Gráficos", width: 110, height: 84,
    path: "M0 0H27V5H5V24H0Z M110 0V24H105V5H83V0Z M110 84H83V79H105V60H110Z M0 84V60H5V79H27V84Z",
  },
  underline: {
    name: "Subrayado irregular", group: "Pinceladas", width: 140, height: 16,
    path: "M0 12Q44 0 101 1Q125 0 140 3Q113 4 93 8Q48 8 4 16Z",
  },
  marker: {
    name: "Franja de marcador", group: "Pinceladas", width: 140, height: 34,
    path: "M7 5L48 3L45 4L106 1L138 0L133 4L140 3L135 12L138 11L133 22L136 21L132 28L86 30L88 29L28 33L4 34L9 30L0 31L6 21L2 22L7 12L3 13Z",
  },
  dryBrush: {
    name: "Brocha seca", group: "Pinceladas", width: 140, height: 34,
    path: "M0 10L72 3L41 7L134 0L116 5L140 3L129 9L95 13L139 9L127 15L140 13L130 22L83 25L111 25L7 34L18 29L0 30L11 24L50 20L4 23L13 16L1 18L28 12Z M36 31L96 26L85 29Z",
  },
  doubleStroke: {
    name: "Subrayado doble", group: "Pinceladas", width: 140, height: 22,
    path: "M0 7Q62 -1 140 2L134 6Q72 4 3 12Z M10 17Q71 8 131 10L127 13Q68 13 13 22Z",
  },
  waveStroke: {
    name: "Trazo ondulado", group: "Pinceladas", width: 144, height: 22,
    path: "M0 8C8 -2 16 -2 24 8S40 18 48 8S64 -2 72 8S88 18 96 8S112 -2 120 8S136 18 144 8V14C136 24 128 24 120 14S104 4 96 14S80 24 72 14S56 4 48 14S32 24 24 14S8 4 0 14Z",
  },
  chalk: {
    name: "Trazo de gis", group: "Pinceladas", width: 140, height: 19,
    path: "M1 10L6 7L16 8L22 5L46 5L52 3L72 4L88 2L94 3L104 1L132 0L140 3L136 8L126 9L120 11L100 10L89 13L69 12L51 15L38 14L18 18L12 16L3 19L0 16Z M18 11V13L28 10Z M44 8V10L50 8Z M74 7V9L86 6Z M115 4V6L123 4Z",
  },
  inkSwipe: {
    name: "Pincel de tinta", group: "Pinceladas", width: 144, height: 40,
    path: "M0 31C22 38 46 14 76 5C108 -5 128 1 144 8C119 6 103 10 79 24C48 42 22 44 0 31Z",
  },
  paintRoller: {
    name: "Rodillo de pintura", group: "Pinceladas", width: 140, height: 55,
    path: "M3 4L138 0L140 34L136 36V46Q134 50 132 46V37L115 38V50Q112 60 109 51V39L90 40V43Q88 48 85 43V40L2 45L0 16L3 15Z",
  },
  circle: {
    name: "Círculo", group: "Gráficos", width: 80, height: 80,
    path: "M40 0A40 40 0 1 1 40 80A40 40 0 1 1 40 0Z",
  },
  // El halo radial se dibuja con degradado transparente en el lienzo; el círculo sirve como caja base.
  spotlight: {
    name: "Halo de luz", group: "Gráficos", width: 100, height: 100,
    path: "M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0Z",
  },
  // Líneas de velocidad radiales estilo cómic/manga; el lienzo recalcula el haz según density, balance y angle.
  speedLines: {
    name: "Líneas de velocidad", group: "Gráficos", width: 100, height: 100,
    path: speedLinesPath(100, 100),
  },
  // La galería muestra la geometría inicial de las mismas formas que se pueden ajustar en el lienzo.
  arc: {
    name: "Arco editable", group: "Gráficos", width: 100, height: 100,
    path: arcPath("arc"),
  },
  ring: {
    name: "Anillo editable", group: "Gráficos", width: 100, height: 100,
    path: arcPath("ring"),
  },
  diamond: {
    name: "Rombo", group: "Gráficos", width: 80, height: 80,
    path: "M40 0L80 40L40 80L0 40Z",
  },
  divider: {
    name: "Separador con nodos", group: "Gráficos", width: 120, height: 14,
    path: "M6 6H48V8H6Z M72 6H114V8H72Z M60 0L67 7L60 14L53 7Z M0 7a4 4 0 1 1 8 0a4 4 0 1 1-8 0Z M112 7a4 4 0 1 1 8 0a4 4 0 1 1-8 0Z",
  },
  ruleLine: {
    name: "Línea divisoria", group: "Gráficos", width: 160, height: 16,
    // En la galería muestra una regla horizontal limpia; el lienzo la dibuja en píxeles reales con grosor y trazo editables.
    path: "M0 6H160V10H0Z",
  },
  dimensionLine: {
    name: "Línea de cota", group: "Gráficos", width: 160, height: 32,
    // Topes verticales, doble flecha y trazo horizontal partido; el lienzo recalcula el hueco según el texto.
    path: "M2 4V28M158 4V28M2 16L14 11V21ZM158 16L146 11V21ZM10 16H150",
  },
  steppedAccentLine: {
    name: "Línea de acento escalonada", group: "Gráficos", width: 418, height: 18,
    // Contorno de cuatro píxeles con un escalón ascendente hacia el extremo derecho.
    path: "M0 14H256L270 0H418V4H272L258 18H0Z",
  },
  shield: {
    name: "Escudo de garantía", group: "Gráficos", width: 76, height: 84,
    path: "M38 0L76 16V43Q71 70 38 84Q5 70 0 43V16Z M18 40L32 56L60 29L55 24L32 46L23 35Z",
  },
  // Los equipos son contornos de un color. Los espacios interiores dejan ver el anuncio detrás.
  laptopIcon: {
    name: "Laptop", group: "Equipos", width: 100, height: 70,
    path: "M13 4H87Q91 4 91 9V55L100 62V67H0V62L9 55V9Q9 4 13 4Z M15 10V54H85V10Z M39 59V62H61V59Z",
  },
  monitorIcon: {
    name: "Monitor", group: "Equipos", width: 100, height: 78,
    path: "M5 0H95Q100 0 100 5V59H55V69H78V77H22V69H45V59H0V5Q0 0 5 0Z M6 6V51H94V6Z",
  },
  towerIcon: {
    name: "Torre de PC", group: "Equipos", width: 62, height: 100,
    path: "M6 0H56Q62 0 62 6V91H56V100H47V91H15V100H6V91H0V6Q0 0 6 0Z M9 9V28H53V9Z M13 40V45H48V40Z M13 53V58H48V53Z M13 66V71H48V66Z",
  },
  keyboardIcon: {
    name: "Teclado", group: "Equipos", width: 120, height: 54,
    path: "M8 0H112Q120 0 120 8V46Q120 54 112 54H8Q0 54 0 46V8Q0 0 8 0Z M10 11V20H24V11Z M30 11V20H44V11Z M50 11V20H64V11Z M70 11V20H84V11Z M90 11V20H110V11Z M10 26V34H29V26Z M35 26V34H51V26Z M57 26V34H73V26Z M79 26V34H110V26Z M25 40V46H95V40Z",
  },
  mouseIcon: {
    name: "Mouse", group: "Equipos", width: 55, height: 88,
    path: "M27.5 0C45 0 55 15 55 36V55C55 76 44 88 27.5 88S0 76 0 55V36C0 15 10 0 27.5 0Z M24 7V33H31V7Z M6 37V41H49V37Z",
  },
  ssdIcon: {
    name: "SSD externo", group: "Equipos", width: 92, height: 54,
    path: "M10 0H82Q92 0 92 10V44Q92 54 82 54H10Q0 54 0 44V10Q0 0 10 0Z M12 12V17H80V12Z M12 22V27H74V22Z M12 32V37H68V32Z M68 43V47H81V43Z",
  },
  routerIcon: {
    name: "Router", group: "Equipos", width: 106, height: 68,
    path: "M10 6H17L26 34H80L89 6H96L89 34H100Q106 34 106 40V60Q106 66 100 66H6Q0 66 0 60V40Q0 34 6 34H17Z M10 47V52H18V47Z M24 47V52H32V47Z M38 47V52H46V47Z M64 46V54H96V46Z",
  },
  ramIcon: {
    name: "Memoria RAM", group: "Equipos", width: 120, height: 44,
    path: "M0 0H120V36H111V44H68V36H59V44H9V36H0Z M11 9V27H31V9Z M39 9V27H59V9Z M67 9V27H87V9Z M95 9V27H109V9Z",
  },
  usbIcon: {
    name: "Puerto USB-C", group: "Equipos", width: 104, height: 45,
    path: "M23 0H81A22.5 22.5 0 0 1 81 45H23A22.5 22.5 0 0 1 23 0Z M23 7A15.5 15.5 0 0 0 23 38H81A15.5 15.5 0 0 0 81 7Z M22 20H82V25H22Z",
  },
  batteryIcon: {
    name: "Batería", group: "Equipos", width: 104, height: 50,
    path: "M8 0H88Q96 0 96 8V15H104V35H96V42Q96 50 88 50H8Q0 50 0 42V8Q0 0 8 0Z M8 8V42H88V8Z M14 14H30V36H14Z M35 14H51V36H35Z M56 14H72V36H56Z",
  },
  // Los íconos de venta y servicio señalizan acciones o beneficios con un solo color editable.
  packageIcon: {
    name: "Paquete", group: "Venta y servicio", width: 82, height: 88,
    path: "M41 0L82 19V69L41 88L0 69V19Z M8 27V64L37 78V41Z M45 41V78L74 64V27Z M12 20L41 34L70 20L41 7Z M35 11L65 25L58 29L28 15Z",
  },
  shippingIcon: {
    name: "Envío", group: "Venta y servicio", width: 118, height: 70,
    path: "M19 0H78V16H98L118 36V60H105Q102 70 91 70Q80 70 77 60H54Q51 70 40 70Q29 70 26 60H19V48H2V42H25V35H5V29H25V22H0V16H19Z M85 23V38H108L95 23Z M34 60a6 6 0 1 0 12 0a6 6 0 1 0-12 0Z M85 60a6 6 0 1 0 12 0a6 6 0 1 0-12 0Z",
  },
  wrenchIcon: {
    name: "Llave de reparación", group: "Venta y servicio", width: 90, height: 90,
    path: "M55 4Q67-2 78 3L64 17L67 26L76 29L90 15Q93 35 76 46Q66 52 55 48L20 85Q12 94 4 86Q-4 78 4 70L41 34Q38 16 55 4Z M8 78a4 4 0 1 0 8 0a4 4 0 1 0-8 0Z",
  },
  clockIcon: {
    name: "Horario", group: "Venta y servicio", width: 88, height: 88,
    path: "M44 0A44 44 0 1 1 44 88A44 44 0 1 1 44 0Z M44 8A36 36 0 1 0 44 80A36 36 0 1 0 44 8Z M40 18H48V41L61 52L56 58L40 45Z",
  },
  pinIcon: {
    name: "Ubicación", group: "Venta y servicio", width: 70, height: 96,
    path: "M35 0C57 0 70 15 70 35C70 55 51 77 35 96C19 77 0 55 0 35C0 15 13 0 35 0Z M35 15A19 19 0 1 0 35 53A19 19 0 1 0 35 15Z",
  },
  receiptIcon: {
    name: "Comprobante", group: "Venta y servicio", width: 68, height: 90,
    path: "M0 0H68V90L59 82L51 90L42 82L34 90L25 82L17 90L8 82L0 90Z M12 15V23H56V15Z M12 33V40H56V33Z M12 50V57H56V50Z M12 67V74H36V67Z",
  },
  checkSeal: {
    name: "Servicio verificado", group: "Venta y servicio", width: 90, height: 90,
    path: "M45 0L55 7L69 6L76 18L88 25L86 39L90 45L86 53L88 66L76 73L69 84L55 83L45 90L35 83L21 84L14 73L2 66L4 53L0 45L4 39L2 25L14 18L21 6L35 7Z M20 46L35 62L68 31L62 25L35 50L26 40Z",
  },
  serviceChat: {
    name: "Soporte por chat", group: "Venta y servicio", width: 94, height: 74,
    path: "M12 0H82Q94 0 94 12V46Q94 58 82 58H34L12 74V58Q0 58 0 46V12Q0 0 12 0Z M18 25V33H30V25Z M41 25V33H53V25Z M64 25V33H76V25Z",
  },
  qrCode: {
    name: "Código QR", group: "Venta y servicio", width: 100, height: 100,
    // Vista previa representativa para la galería: tres patrones de búsqueda y módulos centrales; el lienzo codifica item.text real.
    path: "M4 4H36V36H4Z M10 10V30H30V10Z M15 15H25V25H15Z M64 4H96V36H64Z M70 10V30H90V10Z M75 15H85V25H75Z M4 64H36V96H4Z M10 70V90H30V70Z M15 75H25V85H15Z M44 4H54V14H44Z M44 22H54V36H44Z M4 44H18V54H4Z M26 44H56V54H26Z M44 64H56V76H44Z M64 44H76V56H64Z M84 44H96V56H84Z M64 64H76V76H64Z M76 76H86V86H76Z M86 64H96V76H86Z M64 86H76V96H64Z M86 86H96V96H86Z M44 84H56V96H44Z",
  },
  highlighter: {
    name: "Resaltador biselado", group: "Pinceladas", width: 144, height: 29,
    path: "M11 4L140 0L144 5L134 26L12 29L0 25Z",
  },
  paintSwipe: {
    name: "Barrido de pintura", group: "Pinceladas", width: 145, height: 45,
    path: "M0 30Q19 10 46 8L132 1L145 6L130 9L141 14L119 17L130 22L106 25L120 28Q91 30 66 39L12 45L17 39L2 39L12 33Z",
  },
  offsetStroke: {
    name: "Subrayado escalonado", group: "Pinceladas", width: 146, height: 23,
    path: "M7 5L146 0L139 8L0 13Z M25 16L135 12L124 20L21 23Z",
  },
  ...generalGraphics,
  ...reactionGraphics,
  ...editorialGraphics,
  ...collageGraphics,
  ...handDrawnGraphics,
  ...infographicGraphics,
};

/** Comprueba si el estilo guardado en una capa tiene un dibujo en el catálogo. */
export function isGraphicStyle(style: string): style is GraphicStyle {
  return Object.hasOwn(graphics, style);
}

/** Centra un gráfico en el anuncio. Las dimensiones del original fijan la proporción y w y h son píxeles del anuncio. */
export function centeredGraphicBox(graphic: { width: number; height: number }, w: number, h: number) {
  // Elegimos la escala menor para conservar la proporción y dejar espacio alrededor, incluso en un banner angosto.
  const scale = Math.min(w * 0.5 / graphic.width, h * 0.5 / graphic.height);
  // Al redondear un trazo delgado podría quedar en cero. Un píxel basta para que la capa tenga tamaño válido.
  const width = Math.max(1, Math.round(graphic.width * scale));
  const height = Math.max(1, Math.round(graphic.height * scale));
  return {
    width, height,
    x: Math.round((w - width) / 2), y: Math.round((h - height) / 2),
  };
}

/** Prepara el nombre, el estilo y la caja en píxeles de una forma nueva centrada en el anuncio. */
export function graphicPlacement(style: GraphicStyle, w: number, h: number) {
  const graphic = graphics[style];
  return { name: graphic.name, style, ...centeredGraphicBox(graphic, w, h) };
}
