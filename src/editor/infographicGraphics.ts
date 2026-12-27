/**
 * Catálogo de íconos vectoriales de naturaleza, ecología y datos para infografías y carteles educativos.
 * Cada contorno se define en su propia caja SVG y se pinta con el color principal de la capa.
 * Los huecos internos se recorren en sentido antihorario para recortar limpiamente en Konva y SVG.
 */

export const infographicGraphicGroups = ["Infografía"] as const;
export type InfographicGraphicGroup = (typeof infographicGraphicGroups)[number];

/** Claves de íconos de naturaleza e infografía en el orden en que aparecen en la galería y el inspector. */
export const infographicGraphicStyles = [
  "leafIcon",
  "globeIcon",
  "planetIcon",
  "cometIcon",
  "waterDrop",
  "sunIcon",
  "recycleIcon",
  "sproutIcon",
  "barChartIcon",
  "trendUpIcon",
  "progressBar",
  "ratingStars",
  "barChart",
  "groupedBar",
  "sparkline",
  "multiLine",
  "donutChart",
  "stackedBar",
  "pictogramChart",
  "funnelChart",
  "dumbbellChart",
  "progressRing",
  "waffleChart",
  "timeline",
  "table",
  "blobSoft",
  "blobPebble",
  "blobWave",
] as const;

export type InfographicGraphicStyle = (typeof infographicGraphicStyles)[number];

/** Comprueba si el estilo corresponde a uno de los íconos vectoriales de naturaleza e infografía. */
export function isInfographicGraphicStyle(style: string): style is InfographicGraphicStyle {
  return (infographicGraphicStyles as readonly string[]).includes(style);
}

type InfographicGraphic = {
  name: string;
  group: InfographicGraphicGroup;
  width: number;
  height: number;
  path: string;
};

/**
 * Definición vectorial de los íconos de naturaleza e infografía.
 * La consumen graphics.ts, badgeBorder.ts, la galería de formas, el inspector, las recetas y el catálogo MCP.
 */
