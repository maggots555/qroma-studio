/**
 * Catálogo de los «7 mundos»: láminas de ejemplo hechas por completo con el motor de Qroma.
 *
 * La portada (`LandingShowcase.astro`) lo recorre para pintar la galería. No dibuja nada:
 * solo describe cada lámina. Las imágenes y los paquetes viven en `public/assets/landing/mundos/`
 * con el mismo `slug`:
 * - `<slug>.webp` → lámina a 1080 × 1350 px para el escenario grande.
 * - `<slug>-mini.webp` → miniatura de 360 px de ancho para la tira inferior.
 * - `<slug>.qroma` → documento editable que se abre con «Importar .qroma» en el estudio.
 */
export interface ShowcaseWorld {
  /** Nombre base de los archivos en `public/assets/landing/mundos/`. */
  slug: string;
  /** Estilo visual en pocas palabras, tal como aparece en la etiqueta de la lámina. */
  style: string;
  /** Titular corto que acompaña la lámina en la galería. */
  title: string;
  /** Explicación sencilla de qué demuestra la lámina. */
  summary: string;
  /** Capacidades del motor que se lucen en la lámina (texto para chips). */
  techniques: string[];
  /** Color principal del brillo de fondo (hex) que tiñe la sección mientras la lámina está activa. */
  glowA: string;
  /** Color secundario del brillo de fondo (hex). */
  glowB: string;
  /** Texto alternativo que describe la imagen a lectores de pantalla. */
  alt: string;
}

/**
 * Las siete láminas en el orden del carrusel original.
 * Ese orden importa: las láminas comparten adornos en sus bordes (por ejemplo, el destello naranja
 * entre la 1 y la 2), así que al unirlas en «panorámica» forman una tira continua.
 */
export const showcaseWorlds: ShowcaseWorld[] = [
  {
    slug: "01-aurora-glassmorphism",
    style: "Portada & vidrio",
    title: "Siete mundos. Un solo lienzo.",
    summary: "Degradado aurora, paneles de vidrio esmerilado, reflejo limpio bajo el producto y un arco que lo enmarca.",
    techniques: ["Reflejo de foto", "Arco y anillo", "Texto contorneado", "Panel de vidrio"],
    glowA: "#db2777",
    glowB: "#4f46e5",
    alt: "Lámina 1: audífonos negros sobre degradado magenta y violeta con el titular «Siete mundos. Un solo lienzo.» y un panel de vidrio con estrellas.",
  },
  {
    slug: "02-poster-neobrutalista",
    style: "Cartel & stickers",
    title: "Antojo sin filtro",
    summary: "Cartel neobrutalista con fotos recortadas como stickers, banda inclinada que se repite y cupón tipo boleto.",
    techniques: ["Borde sticker", "Banda repetida", "Anillo de texto", "Cupón ticket"],
    glowA: "#facc15",
    glowB: "#f97316",
    alt: "Lámina 2: cartel amarillo con tacos y hamburguesa en estilo sticker, una banda roja inclinada y un cupón «2×1 en tacos al pastor».",
  },
  {
    slug: "03-comic-y-memes",
    style: "Cómic & globos",
    title: "Un «ajuste rápido»",
    summary: "Viñetas de cómic con globos de diálogo y de grito, sombras duras y contorno que respeta la silueta de cada foto.",
    techniques: ["Globos de diálogo", "Contorno consciente", "Sombras duras", "Fuente Bangers"],
    glowA: "#3b82f6",
    glowB: "#ef4444",
    alt: "Lámina 3: cómic de dos viñetas; un capibara tranquilo dice «Quedó impecable» y una zarigüeya asustada grita «¡Haz el logo más grande!».",
  },
  {
    slug: "04-collage-papel-y-tijera",
    style: "Collage & texturas",
    title: "El arte de apilar historias",
    summary: "Polaroid, estampilla dentada, cinta adhesiva y nota manuscrita con Caveat; cada etiqueta gira unida a su foto.",
    techniques: ["Marco Polaroid", "Letra Caveat", "Giro unido", "Resaltado de palabra"],
    glowA: "#b45309",
    glowB: "#be123c",
    alt: "Lámina 4: collage en papel crema con una taza de café en polaroid, un ramo de rosas en una estampilla, un sello de lacre y una nota amarilla.",
  },
  {
    slug: "05-infografia-y-graficas",
    style: "Infografía & gráficas",
    title: "Datos vectoriales listos para editar",
    summary: "Barras, dona que suma exacto 100 % y línea de progreso: gráficas nativas que cambias desde sus datos.",
    techniques: ["Gráfica de barras", "Dona exacta", "Línea de progreso", "Formato de cifras"],
    glowA: "#0d9488",
    glowB: "#2563eb",
    alt: "Lámina 5: infografía clara con tres tarjetas de cifras, una gráfica de barras por categoría, una dona de distribución y una línea de progreso.",
  },
  {
    slug: "06-blueprint-y-qr-nativo",
    style: "Blueprint & QR nativo",
    title: "Señala piezas con precisión",
    summary: "Plano técnico con miras que apuntan a cada componente, cotas con medida y un QR vectorial escaneable.",
    techniques: ["Mira y conector", "Cotas con medida", "QR ISO/IEC 18004", "Iconos vectoriales"],
    glowA: "#0ea5e9",
    glowB: "#f59e0b",
    alt: "Lámina 6: tarjeta madre de laptop sobre fondo azul tipo plano con etiquetas CPU, RAM y puertos, cotas de 620 y 440 mm y un código QR.",
  },
  {
    slug: "07-cierre-y-invitacion",
    style: "Cierre & invitación",
    title: "Más poder, mismo lienzo",
    summary: "Arco arquitectónico, confeti, personajes en sticker y un botón con degradado para cerrar el carrusel.",
    techniques: ["Arco arquitectónico", "Fuente Fraunces", "Botón degradado", "Stickers"],
    glowA: "#f59e0b",
    glowB: "#9f1239",
    alt: "Lámina 7: fondo vino con un ramo dentro de un arco, dos personajes sonrientes y el titular «Qroma v2.0. Más poder, mismo lienzo.».",
  },
];
