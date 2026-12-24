/**
 * Encargos listos para carteles, invitaciones, eventos, historias, citas o memes.
 * El texto es lo que recibe la IA. El tamaño abre el lienzo antes de enviar.
 */
export const posterIdeas = [
  {
    id: "invitacion",
    label: "Invitación",
    description: "Vertical editorial, fecha y lugar",
    width: 1080,
    height: 1350,
    prompt: [
      "Haz una invitación vertical de 1080×1350, en blanco. No es un anuncio de producto ni lleva precio. No uses el Kit de diseño ni su logo.",
      "Incluye un título expresivo, una breve descripción, fecha y hora, lugar y una etiqueta de entrada o registro. Puedes usar un marco, iconos de calendario/ubicación, una trama suave (patNotebook, patPolka o patCrosses) o un recorte del catálogo (como studio-taza-cafe, studio-planta-maceta o studio-confeti).",
      "Fija palette en la receta, al mismo nivel que name y base, con 2 a 5 colores hex y 1 a 3 fuentes (por ejemplo Fraunces y Montserrat).",
      "Usa solo esos colores y esas fuentes. Mide y corrige PALETTE_COLOR, PALETTE_FONT, contraste y texto recortado antes de componer.",
    ].join(" "),
  },
  {
    id: "evento",
    label: "Flyer de evento",
    description: "Cartel 1080×1520 de alto impacto",
    width: 1080,
    height: 1520,
    prompt: [
      "Haz un flyer de evento vertical de 1080×1520, en blanco. No es un anuncio de hardware ni usa el Kit de diseño ni su logo.",
      "Crea un cartel llamativo con fondo degradado, una trama sutil con mezcla (patStripes o patWaves), titular grande, programa o invitados, fecha/lugar y un distintivo destacado al pie. Si encaja, consulta fotos en qroma_catalogo para sumar un recorte de eventos o collage (como studio-microfono, studio-megafono o studio-confeti).",
      "Fija palette en la receta, al mismo nivel que name y base, con 2 a 5 colores hex y 1 a 3 fuentes.",
      "Usa solo esos colores en color, ink, contorno y sombra, y solo esas fuentes. Mide y corrige PALETTE_COLOR, PALETTE_FONT, contraste y texto recortado antes de componer.",
    ].join(" "),
  },
  {
    id: "historia",
    label: "Historia",
    description: "Vertical 9:16 con zona segura",
    width: 1080,
    height: 1920,
    prompt: [
      "Haz una historia vertical de 1080×1920, en blanco. No es un banner de producto. No uses el Kit de diseño ni su logo.",
      "Deja buen aire arriba y abajo dentro de safeArea: etiqueta superior, titular central grande, datos clave y un distintivo de cierre. Puedes usar una trama suave y comillas o destellos.",
      "Fija palette en la receta, al mismo nivel que name y base, con 2 a 5 colores hex y 1 a 3 fuentes.",
      "Usa solo esos colores y esas fuentes. Mide y corrige PALETTE_COLOR, PALETTE_FONT, OUTSIDE_SAFE_AREA, contraste y texto recortado antes de componer.",
    ].join(" "),
  },
  {
    id: "cartel",
    label: "Cartel",
    description: "Cuadrado, con paleta propia",
    width: 1080,
    height: 1080,
    prompt: [
      "Haz un cartel cuadrado de 1080×1080, en blanco. No es un anuncio de producto ni un banner. No uses el Kit de diseño ni su logo.",
      "Elige una idea concreta: una frase corta, un objeto, garabato o detalle de collage del catálogo (consulta fotos en qroma_catalogo, como studio-papel-rasgado, studio-cinta-adhesiva o studio-reloj-despertador) y un acento o trama.",
      "Fija palette en la receta, al mismo nivel que name y base, con 2 a 5 colores hex y 1 a 3 fuentes.",
      "Usa solo esos colores en color, ink, contorno y sombra, y solo esas fuentes.",
      "Puedes usar contorno, sombra de color y mezcla multiply, screen u overlay si ayudan a leer el cartel. No mezcles el fondo.",
      "Mide y corrige PALETTE_COLOR, PALETTE_FONT, contraste y texto recortado antes de componer.",
    ].join(" "),
  },
  {
    id: "cita",
    label: "Cita",
    description: "Vertical, tres fuentes como máximo",
    width: 1080,
    height: 1350,
    prompt: [
      "Haz una cita vertical de 1080×1350, en blanco. No es un anuncio ni lleva precio ni botón. No uses el Kit de diseño ni su logo.",
      "Una frase breve, quién la dice y un acento gráfico (como quoteMarks o divider). Mucho aire.",
      "Fija palette en la receta, al mismo nivel que name y base, con 2 a 5 colores hex y 1 a 3 fuentes.",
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
      "Haz un meme cuadrado de 1080×1080, en blanco. Evita el formato de anuncio y el logo del Kit de diseño.",
      "Si la persona no aporta una imagen, consulta fotos en qroma_catalogo y elige una reacción que funcione con el chiste. Agrega un globo de diálogo y un pie grande con contorno.",
      "Fija palette en la receta, al mismo nivel que name y base, con 2 a 5 colores hex y 1 a 3 fuentes.",
      "El contorno, la sombra de color y la mezcla, si los usas, tienen que salir de esa paleta. No mezcles el fondo.",
      "Mide y corrige PALETTE_COLOR, PALETTE_FONT, contraste y texto recortado antes de componer.",
    ].join(" "),
  },
] as const;
