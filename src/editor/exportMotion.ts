import { summarizeDocumentMotion } from "./layerMotion";
import type { TemplateDocument } from "./model";

/**
 * Planificador puro y metadatos compartidos para la exportación animada (WebM y GIF).
 *
 * Acepta un arreglo de documentos (`docs[]`) desde Fase 1 (donde se pasa una lámina `[doc]`),
 * dejando listo el contrato de línea de tiempo por cuadros para encadenar series completas
 * con transiciones entre láminas en la Fase 2 sin reescribir los codificadores.
 */

/** Formatos animados soportados en Fase 1 de Qroma Studio. */
export const motionExportFormats = ["webm", "gif"] as const;
export type MotionExportFormat = (typeof motionExportFormats)[number];

/** Metadatos compartidos entre el diálogo del navegador, el CLI y el MCP. */
export const motionExportFormatMeta: Record<MotionExportFormat, {
  label: string;
  extension: string;
  mime: string;
  defaultFps: number;
  fpsOptions: readonly number[];
  defaultMaxDimension: number;
  maxDimensionOptions: readonly number[];
}> = {
  webm: {
    label: "WebM",
    extension: "webm",
    mime: "video/webm",
    defaultFps: 30,
    fpsOptions: [24, 30],
    defaultMaxDimension: 1080,
    maxDimensionOptions: [720, 1080],
  },
  gif: {
    label: "GIF",
    extension: "gif",
    mime: "image/gif",
    defaultFps: 15,
    fpsOptions: [12, 15],
    defaultMaxDimension: 640,
    maxDimensionOptions: [480, 640],
  },
};

/** Límites seguros de FPS y resolución para evitar agotar memoria en el navegador. */
export const motionExportLimits = {
  fps: { min: 6, max: 60 },
  maxDimension: { min: 240, max: 1920 },
  /** Tope de cuadros por exportación en Fase 1 (p. ej. 15 s × 30 fps = 450 cuadros). */
  maxFrames: 600,
  /** Duración de respaldo en ms si una lámina dentro de una serie futura no tuviera animaciones propias. */
  staticSlideHoldMs: 2400,
} as const;

/** Instante determinista a capturar en la línea de tiempo del clip animado. */
export type MotionTimelineFrame = {
  /** Índice de la lámina dentro de `docs[]` (siempre 0 en Fase 1 de una sola lámina). */
  slideIndex: number;
  /** Índice global del cuadro en el archivo final (`0..totalFrames - 1`). */
  frameIndex: number;
  /** Tiempo local dentro de esa lámina en milisegundos (`0..slideDurationMs`). */
  slideTimeMs: number;
  /** Marca de tiempo acumulada del archivo de salida en microsegundos (para WebCodecs). */
  timestampUs: number;
  /** Duración exacta del cuadro en microsegundos. */
  durationUs: number;
  /** Duración exacta del cuadro en milisegundos (para GIF). */
  delayMs: number;
};

/** Plan completo de exportación calculado antes de abrir el renderizador Konva. */
export type MotionExportPlan = {
  format: MotionExportFormat;
  width: number;
  height: number;
  fps: number;
  totalDurationMs: number;
  frames: MotionTimelineFrame[];
};

/** Arma un nombre de archivo seguro para el video WebM o GIF descargado. */
export function motionExportFileName(baseName: string, format: MotionExportFormat): string {
  const cleaned = baseName
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 120) || "Animacion";
  return `${cleaned}.${motionExportFormatMeta[format].extension}`;
}

/**
 * Calcula dimensiones proporcionales acotadas a `maxDimension`.
 * Para WebM redondea siempre a enteros pares (`>= 2`) porque VP8/VP9 trabajan en macrobloques YUV 4:2:0.
 */
