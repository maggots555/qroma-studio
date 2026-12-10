/**
 * Catálogo de stickers vectoriales de reacción para memes, cómics y énfasis visual.
 * Cada contorno se define en su propia caja SVG y se pinta con el color principal de la capa.
 * Los huecos internos se recorren en sentido antihorario para recortar limpiamente en Konva y SVG.
 */

export const reactionGraphicGroups = ["Reacciones"] as const;
export type ReactionGraphicGroup = (typeof reactionGraphicGroups)[number];

/** Claves de stickers de reacción en el orden en que aparecen en la galería y el inspector. */
export const reactionGraphicStyles = [
  "fireIcon",
  "warningSign",
  "questionMark",
  "exclamationMark",
  "crossMark",
  "checkMark",
  "boltComic",
  "sweatDrop",
] as const;

export type ReactionGraphicStyle = (typeof reactionGraphicStyles)[number];

/** Comprueba si el estilo corresponde a uno de los stickers vectoriales de reacción. */
export function isReactionGraphicStyle(style: string): style is ReactionGraphicStyle {
  return (reactionGraphicStyles as readonly string[]).includes(style);
}

type ReactionGraphic = {
  name: string;
  group: ReactionGraphicGroup;
  width: number;
  height: number;
  path: string;
};

/**
 * Definición vectorial de los stickers de reacción.
 * La consumen graphics.ts, la galería de formas, el inspector, las recetas y el catálogo MCP.
 */
export const reactionGraphics: Record<ReactionGraphicStyle, ReactionGraphic> = {
  fireIcon: {
    name: "Fuego",
    group: "Reacciones",
    width: 82,
    height: 100,
    // Llama exterior en horario y núcleo interior en sentido contrario para crear contraste inmediato.
    path: "M46 0C51 17 39 27 42 40C49 34 55 24 55 15C71 27 82 44 82 62C82 84 64 100 41 100C18 100 0 84 0 61C0 44 10 29 24 18C22 29 26 36 31 41C28 24 34 11 46 0Z M42 54C34 61 29 69 29 77C29 85 35 90 42 90C49 90 55 85 55 77C55 68 50 60 42 54Z",
  },
  warningSign: {
    name: "Alerta",
    group: "Reacciones",
    width: 100,
    height: 90,
    // Triángulo redondeado en horario con signo de exclamación perforado en antihorario.
    path: "M44 6Q50-2 56 6L98 78Q103 88 92 88H8Q-3 88 2 78Z M44 30V58H56V30Z M50 65A7 7 0 1 0 50 79A7 7 0 1 0 50 65Z",
  },
  questionMark: {
    name: "Interrogación",
    group: "Reacciones",
    width: 68,
    height: 100,
    path: "M10 30C10 12 22 0 38 0C55 0 68 11 68 27C68 39 61 47 51 53C45 57 42 60 42 68H26C26 54 31 47 41 41C47 37 51 33 51 27C51 19 46 14 37 14C29 14 25 20 25 30Z M34 77A11 11 0 1 1 34 99A11 11 0 1 1 34 77Z",
  },
  exclamationMark: {
    name: "Exclamación",
    group: "Reacciones",
    width: 34,
    height: 100,
    path: "M5 0H29L25 66H9Z M17 76A12 12 0 1 1 17 100A12 12 0 1 1 17 76Z",
  },
  crossMark: {
    name: "Tache",
    group: "Reacciones",
    width: 90,
    height: 90,
    path: "M14 0L45 31L76 0L90 14L59 45L90 76L76 90L45 59L14 90L0 76L31 45L0 14Z",
  },
  checkMark: {
    name: "Palomita",
    group: "Reacciones",
    width: 100,
    height: 78,
    path: "M13 33L37 57L87 0L100 13L38 78L0 46Z",
  },
  boltComic: {
    name: "Rayo cómic",
    group: "Reacciones",
    width: 72,
    height: 104,
    path: "M42 0L4 54H31L18 104L68 46H40Z",
  },
  sweatDrop: {
    name: "Gota de estrés",
    group: "Reacciones",
    width: 68,
    height: 100,
    // Gota en horario con brillo lateral recortado en antihorario.
    path: "M34 0C45 24 68 44 68 67C68 86 53 100 34 100C15 100 0 86 0 67C0 44 23 24 34 0Z M21 52C16 61 15 71 21 79C24 83 29 80 27 74C23 67 24 60 27 54C29 49 24 47 21 52Z",
  },
};
