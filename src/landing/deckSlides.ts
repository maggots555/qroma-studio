/**
 * Catálogo de la presentación «SIGMA v1.0.0 — Arquitectura y Capacidades» para la portada.
 *
 * `LandingDeck.astro` recorre este arreglo para pintar el proyector 16:9, la barra segmentada,
 * la tira de miniaturas, la cuadrícula general y el diálogo de pantalla completa sin usar React.
 * Todos los archivos viven en `public/assets/landing/presentacion/`:
 * - `<slug>.webp` → lámina a 1600 × 900 px para el proyector y pantalla completa.
 * - `<slug>-mini.webp` → miniatura de 384 × 216 px para la tira inferior y la cuadrícula.
 * - `sigma-arquitectura-y-capacidades.pdf` → documento PDF completo exportado por Qroma Studio.
 */

/** Ficha descriptiva de una lámina dentro de la presentación de ejemplo. */
export interface DeckSlide {
  /** Nombre base de las imágenes WebP dentro de `public/assets/landing/presentacion/`. */
  slug: string;
  /** Capítulo o tema corto que se muestra encima del titular de la ficha. */
  section: string;
  /** Titular visible en la ficha descriptiva debajo del proyector. */
  title: string;
  /** Explicación sencilla de qué capacidad editorial o de datos demuestra la lámina. */
  summary: string;
  /** Capacidades del motor de Qroma que se ven aplicadas en esta lámina. */
  techniques: string[];
  /** Tono dominante del fondo; permite resaltar el ritmo oscuro/claro en la cuadrícula. */
  tone: "dark" | "light";
  /** Color principal del halo ambiental (hex) detrás del proyector. */
  glowA: string;
  /** Color secundario del halo ambiental (hex). */
  glowB: string;
  /** Descripción alternativa para lectores de pantalla. */
  alt: string;
}

/** Carpeta pública donde se alojan las láminas WebP y el PDF descargable. */
export const deckAssetFolder = "/assets/landing/presentacion";

/** Nombre del PDF descargable exportado directamente con Qroma Studio. */
export const deckPdfFile = "sigma-arquitectura-y-capacidades.pdf";

/**
 * Las 12 láminas de SIGMA v1.0.0 en orden de exposición.
 * Alternan fondos oscuros y claros para dar ritmo visual a una presentación técnica de 16:9.
 */