export function planMotionExportDimensions(
  sourceWidth: number,
  sourceHeight: number,
  format: MotionExportFormat,
  maxDimension?: number,
): { width: number; height: number } {
  const w = Math.max(2, Math.round(sourceWidth));
  const h = Math.max(2, Math.round(sourceHeight));
  const limit = Math.max(
    motionExportLimits.maxDimension.min,
    Math.min(motionExportLimits.maxDimension.max, Math.round(maxDimension ?? motionExportFormatMeta[format].defaultMaxDimension)),
  );
  const longest = Math.max(w, h);
  const scale = longest > limit ? limit / longest : 1;
  let outW = Math.max(2, Math.round(w * scale));
  let outH = Math.max(2, Math.round(h * scale));
  if (format === "webm") {
    // Asegura ancho y alto pares para compatibilidad estricta con YUV 4:2:0 en VideoEncoder.
    if (outW % 2 !== 0) outW = Math.max(2, outW - 1);
    if (outH % 2 !== 0) outH = Math.max(2, outH - 1);
  }
  return { width: outW, height: outH };
}

/**
 * Genera la lista determinista de cuadros (`t = 0, Δt, 2Δt ...`) para uno o varios documentos.
 * Valida que haya al menos una lámina animada y que el total de cuadros respete los límites seguros.
 */
export function planMotionExportTimeline(
  docs: readonly TemplateDocument[],
  options: {
    format: MotionExportFormat;
    fps?: number;
    maxDimension?: number;
  },
): MotionExportPlan {
  if (!docs.length) {
    throw Error("Selecciona al menos una lámina para exportar la animación.");
  }
  const meta = motionExportFormatMeta[options.format];
  const fps = Math.max(
    motionExportLimits.fps.min,
    Math.min(motionExportLimits.fps.max, Math.round(options.fps ?? meta.defaultFps)),
  );

  const summaries = docs.map((doc) => summarizeDocumentMotion(doc));
  const hasAnyMotion = summaries.some((summary) => summary.animatedLayers > 0 && summary.totalDurationMs > 0);
  if (!hasAnyMotion) {
    throw Error("Agrega al menos una animación en alguna capa antes de exportar WebM o GIF.");
  }

  const { width, height } = planMotionExportDimensions(
    docs[0].width,
    docs[0].height,
    options.format,
    options.maxDimension,
  );

  const frameDurationMs = 1000 / fps;
  const frameDurationUs = Math.round(1_000_000 / fps);
  const frames: MotionTimelineFrame[] = [];
  let accumulatedMs = 0;

  for (let slideIndex = 0; slideIndex < docs.length; slideIndex += 1) {
    const summary = summaries[slideIndex];
    const slideDurationMs = summary.totalDurationMs > 0
      ? summary.totalDurationMs
      : motionExportLimits.staticSlideHoldMs;
    const slideFrames = Math.max(1, Math.round((slideDurationMs / 1000) * fps));

    for (let localIdx = 0; localIdx < slideFrames; localIdx += 1) {
      if (frames.length >= motionExportLimits.maxFrames) {
        throw Error(`La animación supera el máximo de ${motionExportLimits.maxFrames} cuadros. Reduce los pasos o baja los FPS.`);
      }
      // En bucles `idle` puros evita repetir el último cuadro idéntico a t=0 para que el ciclo cierre fluido.
      const slideTimeMs = summary.loopable
        ? (localIdx / slideFrames) * slideDurationMs
        : Math.min(slideDurationMs, localIdx * frameDurationMs);
      const frameIndex = frames.length;
      frames.push({
        slideIndex,
        frameIndex,
        slideTimeMs,
        timestampUs: frameIndex * frameDurationUs,
        durationUs: frameDurationUs,
        delayMs: frameDurationMs,
      });
    }
    accumulatedMs += slideDurationMs;
  }

  return {
    format: options.format,
    width,
    height,
    fps,
    totalDurationMs: accumulatedMs,
    frames,
  };
}

/**
 * Estima una tasa de bits equilibrada para WebM (VP8/VP9) según el área en píxeles y los FPS,
 * conservando bordes tipográficos nítidos sin inflar innecesariamente el archivo.
 */
export function recommendedWebmBitrate(width: number, height: number, fps: number): number {
  const pixelsPerSec = width * height * fps;
  // ~0.16 bits por píxel ofrece excelente nitidez en textos y gráficas vectoriales.
  return Math.max(1_200_000, Math.min(8_000_000, Math.round(pixelsPerSec * 0.16)));
}
