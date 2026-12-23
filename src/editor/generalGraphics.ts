/**
 * Catálogo de formas vectoriales orientadas a carteles, editorial, eventos e invitaciones.
 * Cada contorno se define en su propia caja (ancho × alto en unidades SVG).
 * Los huecos internos se recorren en sentido antihorario para recortar limpiamente en Konva y SVG.
 */

export const generalGraphicGroups = ["Editorial", "Eventos"] as const;
export type GeneralGraphicGroup = (typeof generalGraphicGroups)[number];

/** Claves de formas generales en el orden en que aparecen en la galería y el inspector. */
export const generalGraphicStyles = [
  "quoteMarks",
  "star",
  "star4",
  "heart",
  "triangle",
  "hexagon",
  "tapeStrip",
  "polaroidFrame",
  "calendarIcon",
  "megaphoneIcon",
  "musicNote",
  "micIcon",
  "cameraIcon",
  "coffeeIcon",
  "bookIcon",
  "arrowThin",
  "arch",
] as const;

export type GeneralGraphicStyle = (typeof generalGraphicStyles)[number];

type GeneralGraphic = {
  name: string;
  group: GeneralGraphicGroup;
  width: number;
  height: number;
  path: string;
};

/**
 * Definición vectorial de cada forma general.
 * La consumen graphics.ts, la galería de formas, el inspector, las recetas y el catálogo MCP.
 */
export const generalGraphics: Record<GeneralGraphicStyle, GeneralGraphic> = {
  quoteMarks: {
    name: "Comillas de cita",
    group: "Editorial",
    width: 100,
    height: 76,
    path: "M22 0C8 0 0 11 0 26C0 39 8 48 19 48C22 48 24 47 26 46C24 58 16 66 4 70L8 76C28 70 42 54 42 30C42 11 34 0 22 0Z M76 0C62 0 54 11 54 26C54 39 62 48 73 48C76 48 78 47 80 46C78 58 70 66 58 70L62 76C82 70 96 54 96 30C96 11 88 0 76 0Z",
  },
  star: {
    name: "Estrella",
    group: "Editorial",
    width: 100,
    height: 96,
    path: "M50 0L63 32L98 35L71 58L79 92L50 74L21 92L29 58L2 35L37 32Z",
  },
  star4: {
    name: "Destello simple",
    group: "Editorial",
    width: 100,
    height: 100,
    path: "M50 0Q55 45 100 50Q55 55 50 100Q45 55 0 50Q45 45 50 0Z",
  },
  heart: {
    name: "Corazón",
    group: "Editorial",
    width: 100,
    height: 90,
    path: "M50 86C48 86 4 56 4 28C4 12 16 0 30 0C39 0 46 5 50 12C54 5 61 0 70 0C84 0 96 12 96 28C96 56 52 86 50 86Z",
  },
  triangle: {
    name: "Triángulo",
    group: "Editorial",
    width: 100,
    height: 88,
    path: "M50 0L100 88H0Z",
  },
  hexagon: {
    name: "Hexágono",
    group: "Editorial",
    width: 100,
    height: 88,
    path: "M25 0H75L100 44L75 88H25L0 44Z",
  },
  tapeStrip: {
    name: "Cinta adhesiva",
    group: "Editorial",
    width: 140,
    height: 36,
    path: "M6 2L134 0L140 7L135 14L140 22L134 30L138 35L4 36L0 28L5 20L0 12L6 6Z",
  },
  polaroidFrame: {
    name: "Marco polaroid",
    group: "Editorial",
    width: 100,
    height: 116,
    // El recorte interior se traza en sentido contrario para dejar ver la foto y reservar pie blanco abajo.
    path: "M0 0H100V116H0Z M8 8V88H92V8Z",
  },
  calendarIcon: {
    name: "Calendario",
    group: "Eventos",
    width: 90,
    height: 94,
    // Marco con anillas superiores, ventana recortada en sentido antihorario y marcas de días en horario.
    path: "M22 0H30V14H22Z M60 0H68V14H60Z M10 10H80Q90 10 90 20V84Q90 94 80 94H10Q0 94 0 84V20Q0 10 10 10Z M10 34V84H80V34Z M20 44H32V54H20Z M39 44H51V54H39Z M58 44H70V54H58Z M20 62H32V72H20Z M39 62H51V72H39Z",
  },
  megaphoneIcon: {
    name: "Megáfono",
    group: "Eventos",
    width: 104,
    height: 88,
    path: "M96 2L34 24H12Q0 24 0 36V44Q0 56 12 56H22L30 88H46L39 58L96 78Q104 80 104 72V8Q104 0 96 2Z M10 32V48H28V32Z",
  },
  musicNote: {
    name: "Música",
    group: "Eventos",
    width: 80,
    height: 96,
    path: "M28 12L80 0V66A15 12 0 1 1 68 54V22L36 30V78A15 12 0 1 1 24 66V18Q24 13 28 12Z",
  },
  micIcon: {
    name: "Micrófono",
    group: "Eventos",
    width: 72,
    height: 104,
    path: "M36 0C48 0 56 9 56 22V44C56 57 48 66 36 66C24 66 16 57 16 44V22C16 9 24 0 36 0Z M6 42H14V44C14 58 23 68 36 68C49 68 58 58 58 44V42H66V44C66 61 55 74 40 76V94H56V104H16V94H32V76C17 74 6 61 6 44Z",
  },
  cameraIcon: {
    name: "Cámara",
    group: "Eventos",
    width: 104,
    height: 80,
    // El lente interior va en sentido antihorario y el punto central en horario para dibujar el objetivo.
    path: "M34 0H70L78 14H94Q104 14 104 24V70Q104 80 94 80H10Q0 80 0 70V24Q0 14 10 14H26Z M52 26A21 21 0 1 0 52 68A21 21 0 1 0 52 26Z M52 35A12 12 0 1 1 52 59A12 12 0 1 1 52 35Z",
  },
  coffeeIcon: {
    name: "Café",
    group: "Eventos",
    width: 100,
    height: 86,
    path: "M8 22H74V30H86Q100 30 100 44V50Q100 64 86 64H73C70 76 60 84 46 84H36C20 84 8 72 8 56Z M74 38V56H84Q92 56 92 47Q92 38 84 38Z M28 0Q35 7 28 14H21Q28 7 21 0Z M48 0Q55 7 48 14H41Q48 7 41 0Z",
  },
  bookIcon: {
    name: "Libro abierto",
    group: "Eventos",
    width: 108,
    height: 82,
    path: "M6 8C24 4 42 8 54 18C66 8 84 4 102 8Q108 10 108 16V74Q108 80 102 78C84 74 66 76 54 82C42 76 24 74 6 78Q0 80 0 74V16Q0 10 6 8Z M10 18V68C25 65 39 67 49 72V25C39 19 25 16 10 18Z M59 25V72C69 67 83 65 98 68V18C83 16 69 19 59 25Z",
  },
  arrowThin: {
    name: "Flecha fina",
    group: "Eventos",
    width: 132,
    height: 36,
    path: "M0 15H118L104 4L109 0L132 18L109 36L104 32L118 21H0Z",
  },
  arch: {
    name: "Arco arquitectónico",
    group: "Editorial",
    width: 100,
    height: 120,
    // Cúpula semicircular superior y laterales rectos con base plana para marcos de galería y portadas.
    path: "M0 50A50 50 0 0 1 100 50V120H0Z",
  },
};
