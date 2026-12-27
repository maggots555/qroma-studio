import type { ShowcaseWorld } from "./showcaseWorlds";

/** Carpeta pública donde viven las láminas, miniaturas, `.qroma` y el PDF de «Qroma por dentro». */
export const insideAssetFolder = "/assets/landing/por-dentro";

/** Archivo PDF que reúne las 9 láminas del carrusel educativo con enlaces clicables. */
export const insidePdfFile = "qroma-por-dentro.pdf";

/**
 * Catálogo del carrusel educativo «Qroma por dentro» (9 láminas de 1080 × 1350 px).
 *
 * Lo consume `LandingShowcase.astro` para mostrar cómo está construido Qroma Studio y qué
 * puede hacer su motor usando exclusivamente sus propios recursos nativos (garabatos,
 * gráficas vectoriales, conectores, efectos tipográficos y QR). Cada `slug` corresponde a:
 * - `<slug>.webp` → lámina completa de 1080 × 1350 px.
 * - `<slug>-mini.webp` → miniatura de 360 × 450 px para la tira inferior.
 * - `<slug>.qroma` → proyecto editable listo para importar en el estudio.
 */
export const insideSlides: ShowcaseWorld[] = [
  {
    slug: "01-portada",
    style: "Portada · Qroma Studio",
    title: "Hecho con Qroma, usando Qroma",
    summary:
      "Portada del carrusel educativo: ninguna imagen fue generada fuera del estudio. Sello tipográfico circular, tarjeta con trazo a mano y garabato del catálogo nativo.",
    techniques: ["Sello textRing", "Tarjeta handDrawn", "Garabato nativo", "Flecha handArrow"],
    glowA: "#f7c92b",
    glowB: "#ff5a4e",
    alt: "Lámina 1: portada amarilla de Qroma Studio con el titular en negrita, sello circular «100 % Qroma · sin imágenes generadas», tarjeta con trazo a mano y garabato presentando.",
  },
  {
    slug: "02-que-es",
    style: "Arquitectura · 100 % navegador",
    title: "Sin cuenta ni servidor propio",
    summary:
      "Astro 7, React 19, TypeScript 6, Konva 10 e IndexedDB. Todo corre en tu pestaña y se comparte en paquetes .qroma (ZIP) portables.",
    techniques: ["Subrayado wavy", "Tarjetas de cifras", "Globo speechBubble", "Cero backend"],
    glowA: "#0fad94",
    glowB: "#3b5bdb",
    alt: "Lámina 2: explicación de que Qroma corre solo en el navegador con pastillas del stack tecnológico, 0 servidores propios, 434 archivos TypeScript/TSX, 71 689 líneas de código y garabato con lupa.",
  },
  {
    slug: "03-un-motor",
    style: "Un motor · Cuatro puertas",
    title: "Pantalla, Chat IA, Consola y MCP",
    summary:
      "Las cuatro formas de usar Qroma llaman a los mismos módulos de dibujo, medición, retoque y empaquetado. Los números significan lo mismo en todos lados.",
    techniques: ["Conectores anclados", "Diagrama 4→1", "Mismo motor", "Garabato en equipo"],
    glowA: "#0fad94",
    glowB: "#f7c92b",
    alt: "Lámina 3: fondo turquesa con cuatro tarjetas (Pantalla, Chat IA, Consola y MCP) unidas con conectores a una caja negra de Motor Único y dos garabatos trabajando en equipo.",
  },
  {
    slug: "04-plantilla-y-pieza",
    style: "Documento v1 · Plantilla → pieza",
    title: "Diseña una vez, produce mil",
    summary:
      "Bloquea la estructura en una plantilla y define qué campos (text, asset, crop) pueden cambiar en cada pieza derivada, validada con Zod 4.",
    techniques: ["Flujo plantilla→pieza", "Conectores laterales", "Bloque JSON v1", "Validación Zod 4"],
    glowA: "#ff5a4e",
    glowB: "#f7c92b",
    alt: "Lámina 4: diagrama que conecta una plantilla amarilla con tres piezas derivadas, etiquetas de campos editables (text, asset, crop), ejemplo de JSON v1 y garabato con un plan.",
  },
  {
    slug: "05-catalogo",
    style: "Catálogo · 198 recursos",
    title: "Fotos, recortes y garabatos incluidos",
    summary:
      "198 recursos empaquetados en 6 categorías con fondo detectado, colores dominantes, límites opacos y 7 recortes con zona segura escribible.",
    techniques: ["Gráfica barChart", "Rayado patternFill", "Callout nativo", "76 garabatos"],
    glowA: "#ff5a4e",
    glowB: "#0fad94",
    alt: "Lámina 5: gráfica de barras horizontal con los 198 recursos del catálogo por categoría (76 garabatos, 58 tecnología, 17 collage, 16 memes, 16 estilo de vida, 15 reparación) y garabato con gráfica.",
  },
  {
    slug: "06-formas-y-graficas",
    style: "Infografía · 148 estilos",
    title: "Hasta las gráficas se dibujan solas",
    summary:
      "148 estilos gráficos repartidos en 11 grupos y gráficas paramétricas nativas con dona exacta al 100 % y escala logarítmica para comparar órdenes de magnitud.",
    techniques: ["Dona donutChart", "Escala logarítmica", "11 grupos gráficos", "Datos editables"],
    glowA: "#3b5bdb",
    glowB: "#f7c92b",
    alt: "Lámina 6: gráfica de dona con 148 estilos gráficos en 11 grupos arriba y gráfica de barras en escala logarítmica abajo comparando fondos, marcos, insignias, logos, fuentes y gráficos.",
  },
  {
    slug: "07-tipografia",
    style: "Tipografía · 15 fuentes WOFF2",
    title: "El texto también es una forma",
    summary:
      "15 familias empaquetadas con efectos nativos —arco, extrusión 3D, contorno hueco, degradado, estilo por palabra y sello circular— sin perder edición.",
    techniques: ["textCurve y textExtrude", "textHollow", "Degradado en texto", "style-word"],
    glowA: "#3b5bdb",
    glowB: "#ff5a4e",
    alt: "Lámina 7: fondo azul con seis mosaicos blancos mostrando efectos tipográficos nativos (textCurve, textExtrude, textHollow, gradientFill, style-word y textRing) y un garabato pintando.",
  },
  {
    slug: "08-medir",
    style: "Calidad · Medición automática",
    title: "Qroma se autocorrige antes de entregar",
    summary:
      "Flujo en 4 pasos con línea de tiempo alternada y anillo KPI: qroma_medir vigila 45 tipos de aviso (19 accionables) sobre contraste, recortes y márgenes.",
    techniques: ["Línea de tiempo", "Anillo progressRing", "45 avisos", "Revisión visual"],
    glowA: "#0fad94",
    glowB: "#ff5a4e",
    alt: "Lámina 8: línea de tiempo numerada con los pasos Consultar, Medir, Componer y Revisar, anillo KPI mostrando 19 de 45 avisos accionables y garabato con microscopio.",
  },
  {
    slug: "09-cierre",
    style: "Entrega · PNG, .qroma, PDF y PPTX",
    title: "Entrega editable, de verdad",
    summary:
      "Exporta imágenes finales, paquetes editables o presentaciones con notas, respaldado por 314 casos unitarios, Playwright y código abierto con QR escaneable.",
    techniques: ["QR nativo", "314 pruebas", "PNG · .qroma · PDF · PPTX", "Open source MIT"],
    glowA: "#f7c92b",
    glowB: "#3b5bdb",
    alt: "Lámina 9: cierre amarillo con cuatro tarjetas de formatos (PNG, .qroma, PDF, PPTX), cifra de 314 casos de prueba, tarjeta oscura con código QR al repositorio de GitHub y garabato celebrando.",
  },
];
