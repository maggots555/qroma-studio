/**
 * Encargos listos para un cartel, una cita o un meme.
 * El texto es lo que recibe la IA. El tamaño abre el lienzo antes de enviar.
 */
export const posterIdeas = [
  {
    id: "cartel",
    label: "Cartel",
    description: "Cuadrado, con paleta propia",
    width: 1080,
    height: 1080,
    prompt: [
      "Haz un cartel cuadrado de 1080×1080, en blanco. No es un anuncio de producto ni un banner. No uses el Kit de diseño ni su logo.",
      "Elige una idea concreta: una frase corta, un objeto del catálogo si hace falta, y un acento.",
      "Fija palette en la receta, al mismo nivel que name y base, con 2 a 5 colores hex y 1 o 2 fuentes.",
      "Usa solo esos colores en color, ink, contorno y sombra, y solo esas fuentes.",
      "Puedes usar contorno, sombra de color y mezcla multiply, screen u overlay si ayudan a leer el cartel. No mezcles el fondo.",
      "Mide y corrige PALETTE_COLOR, PALETTE_FONT, contraste y texto recortado antes de componer.",
    ].join(" "),
  },
  {
    id: "cita",
    label: "Cita",
    description: "Vertical, dos fuentes como máximo",
    width: 1080,
    height: 1350,
    prompt: [
      "Haz una cita vertical de 1080×1350, en blanco. No es un anuncio ni lleva precio ni botón. No uses el Kit de diseño ni su logo.",
      "Una frase breve, quién la dice y un acento gráfico. Mucho aire.",
      "Fija palette en la receta, al mismo nivel que name y base, con 2 a 5 colores hex y 1 o 2 fuentes.",
      "Usa solo esos colores y esas fuentes. Mide y corrige PALETTE_COLOR, PALETTE_FONT y el texto recortado antes de componer.",
    ].join(" "),
  },
  {
    id: "meme",
    label: "Meme",
    description: "Globo, pie grande y paleta corta",
    width: 1080,
    height: 1080,
    prompt: [
      "Haz un meme cuadrado de 1080×1080, en blanco. No es un anuncio de producto. No uses el Kit de diseño ni su logo.",
      "Usa una foto del catálogo, un globo de diálogo y un pie grande con contorno.",
      "Fija palette en la receta, al mismo nivel que name y base, con 2 a 5 colores hex y 1 o 2 fuentes.",
      "El contorno, la sombra de color y la mezcla, si los usas, tienen que salir de esa paleta. No mezcles el fondo.",
      "Mide y corrige PALETTE_COLOR, PALETTE_FONT, contraste y texto recortado antes de componer.",
    ].join(" "),
  },
] as const;
