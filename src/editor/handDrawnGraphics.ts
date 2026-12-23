/**
 * Catálogo de trazos vectoriales hechos a mano alzada para anotaciones editoriales,
 * carruseles educativos, precios destacados y comentarios visuales.
 *
 * Cada forma es un contorno SVG cerrado con grosor orgánico de marcador/pluma dentro de su propia caja,
 * se pinta con `color` en el grupo «Pinceladas» y admite espejo (`flip`/`flipY`), degradado y borde opcional.
 */

/** Claves de los trazos editoriales hechos a mano en el orden en que aparecen en la galería y el inspector. */
export const handDrawnGraphicStyles = [
  "handArrow",
  "handCircle",
  "handBracket",
  "handSparkles",
] as const;

export type HandDrawnGraphicStyle = (typeof handDrawnGraphicStyles)[number];

/** Comprueba si el estilo corresponde a uno de los trazos vectoriales hechos a mano. */
export function isHandDrawnGraphicStyle(style: string): style is HandDrawnGraphicStyle {
  return (handDrawnGraphicStyles as readonly string[]).includes(style);
}

type HandDrawnGraphic = {
  name: string;
  group: "Pinceladas";
  width: number;
  height: number;
  path: string;
};

/**
 * Definición vectorial de las anotaciones editoriales dibujadas a mano alzada.
 * La consumen graphics.ts, badgeBorder.ts, shapeContentBox.ts, la galería, el inspector, recetas y el MCP.
 */
export const handDrawnGraphics: Record<HandDrawnGraphicStyle, HandDrawnGraphic> = {
  handArrow: {
    name: "Flecha a mano",
    group: "Pinceladas",
    width: 140,
    height: 68,
    // Arco orgánico de marcador hacia la derecha con cabeza abierta ligeramente asimétrica estilo boceto.
    path: "M3 58C26 24 72 13 122 25L108 11C105 8 109 3 113 6L137 26C140 28 139 33 135 35L110 53C105 56 101 50 105 47L120 35C73 24 31 33 10 64C7 68 0 63 3 58Z",
  },
  handCircle: {
    name: "Círculo a mano",
    group: "Pinceladas",
    width: 150,
    height: 82,
    // Óvalo de marcador editorial con traslape ligero arriba a la izquierda y centro completamente hueco.
    path: "M56 5C98 0 146 13 148 41C150 68 109 82 67 80C24 78 0 62 2 38C4 16 32 5 69 7C74 7 74 14 68 14C36 12 12 22 10 39C8 57 30 71 67 73C106 75 141 62 140 41C139 19 96 8 56 12C50 13 49 6 56 5Z",
  },
  handBracket: {
    name: "Llave a mano",
    group: "Pinceladas",
    width: 44,
    height: 140,
    // Llave editorial vertical «{» dibujada a mano con remate caligráfico (usa flip: true para invertirla a «}»).
    path: "M37 2C24 2 18 11 18 27L17 50C17 61 13 67 5 69C1 70 1 75 5 76C13 78 17 84 18 95L19 114C20 129 26 138 38 138C43 138 43 131 38 131C30 131 27 125 26 113L25 94C24 82 20 75 13 72C20 69 24 62 24 50L25 27C25 14 29 9 37 9C42 9 42 2 37 2Z",
  },
  handSparkles: {
    name: "Estrellitas a mano",
    group: "Pinceladas",
    width: 112,
    height: 88,
    // Trío de destellos de cuatro puntas con curvas ligeramente asimétricas estilo boceto editorial.
    path: "M38 4C41 25 48 36 69 40C47 44 40 54 36 82C33 55 24 44 4 40C25 36 34 25 38 4Z M87 8C89 19 93 25 106 27C94 30 89 35 86 48C84 35 79 30 68 27C79 25 84 19 87 8Z M88 55C90 63 93 67 102 69C93 71 90 75 88 84C86 75 83 71 74 69C83 67 86 63 88 55Z",
  },
};