export const infographicGraphics: Record<InfographicGraphicStyle, InfographicGraphic> = {
  leafIcon: {
    name: "Hoja",
    group: "Infografía",
    width: 92,
    height: 96,
    // Hoja inclinada en sentido antihorario con tallo inferior y nervadura central perforada en sentido horario.
    path: "M84 4C52 4 22 20 14 52C11 63 13 73 19 81L6 91L12 96L25 86C34 90 45 91 56 86C82 74 92 42 88 10C88 6 86 4 84 4Z M72 22L34 60L30 56L68 18Z",
  },
  globeIcon: {
    name: "Planeta",
    group: "Infografía",
    width: 100,
    height: 100,
    // Globo terráqueo con ecuador horizontal y meridiano elíptico, recortando seis ventanas en sentido antihorario.
    path: "M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0Z M50 10C36 10 30 26 30 46H70C70 26 64 10 50 10Z M30 54C30 74 36 90 50 90C64 90 70 74 70 54Z M33 13A41 41 0 0 0 9 46H22C22 30 26 19 33 13Z M9 54A41 41 0 0 0 33 87C26 81 22 70 22 54Z M78 46H91A41 41 0 0 0 67 13C74 19 78 30 78 46Z M67 87A41 41 0 0 0 91 54H78C78 70 74 81 67 87Z",
  },
  planetIcon: {
    name: "Planeta con anillo",
    group: "Infografía",
    width: 112,
    height: 84,
    // Esfera dividida en dos casquetes con canal limpio y anillo orbital inclinado a -22° pasando por delante.
    path: "M29.1 49.7A28 28 0 0 1 80.7 28.9Q58.2 47.6 29.1 49.7Z M82 52.5A28 28 0 0 1 44.6 67.6Q64.6 63.3 82 52.5Z M75.2 20.1A54 15 -22 1 1 27 39.6L30.4 45.4A42 8 -22 1 0 76.8 26.7Z",
  },
  cometIcon: {
    name: "Cometa",
    group: "Infografía",
    width: 108,
    height: 88,
    // Cabeza redonda con núcleo interior recortado en sentido antihorario, cola principal y dos estelas veloces.
    path: "M39.8 77.8A21 21 0 1 1 15.2 44.9Q58.2 29.5 104 4Q65.7 41.6 39.8 77.8Z M24 56A8 8 0 1 0 24 72A8 8 0 1 0 24 56Z M24 32L76 2L66 16L30 37Z M52 72L106 34L94 50L57 76Z",
  },
  waterDrop: {
    name: "Gota de agua",
    group: "Infografía",
    width: 72,
    height: 100,
    // Gota simétrica con brillo curvo interior perforado en sentido antihorario.
    path: "M36 0C48 24 72 45 72 66C72 86 56 100 36 100C16 100 0 86 0 66C0 45 24 24 36 0Z M24 54C18 62 18 73 24 81C27 85 32 82 29 76C25 69 25 62 29 56C32 51 27 49 24 54Z",
  },
  sunIcon: {
    name: "Sol",
    group: "Infografía",
    width: 100,
    height: 100,
    // Disco solar central rodeado por ocho rayos independientes para máxima legibilidad en tamaños chicos.
    path: "M50 24A26 26 0 1 1 50 76A26 26 0 1 1 50 24Z M45 0H55V16H45Z M45 84H55V100H45Z M0 45H16V55H0Z M84 45H100V55H84Z M14 19L21 12L32 23L25 30Z M68 77L75 70L86 81L79 88Z M79 12L86 19L75 30L68 23Z M25 70L32 77L21 88L14 81Z",
  },
  recycleIcon: {
    name: "Reciclaje",
    group: "Infografía",
    width: 100,
    height: 94,
    // Tres flechas gruesas en ciclo triangular (arriba derecha, abajo derecha y subida izquierda).
    path: "M42 4H62L76 28L85 23L78 44L56 39L65 34L54 16H36Z M90 52L80 70L68 90H44V94L28 80L44 66V74H62L74 52Z M10 74L0 56L16 28L7 23L29 18L36 39L27 34L16 54L24 68Z",
  },
  sproutIcon: {
    name: "Brote",
    group: "Infografía",
    width: 96,
    height: 96,
    // Dos hojas opuestas que nacen de un tallo central firme sobre una base curva de tierra.
    path: "M44 42C44 20 26 6 6 8C6 28 20 44 44 44V80H18Q12 80 12 88V94H84V88Q84 80 78 80H52V52C76 52 90 36 90 16C70 14 52 24 52 44V42Z",
  },
  barChartIcon: {
    name: "Gráfica de barras",
    group: "Infografía",
    width: 100,
    height: 88,
    // Tres barras ascendentes con línea base sólida debajo para datos y comparativas.
    path: "M8 46H28V72H8Z M40 24H60V72H40Z M72 0H92V72H72Z M0 78H100V88H0Z",
  },
  trendUpIcon: {
    name: "Tendencia",
    group: "Infografía",
    width: 100,
    height: 84,
    // Curva quebrada en ascenso con cabeza de flecha gruesa hacia arriba a la derecha.
    path: "M0 74L32 42L52 60L78 24L64 20L98 2L94 38L84 30L54 74L32 54L8 84Z",
  },
  progressBar: {
    name: "Barra de progreso",
    group: "Infografía",
    width: 120,
    height: 28,
    // Vista previa representativa para la galería: cápsula exterior con relleno parcial al 68 %.
    path: "M14 0H106A14 14 0 0 1 106 28H14A14 14 0 0 1 14 0Z M76 5H106A9 9 0 0 1 106 23H76Z",
  },
  ratingStars: {
    name: "Calificación con estrellas",
    group: "Infografía",
    width: 140,
    height: 28,
    // Vista previa representativa para la galería: cinco estrellas de cinco puntas en fila equilibrada.
    path: "M14 2L17.6 9.8L26 11L19.9 16.9L21.3 25.2L14 21.2L6.7 25.2L8.1 16.9L2 11L10.4 9.8Z M42 2L45.6 9.8L54 11L47.9 16.9L49.3 25.2L42 21.2L34.7 25.2L36.1 16.9L30 11L38.4 9.8Z M70 2L73.6 9.8L82 11L75.9 16.9L77.3 25.2L70 21.2L62.7 25.2L64.1 16.9L58 11L66.4 9.8Z M98 2L101.6 9.8L110 11L103.9 16.9L105.3 25.2L98 21.2L90.7 25.2L92.1 16.9L86 11L94.4 9.8Z M126 2L129.6 9.8L138 11L131.9 16.9L133.3 25.2L126 21.2L118.7 25.2L120.1 16.9L114 11L122.4 9.8Z",
  },
  barChart: {
    name: "Gráfica de barras (datos)",
    group: "Infografía",
    width: 120,
    height: 84,
    // Vista previa representativa para la galería: cinco barras de distinta altura sobre línea base.
    path: "M6 48H22V74H6Z M28 32H44V74H28Z M50 40H66V74H50Z M72 16H88V74H72Z M94 6H110V74H94Z M0 78H120V84H0Z",
  },
  groupedBar: {
    name: "Barras agrupadas (series)",
    group: "Infografía",
    width: 120,
    height: 84,
    // Vista previa para la galería: tres pares de barras comparativas sobre línea base.
    path: "M6 34H20V74H6Z M22 18H36V74H22Z M46 44H60V74H46Z M62 24H76V74H62Z M86 28H100V74H86Z M102 8H116V74H102Z M0 78H120V84H0Z",
  },
  sparkline: {
    name: "Gráfica de tendencia (datos)",
    group: "Infografía",
    width: 120,
    height: 76,
    // Vista previa representativa para la galería: curva de tendencia con puntos marcados.
    path: "M6 62L32 42L56 50L84 22L112 10L116 18L88 30L58 58L34 50L10 68Z M112 6A6 6 0 1 1 112 18A6 6 0 1 1 112 6Z",
  },
  multiLine: {
    name: "Líneas múltiples (series)",
    group: "Infografía",
    width: 120,
    height: 76,
    // Vista previa para la galería: dos líneas superpuestas comparando tendencias.
    path: "M4 60L38 40L72 48L114 14L118 20L74 56L40 48L8 66Z M4 44L40 24L74 30L114 38L112 45L72 37L42 31L8 50Z",
  },
  donutChart: {
    name: "Gráfica de dona (datos)",
    group: "Infografía",
    width: 100,
    height: 100,
    // Vista previa representativa para la galería: anillo dividido en tres sectores proporcionales con separación limpia.
    path: "M52 4A46 46 0 0 1 95.8 48H74A24 24 0 0 0 52 26Z M95.8 52A46 46 0 0 1 20 84.8L34.5 68.5A24 24 0 0 0 74 52Z M16.6 81.6A46 46 0 0 1 48 4V26A24 24 0 0 0 31.6 65.5Z",
  },
  stackedBar: {
    name: "Barra apilada (datos)",
    group: "Infografía",
    width: 120,
    height: 44,
    // Vista previa para la galería: barra horizontal dividida en tres tramos proporcionales.
    path: "M6 8H48V36H6Q0 36 0 30V14Q0 8 6 8Z M52 8H84V36H52Z M88 8H114Q120 8 120 14V30Q120 36 114 36H88Z",
  },
  pictogramChart: {
    name: "Gráfica pictórica (datos)",
    group: "Infografía",
    width: 112,
    height: 64,
    // Vista previa para la galería: matriz de puntos/figuras en dos filas.
    path: "M12 6A10 10 0 1 1 12 26A10 10 0 1 1 12 6Z M42 6A10 10 0 1 1 42 26A10 10 0 1 1 42 6Z M72 6A10 10 0 1 1 72 26A10 10 0 1 1 72 6Z M102 6A10 10 0 1 1 102 26A10 10 0 1 1 102 6Z M12 38A10 10 0 1 1 12 58A10 10 0 1 1 12 38Z M42 38A10 10 0 1 1 42 58A10 10 0 1 1 42 38Z M72 38A10 10 0 1 1 72 58A10 10 0 1 1 72 38Z M102 38A10 10 0 1 1 102 58A10 10 0 1 1 102 38Z",
  },
  funnelChart: {
    name: "Embudo (datos)",
    group: "Infografía",
    width: 120,
    height: 88,
    // Vista previa para la galería: tres trapecios apilados simulando caída/retención entre etapas.
    path: "M4 6H116L98 28H22Z M25 34H95L80 56H40Z M43 62H77L70 84H50Z",
  },
  dumbbellChart: {
    name: "Mancuernas / brecha (datos)",
    group: "Infografía",
    width: 120,
    height: 76,
    // Vista previa para la galería: tres filas horizontales conectando dos puntos extremos (brecha).
    path: "M16 14H84V20H16Z M16 7A10 10 0 1 1 16 27A10 10 0 1 1 16 7Z M84 7A10 10 0 1 1 84 27A10 10 0 1 1 84 7Z M34 36H104V42H34Z M34 29A10 10 0 1 1 34 49A10 10 0 1 1 34 29Z M104 29A10 10 0 1 1 104 49A10 10 0 1 1 104 29Z M24 58H68V64H24Z M24 51A10 10 0 1 1 24 71A10 10 0 1 1 24 51Z M68 51A10 10 0 1 1 68 71A10 10 0 1 1 68 51Z",
  },
  progressRing: {
    name: "Anillo KPI (datos)",
    group: "Infografía",
    width: 100,
    height: 100,
    // Vista previa para la galería: arco circular grueso representando un indicador porcentual compacto.
    path: "M50 8A42 42 0 1 1 16 74L26 66A30 30 0 1 0 50 20Z",
  },
  waffleChart: {
    name: "Cuadrícula waffle (datos)",
    group: "Infografía",
    width: 100,
    height: 100,
    // Vista previa para la galería: matriz 4×4 de celdas redondeadas simulando un waffle editorial 10×10.
    path: "M6 6H24V24H6Z M29 6H47V24H29Z M52 6H70V24H52Z M75 6H93V24H75Z M6 29H24V47H6Z M29 29H47V47H29Z M52 29H70V47H52Z M75 29H93V47H75Z M6 52H24V70H6Z M29 52H47V70H29Z M52 52H70V70H52Z M75 52H93V70H75Z M6 75H24V93H6Z M29 75H47V93H29Z M52 75H70V93H52Z M75 75H93V93H75Z",
  },
  timeline: {
    name: "Línea de tiempo",
    group: "Infografía",
    width: 120,
    height: 52,
    // Vista previa para la galería: eje horizontal con tres nodos circulares y marcas inferiores.
    path: "M10 22H110V26H10Z M16 14A10 10 0 1 1 16 34A10 10 0 1 1 16 14Z M60 14A10 10 0 1 1 60 34A10 10 0 1 1 60 14Z M104 14A10 10 0 1 1 104 34A10 10 0 1 1 104 14Z M6 42H26V48H6Z M50 42H70V48H50Z M94 42H114V48H94Z",
  },
  table: {
    name: "Tabla (datos)",
    group: "Infografía",
    width: 120,
    height: 76,
    // Vista previa para la galería: encabezado sólido y dos filas divididas en tres columnas.
    path: "M6 4H114Q120 4 120 10V24H0V10Q0 4 6 4Z M0 28H38V48H0Z M41 28H79V48H41Z M82 28H120V48H82Z M0 52H38V66Q38 72 32 72H6Q0 72 0 66Z M41 52H79V72H41Z M82 52H120V66Q120 72 114 72H82Z",
  },
  blobSoft: {
    name: "Mancha suave",
    group: "Infografía",
    width: 100,
    height: 92,
    // Silueta orgánica asimétrica y redondeada dentro del viewBox, ideal para respaldar garabatos, retratos o cifras.
    path: "M54 3C78 3 97 19 98 42C99 66 83 89 56 90C28 91 5 77 2 52C0 27 25 3 54 3Z",
  },
  blobPebble: {
    name: "Piedra orgánica",
    group: "Infografía",
    width: 104,
    height: 84,
    // Guijarro suave inclinado dentro del viewBox con silueta editorial cálida.
    path: "M35 5C62 0 97 11 102 35C106 58 83 81 50 82C19 83 1 67 2 43C3 19 15 9 35 5Z",
  },
  blobWave: {
    name: "Nube orgánica",
    group: "Infografía",
    width: 108,
    height: 88,
    // Forma lobulada orgánica de tres curvas suaves dentro del viewBox para fondos decorativos y viñetas.
    path: "M36 7C50 0 68 3 78 15C94 15 107 28 106 46C105 66 90 79 72 78C60 87 40 88 28 79C11 79 1 65 2 48C3 32 14 23 24 21C26 13 30 10 36 7Z",
  },
};