export const deckSlides: DeckSlide[] = [
  {
    slug: "01-portada",
    section: "Portada · 16:9 oscura",
    title: "El sistema operativo del centro de servicio técnico",
    summary:
      "Portada ejecutiva en formato panorámico con cuadrícula sutil, degradado en el titular, 4 tarjetas KPI con acento superior, foto recortada de laptop y barra de stack.",
    techniques: ["Lienzo 16:9", "Titular degradado", "Tarjetas KPI", "Foto recortada"],
    tone: "dark",
    glowA: "#38bdf8",
    glowB: "#0284c7",
    alt: "Lámina 1 de SIGMA: portada oscura con el título «El sistema operativo del centro de servicio técnico y calidad», una laptop y cuatro tarjetas KPI.",
  },
  {
    slug: "02-evolucion-y-escala",
    section: "Historia · 16:9 clara",
    title: "Del inventario en Excel a una plataforma productiva",
    summary:
      "Contraste limpio sobre fondo claro que combina una línea de tiempo horizontal de 5 hitos, gráfica de barras con línea de promedio y dona de composición.",
    techniques: ["Línea de tiempo", "Barras + promedio", "Dona exacta", "Ritmo claro"],
    tone: "light",
    glowA: "#0284c7",
    glowB: "#10b981",
    alt: "Lámina 2 de SIGMA: fondo claro con línea de tiempo de 5 etapas, gráfica de barras de commits por mes y dona de composición del código fuente.",
  },
  {
    slug: "03-arquitectura-docker",
    section: "Infraestructura · 16:9 oscura",
    title: "Una sola infraestructura, 4 países aislados",
    summary:
      "Diagrama técnico con bloques unidos por flechas, tarjetas por país (México, Argentina, Chile y Colombia) con borde lateral de color y panel de notas operativas.",
    techniques: ["Conectores con flecha", "Retícula de 4 países", "Acentos laterales", "Bloques técnicos"],
    tone: "dark",
    glowA: "#10b981",
    glowB: "#0ea5e9",
    alt: "Lámina 3 de SIGMA: diagrama de flujo de infraestructura Docker desde Cloudflare hasta Redis/Celery y cuatro tarjetas de países aislados.",
  },
  {
    slug: "04-modulos-y-disciplina",
    section: "Estructura · 16:9 clara",
    title: "Cinco apps de negocio + un motor de diseño integrado",
    summary:
      "Tabla editorial alineada con encabezados oscuros y etiquetas de capa tipo cápsula, acompañada de una tarjeta oscura de reglas y una gráfica radial de cobertura.",
    techniques: ["Tabla estructurada", "Etiquetas tipo cápsula", "Anillo de progreso", "Contraste alto"],
    tone: "light",
    glowA: "#0ea5e9",
    glowB: "#10b981",
    alt: "Lámina 4 de SIGMA: tabla con seis módulos del sistema y etiquetas de capa, panel oscuro de reglas anti-monolito y anillo de cobertura 8.3/10.",
  },
  {
    slug: "05-flujo-operativo",
    section: "Procesos · 16:9 oscura",
    title: "Flujo operativo de inicio a fin sin puntos ciegos",
    summary:
      "Mapa de procesos en dos filas de 4 etapas conectadas entre sí, columna lateral fija para los 5 roles del piso y nota inferior de flujos paralelos.",
    techniques: ["Flujo en 2 filas", "Nodos conectados", "Panel lateral", "Jerarquía numérica"],
    tone: "dark",
    glowA: "#f59e0b",
    glowB: "#06b6d4",
    alt: "Lámina 5 de SIGMA: diagrama de flujo operativo de 8 pasos en dos filas con conectores de colores y columna lateral con cinco roles.",
  },
  {
    slug: "06-ia-practica",
    section: "Inteligencia artificial · 16:9 clara",
    title: "IA aplicada al diagnóstico, visión estética y analítica",
    summary:
      "Cuadrícula 2×2 de tarjetas claras con iconos vectoriales de color junto a un panel vertical oscuro que enmarca un retrato recortado con nota fail-safe.",
    techniques: ["Iconos vectoriales", "Retrato recortado", "Cuadrícula 2×2", "Panel asimétrico"],
    tone: "light",
    glowA: "#0ea5e9",
    glowB: "#f59e0b",
    alt: "Lámina 6 de SIGMA: cuatro tarjetas sobre voz, inspección visual, ML predictivo y sentimiento junto a un retrato oscuro de una técnica.",
  },
  {
    slug: "07-portal-cliente",
    section: "Experiencia · 16:9 oscura",
    title: "Portal de seguimiento vivo, chat IA y autofacturación",
    summary:
      "Composición tipo ficha de producto con teléfono recortado a la izquierda, dos tarjetas de funciones arriba y un bloque destacado de facturación PUE abajo.",
    techniques: ["Mockup de teléfono", "Bloques modulares", "Acento amarillo", "Iconos de interfaz"],
    tone: "dark",
    glowA: "#38bdf8",
    glowB: "#f59e0b",
    alt: "Lámina 7 de SIGMA: portal de seguimiento en fondo oscuro con un smartphone a la izquierda y tarjetas sobre chat IA, galería y autofacturación.",
  },
  {
    slug: "08-pwa-y-embudo",
    section: "Movilidad · 16:9 clara",
    title: "Ecosistema dual PWA y notificaciones push",
    summary:
      "Dos columnas comparativas en blanco (canal interno y canal público) que rematan en un panel oscuro con una gráfica de embudo vectorial y porcentajes de paso.",
    techniques: ["Gráfica de embudo", "Comparativa dual", "Etiquetas de paso", "Panel mixto"],
    tone: "light",
    glowA: "#0284c7",
    glowB: "#10b981",
    alt: "Lámina 8 de SIGMA: comparación entre PWA Staff y PWA Cliente junto a un embudo oscuro que va de 100 % en enlace QR hasta 34 % en encuesta.",
  },
  {
    slug: "09-pipeline-multimedia",
    section: "Multimedia · 16:9 oscura",
    title: "Galería, compresión inteligente y Video Rewind",
    summary:
      "Fondo oscuro con patrón de puntos, tubería de 4 etapas conectadas, gráfica de barras horizontales apiladas (peso final vs espacio ahorrado) y recorte de hardware.",
    techniques: ["Barras apiladas", "Patrón de puntos", "Pipeline horizontal", "Foto de hardware"],
    tone: "dark",
    glowA: "#06b6d4",
    glowB: "#10b981",
    alt: "Lámina 9 de SIGMA: proceso multimedia en cuatro pasos, barras apiladas de ahorro de espacio y fotografía recortada de una tarjeta madre.",
  },
  {
    slug: "10-qroma-integrado",
    section: "Diseño integrado · 16:9 clara",
    title: "Sistema de publicidad y estudio de diseño Qroma",
    summary:
      "Lámina meta que combina dos tarjetas claras a la izquierda con un gran panel oscuro destacando que esta misma presentación de 12 láminas fue compuesta 100 % con Qroma.",
    techniques: ["Distintivo contorno", "Retrato recortado", "Tarjetas anidadas", "Hecho en Qroma"],
    tone: "light",
    glowA: "#0ea5e9",
    glowB: "#f59e0b",
    alt: "Lámina 10 de SIGMA: dos tarjetas de campañas a la izquierda y panel oscuro sobre Qroma Studio embebido en /diseno/ con una persona usando laptop.",
  },
  {
    slug: "11-kpis-y-reportes",
    section: "Analítica · 16:9 oscura",
    title: "KPIs en vivo, encuestas y reportes automáticos",
    summary:
      "Gráfica de líneas multiserie comparando cumplimiento SLA contra incidencias, calificación con estrellas vectoriales y pie de tres columnas para correos automáticos.",
    techniques: ["Líneas multiserie", "Estrellas vectoriales", "3 columnas", "Tablero ejecutivo"],
    tone: "dark",
    glowA: "#f59e0b",
    glowB: "#38bdf8",
    alt: "Lámina 11 de SIGMA: gráfica de líneas de cumplimiento SLA vs incidencias, bloque de estrellas NPS y resumen inferior de reportes automáticos.",
  },
  {
    slug: "12-resumen-y-qr",
    section: "Cierre · 16:9 oscura",
    title: "SIGMA convierte la operación diaria en datos",
    summary:
      "Cierre ejecutivo con patrón geométrico de hexágonos, 4 tarjetas de resumen en cuadrícula 2×2 y un código QR vectorial nativo listo para escanear hacia el repositorio.",
    techniques: ["QR ISO/IEC 18004", "Patrón hexagonal", "Cuadrícula 2×2", "Enlace clicable"],
    tone: "dark",
    glowA: "#10b981",
    glowB: "#38bdf8",
    alt: "Lámina 12 de SIGMA: cierre ejecutivo con cuatro bloques de resumen y un código QR grande en tarjeta blanca que enlaza al repositorio oficial.",
  },
];
