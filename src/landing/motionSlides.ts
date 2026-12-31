/**
 * Catálogo de capítulos y archivos de la sección «Qroma en movimiento».
 *
 * Reúne el video maestro (exportado directamente desde el motor de Qroma) y sus
 * 9 escenas editables (`.qroma`) con las marcas de tiempo exactas donde empieza cada
 * capítulo, para sincronizar la ficha lateral y la tira de capítulos clicables.
 */

/** Ficha de un capítulo dentro del video de demostración de animación. */
export interface MotionChapter {
  /** Identificador base del archivo (`<slug>.qroma` y `<slug>-mini.webp`). */
  slug: string;
  /** Segundo exacto donde inicia la escena dentro del video maestro. */
  startSec: number;
  /** Segundo aproximado donde termina la escena (sirve para la barra de capítulos). */
  endSec: number;
  /** Etiqueta corta del bloque temático (aparece junto al número de escena). */
  style: string;
  /** Título breve de la escena. */
  title: string;
  /** Explicación concisa de lo que demuestra esa escena del motor de animación. */
  summary: string;
  /** Pastillas técnicas con las capacidades concretas de Qroma que usa la escena. */
  techniques: string[];
  /** Color principal para el halo de fondo y el degradado mientras corre este capítulo. */
  glowA: string;
  /** Color secundario del halo ambiental. */
  glowB: string;
  /** Descripción accesible para la miniatura del capítulo. */
  alt: string;
}

/** Carpeta pública donde viven el MP4, el póster WebP, las miniaturas y los 9 `.qroma`. */
export const motionAssetFolder = "/assets/landing/en-movimiento";

/** Archivo de video principal en proporción 4:5 (864 × 1080, H.264 + AAC con faststart). */
export const motionVideoFile = "qroma-en-movimiento.mp4";

/** Imagen de portada que se pinta antes de reproducir el video (`preload="none"`). */
export const motionPosterFile = "poster.webp";

/** Duración total del video maestro en segundos (1:45). */
export const motionDurationSec = 105.26;

/**
 * Capítulos del video «Qroma en movimiento» en orden cronológico.
 *
 * Los consume `LandingMotion.astro` (render estático) y `motionShowcase.ts` (sincronización
 * en vivo con `video.currentTime`). Cada escena coincide con un archivo `.qroma` editable.
 */
