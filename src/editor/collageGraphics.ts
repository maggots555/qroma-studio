/**
 * Catálogo de formas vectoriales nativas de collage, papelería y boceto editorial para
 * carruseles personales, álbumes, cartas, invitaciones y anuncios cálidos.
 *
 * Todas se pintan con `color` (admiten degradado, borde cómic, sombra, opacidad, mezcla y espejo)
 * para armonizar con cualquier paleta sin depender de imágenes fijas de un solo color.
 */

/** Claves de las formas de collage y boceto afectivo en el orden en que aparecen en la galería. */
export const collageGraphicStyles = [
  "waxSeal",
  "washiTape",
  "handHeart",
  "handUnderline",
] as const;

export type CollageGraphicStyle = (typeof collageGraphicStyles)[number];

/** Comprueba si el estilo corresponde a una de las formas vectoriales de collage del catálogo. */
export function isCollageGraphicStyle(style: string): style is CollageGraphicStyle {
  return (collageGraphicStyles as readonly string[]).includes(style);
}

type CollageGraphic = {
  name: string;
  group: "Editorial" | "Pinceladas";
  width: number;
  height: number;
  path: string;
};

/**
 * Definición vectorial de sellos de lacre tintables, cinta washi y trazos afectivos hechos a mano.
 * La consumen graphics.ts, badgeBorder.ts, shapeContentBox.ts, la galería, el inspector, recetas y el MCP.
 */
export const collageGraphics: Record<CollageGraphicStyle, CollageGraphic> = {
  waxSeal: {
    name: "Sello de lacre",
    group: "Editorial",
    width: 100,
    height: 100,
    // Borde ondulado orgánico de 10 lóbulos simulando cera prensada + surco circular interior (sentido inverso) + disco central sólido.
    path: "M50 3C57 1 63 5 69 9C76 11 84 12 87 19C91 25 94 31 97 38C99 45 96 52 96 59C96 66 93 73 88 79C84 85 78 90 71 93C64 96 57 98 50 97C42 97 35 94 28 91C21 88 15 83 11 76C7 70 4 62 3 54C2 46 5 39 8 32C11 25 14 17 21 13C27 9 33 6 41 4C44 3 47 3 50 3Z M50 18A32 32 0 1 0 50 82A32 32 0 1 0 50 18Z M50 22A28 28 0 1 1 50 78A28 28 0 1 1 50 22Z",
  },
  washiTape: {
    name: "Cinta washi",
    group: "Editorial",
    width: 160,
    height: 38,
    // Tira ligera de papel decorativo con extremos rasgados asimétricos para pegar fotos, polaroids y notas.
    path: "M4 2L155 1L159 8L154 14L160 21L155 28L158 36L5 37L1 30L6 23L0 17L5 10Z",
  },
  handHeart: {
    name: "Corazón a mano",
    group: "Pinceladas",
    width: 104,
    height: 96,
    // Contorno hueco de marcador ligeramente asimétrico (estilo libreta) con dos arcos orgánicos unidos en punta.
    path: "M52 24C44 8 24 2 11 14C-2 27 3 50 20 67C32 79 44 88 51 94C53 96 56 96 58 94C68 85 83 73 94 58C106 42 104 20 91 10C78 0 60 8 52 24Z M52 36C59 20 74 11 85 18C95 25 95 41 85 55C76 68 64 78 54 86C46 79 34 70 25 60C11 45 8 28 18 19C28 11 44 17 50 35C51 37 51 37 52 36Z",
  },
  handUnderline: {
    name: "Subrayado a mano",
    group: "Pinceladas",
    width: 160,
    height: 26,
    // Doble trazo ondulado expresivo para subrayar palabras clave (ideal con anchor + fitWidth: true).
    path: "M2 11C42 4 106 3 157 8C160 8 160 13 156 13C105 9 43 10 4 16C0 17 -1 12 2 11Z M24 20C62 15 108 15 140 19C143 19 143 24 139 24C107 21 63 21 26 25C22 25 21 21 24 20Z",
  },
};