export const motionChapters: MotionChapter[] = [
  {
    slug: "01-portada-qroma-en-movimiento",
    startSec: 0,
    endSec: 10.4,
    style: "Portada · Motor de animación",
    title: "Qroma en movimiento",
    summary:
      "Un motor declarativo que da vida a capas, gráficas, textos y fotos sin calcular un solo milisegundo a mano. Todo lo que ves —y escuchas— sale directo de Qroma.",
    techniques: ["Motor declarativo", "Sello giratorio", "Audio integrado", "4:5 nativo"],
    glowA: "#7c3aed",
    glowB: "#facc15",
    alt: "Escena 1: portada morada de Qroma en movimiento con sello circular, tarjeta a mano alzada y garabato cantando.",
  },
  {
    slug: "02-coreografia-declarativa",
    startSec: 10.4,
    endSec: 23.9,
    style: "Coreografía · Entrada, bucle y cierre",
    title: "Sin milisegundos a mano",
    summary:
      "Cada capa elige su entrada (15 efectos), orden de paso (0 a 20), bucle idle (7 estilos) y salida (10 cierres). El reloj determinista calcula todo igual en lienzo y MP4.",
    techniques: ["choreograph en 1 clic", "feel suave/ágil/elástico", "15 entradas · 7 bucles", "textMarquee"],
    glowA: "#0fad94",
    glowB: "#f59e0b",
    alt: "Escena 2: esquema en tres pasos (entrada, idle y salida) con cinta en movimiento inferior y garabato reloj.",
  },
  {
    slug: "03-tipografia-cinetica-y-grupos",
    startSec: 23.9,
    endSec: 36.0,
    style: "Tipografía cinética · Grupos",
    title: "Letras y grupos que cobran vida",
    summary:
      "Cinco revelados de texto (words, lines, highlight, maskUp y typewriter), conteo KPI countUp que respeta signos y decimales, y grupos rígidos o en cascada.",
    techniques: ["textReveal: words/typewriter", "Subrayado highlight", "KPI countUp", "group.motion stagger"],
    glowA: "#2563eb",
    glowB: "#facc15",
    alt: "Escena 3: tarjetas con ejemplos de revelado por palabra, resaltado, máquina de escribir, contador +248.5 % y grupo animado.",
  },
  {
    slug: "04-datos-vivos-y-countup",
    startSec: 36.0,
    endSec: 47.1,
    style: "Datos vivos · Barras y tablas",
    title: "15 gráficas y tablas que se dibujan solas",
    summary:
      "Las barras, anillos de progreso, conectores y tablas nativas cobran vida con un solo interruptor (dataReveal), manteniendo los datos 100 % editables.",
    techniques: ["barChart + dataReveal", "Tablas fila por fila", "progressRing vivo", "Conectores drawStroke"],
    glowA: "#ef4444",
    glowB: "#10b981",
    alt: "Escena 4: catálogo de movimiento en gráfica de barras horizontales, anillo KPI 100 % y tabla de efectos vivos.",
  },
  {
    slug: "05-mas-graficas-nativas-en-movimiento",
    startSec: 47.1,
    endSec: 58.9,
    style: "Infografía viva · Paramétricas",
    title: "Dona, embudo, líneas y matriz 10×10 vivos",
    summary:
      "Gráficas de dona, multilínea, embudo de conversión, waffle 10×10 y estrellas de valoración comparten el mismo interruptor dataReveal sin recrear nada.",
    techniques: ["donutChart vivo", "multiLine animada", "funnelChart", "waffleChart + ratingStars"],
    glowA: "#10b981",
    glowB: "#facc15",
    alt: "Escena 5: cuatro gráficas animadas sobre fondo verde esmeralda: dona, líneas, embudo y matriz waffle 10 por 10.",
  },
  {
    slug: "06-camara-ken-burns-y-fotos",
    startSec: 58.9,
    endSec: 67.6,
    style: "Cámara · Ken Burns auditado",
    title: "Tus fotos también tienen cámara",
    summary:
      "Siete movimientos Ken Burns dentro de marcos 35 mm o Polaroid, con zonas protegidas (photoKeepZones) que avisan antes de renderizar si el encuadre recorta al sujeto.",
    techniques: ["7 movimientos Ken Burns", "Marcos Polaroid y 35 mm", "photoKeepZones", "Auditoría de encuadre"],
    glowA: "#38bdf8",
    glowB: "#3b82f6",
    alt: "Escena 6: fotografía de cámara y cachorro en marco Polaroid con zoom cinematográfico suave y auditoría de zonas seguras.",
  },
  {
    slug: "07-fondos-vivos-storyboard-y-ritmo",
    startSec: 67.6,
    endSec: 80.8,
    style: "Ritmo · Storyboard automático",
    title: "Ritmo inteligente, sin adivinar",
    summary:
      "Antes de renderizar el primer segundo, Qroma genera un storyboard de 4 cuadros, calcula la pausa de lectura con autoHold y sincroniza fondos vivos en bucle perfecto.",
    techniques: ["Storyboard 4 cuadros", "Fondos breathe/drift/flow", "autoHold inteligente", "4 avisos de ritmo"],
    glowA: "#f97316",
    glowB: "#fbbf24",
    alt: "Escena 7: línea de storyboard de cuatro cuadros (inicio, desarrollo, asentado y cierre) sobre fondo coral con fondos vivos.",
  },
  {
    slug: "08-editor-remaster-y-atajos",
    startSec: 80.8,
    endSec: 92.7,
    style: "Flujo · Editor y remaster",
    title: "Control en Editor, remaster y 4 puertas",
    summary:
      "Línea de tiempo plegable con arrastre de pasos, animación en lote y remasterización de cualquier .qroma estático viejo sin tocar el archivo original.",
    techniques: ["Línea de tiempo visual", "Remaster en serie", "Copiar/pegar animación", "4 puertas · 1 motor"],
    glowA: "#14b8a6",
    glowB: "#3b82f6",
    alt: "Escena 8: diagrama de remasterización de .qroma estático a animado y tarjetas con funciones del editor visual y atajos.",
  },
  {
    slug: "09-video-audio-offline-y-qroma",
    startSec: 92.7,
    endSec: motionDurationSec,
    style: "Exportación · Video, audio y .qroma",
    title: "Video, música y .qroma en un solo clic",
    summary:
      "Exporta MP4 (H.264 + AAC), WebM o GIF con 7 pistas generativas sin copyright, micro-SFX sincronizados y 8 transiciones entre láminas. Todo 100 % offline.",
    techniques: ["MP4 · WebM · GIF", "7 músicas offline", "Micro-SFX sincronizados", "8 transiciones"],
    glowA: "#facc15",
    glowB: "#ec4899",
    alt: "Escena 9: tarjetas de exportación MP4, WebM y GIF, lista de 7 músicas offline y código QR para probar Qroma en el navegador.",
  },
];
