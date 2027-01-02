import type { PptxTransition } from "./deckSourcePlan";
import { applyExportSpeedMultiplier, resolveDocumentFeel, resolveDocumentSpeed } from "./documentMotion";
import { planDeckExportSlides } from "./exportDeck";
import { documentHasMotion, motionTiming, summarizeDocumentMotion } from "./layerMotion";
import type { TemplateDocument } from "./model";
import { motionTransitionDurationMs, type SlideTransitionSpec } from "./motionTransitions";
import {
  recommendedAudioBitrate,
  recommendedVideoBitrate,
  type MotionVideoQuality,
} from "./motionVideoQuality";
import { resolveEffectiveSlidePptxTiming, type SlidePptxTimingOverride } from "./slidePptxTiming";

/**
 * Planificador puro y metadatos compartidos para la exportación animada (WebM y GIF).
 *
 * Soporta tanto una lámina individual (`[doc]`) como series o carruseles completos (`docs[]`)
 * con transiciones nativas entre láminas (`none`, `fade`, `push`, `wipe`) y pausas configurables,
 * compartiendo exactamente la misma matemática entre el Editor, el CLI y el MCP.
 */

/** Formatos animados soportados en Qroma Studio. */
export const motionExportFormats = ["mp4", "webm", "gif"] as const;
export type MotionExportFormat = (typeof motionExportFormats)[number];

/** Atajo rápido de exportación listo para redes sociales, mensajería o web. */
export type MotionExportQuickPreset = {
  id: "reels" | "whatsapp" | "gif";
  label: string;
  hint: string;
  format: MotionExportFormat;
  fps: number;
  maxDimension: number;
  videoQuality?: MotionVideoQuality;
};

/** 3 presets de 1 clic para configurar formato, fluidez, resolución y calidad sin bloquear ajustes manuales. */
export const motionExportQuickPresets: readonly MotionExportQuickPreset[] = [
  { id: "reels", label: "Reels / TikTok", hint: "MP4 30 fps · 1080 px", format: "mp4", fps: 30, maxDimension: 1080, videoQuality: "estandar" },
  { id: "whatsapp", label: "WhatsApp ligero", hint: "MP4 24 fps · 720 px · ligero", format: "mp4", fps: 24, maxDimension: 720, videoQuality: "ligera" },
  { id: "gif", label: "GIF compacto", hint: "GIF 15 fps · 480 px", format: "gif", fps: 15, maxDimension: 480 },
];

/**
 * Resuelve la configuración efectiva de un atajo rápido según las capacidades reales del navegador
 * (cayendo de MP4 a WebM o GIF si el navegador no soporta WebCodecs H.264).
 */
export function resolveQuickExportPreset(
  preset: MotionExportQuickPreset,
  caps: { mp4Supported: boolean; webmSupported: boolean },
): { format: MotionExportFormat; fps: number; maxDimension: number; videoQuality?: MotionVideoQuality } {
  const quality: MotionVideoQuality = preset.videoQuality ?? "estandar";
  if (preset.format === "mp4" && !caps.mp4Supported) {
    if (caps.webmSupported) return { format: "webm", fps: preset.fps, maxDimension: preset.maxDimension, videoQuality: quality };
    // En respaldo a GIF acota FPS al máximo seleccionable del diálogo (`15 fps`) para conservar coherencia visual y tope de cuadros.
    return { format: "gif", fps: Math.min(motionExportFormatMeta.gif.defaultFps, preset.fps), maxDimension: Math.min(640, preset.maxDimension) };
  }
  return preset.format === "gif"
    ? { format: preset.format, fps: preset.fps, maxDimension: preset.maxDimension }
    : { format: preset.format, fps: preset.fps, maxDimension: preset.maxDimension, videoQuality: quality };
}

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
  mp4: {
    label: "MP4",
    extension: "mp4",
    mime: "video/mp4",
    defaultFps: 30,
    fpsOptions: [24, 30],
    defaultMaxDimension: 1080,
    maxDimensionOptions: [720, 1080],
  },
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

/** Límites seguros de FPS, resolución y cuadros para evitar agotar memoria en el navegador o IPC. */
export const motionExportLimits = {
  fps: { min: 6, max: 60 },
  maxDimension: { min: 240, max: 1920 },
  /**
   * Tope de cuadros para MP4/WebM (5 min a 30 fps / 6.25 min a 24 fps = 9,000 cuadros).
   * Cubre presentaciones largas de 12+ láminas manteniéndose debajo de los techos de RAM y base64 en V8.
   */
  maxFrames: 9000,
  /** Umbral orientativo no bloqueante (60 s a 30 fps): a partir de aquí el diálogo sugiere bajar a 24 fps. */
  softWarningFrames: 1800,
  /** Tope de cuadros para GIF (24 s a 15 fps = 360 cuadros; conserva buffers RGBA sin comprimir en RAM). */
  maxGifFrames: 360,
  /** Duración de respaldo en ms para una lámina estática dentro de una serie cuando no fija `autoAdvanceSeconds`. */
  staticSlideHoldMs: 2400,
  /** Pausa mínima al respetar un `autoAdvanceSeconds` explícito en video/GIF. */
  minSlideDurationMs: 500,
} as const;

/** Devuelve el tope máximo de cuadros admitido para el formato solicitado. */
export function maxFramesForMotionFormat(format: MotionExportFormat): number {
  return format === "gif" ? motionExportLimits.maxGifFrames : motionExportLimits.maxFrames;
}

/** Instante determinista a capturar en la línea de tiempo del clip animado. */
export type MotionTimelineFrame = {
  /** Índice de la lámina dentro de `docs[]`. */
  slideIndex: number;
  /** Índice global del cuadro en el archivo final (`0..totalFrames - 1`). */
  frameIndex: number;
  /** Tiempo local dentro de esa lámina en milisegundos (`0..slideDurationMs`). */
  slideTimeMs: number;
  /** Duración efectiva total de esa lámina en milisegundos (permite evaluar salidas `exit` al cierre). */
  slideDurationMs: number;
  /** Marca de tiempo acumulada del archivo de salida en microsegundos (para WebCodecs). */
  timestampUs: number;
  /** Duración exacta del cuadro en microsegundos. */
  durationUs: number;
  /** Duración exacta del cuadro en milisegundos (para GIF). */
  delayMs: number;
  /** Transición opcional contra la instantánea final de la lámina anterior (`slideIndex > 0`). */
  transition?: SlideTransitionSpec;
};

/** Resumen planificado por lámina dentro de una exportación animada de una o varias láminas. */
export type MotionExportSlideSummary = {
  index: number;
  durationMs: number;
  transition: PptxTransition;
  animatedLayers: number;
  animatedGroups?: number;
};

/** Plan completo de exportación calculado antes de abrir el renderizador Konva. */
export type MotionExportPlan = {
  format: MotionExportFormat;
  width: number;
  height: number;
  fps: number;
  totalDurationMs: number;
  slideCount: number;
  slides: MotionExportSlideSummary[];
  frames: MotionTimelineFrame[];
};

/** Opciones de planificación compartidas entre navegador, CLI y MCP. */
export type MotionExportPlanOptions = {
  format: MotionExportFormat;
  fps?: number;
  maxDimension?: number;
  /** Transición por defecto entre láminas de una serie cuando la lámina no fija una propia. */
  transition?: PptxTransition;
  /** Pausa opcional en segundos por lámina cuando la lámina no fija `autoAdvanceSeconds` propio. */
  autoAdvanceSeconds?: number;
  /** Sobrescrituras por id de documento elegidas en el diálogo del navegador. */
  slideOverrides?: Readonly<Record<string, SlidePptxTimingOverride>>;
  /** Multiplicador temporal opcional de ritmo (`0.5..2`) aplicado a todas las láminas al exportar. */
  speedMultiplier?: number;
  /** Permite planificar una lámina estática aislada (usado al exportar «un clip por lámina» en series mixtas). */
  allowStaticSingle?: boolean;
};

/** Plan de alcance para abrir el diálogo de exportación WebM/GIF desde el editor. */
export type MotionExportSlidesPlan = {
  title: string;
  isSeries: boolean;
  slides: TemplateDocument[];
  /** true cuando el documento abierto tiene al menos una capa animada visible. */
  currentHasMotion: boolean;
  /** true cuando alguna lámina de la serie tiene al menos una capa animada visible. */
  seriesHasMotion: boolean;
  /** true cuando procede habilitar el botón WebM/GIF (lámina animada o serie de 2+ láminas). */
  canExport: boolean;
};

/**
 * Decide qué láminas iniciales ofrece el diálogo de exportación WebM/GIF y si la acción
 * debe estar habilitada para el documento abierto (una lámina animada o cualquier serie de 2+ láminas).
 */
export function planMotionExportSlides(
  current: TemplateDocument,
  catalog: readonly TemplateDocument[],
): MotionExportSlidesPlan {
  const deck = planDeckExportSlides(current, catalog);
  const currentHasMotion = documentHasMotion(current);
  const seriesHasMotion = deck.slides.some((slide) => documentHasMotion(slide));
  return {
    title: deck.title,
    isSeries: deck.isSeries,
    slides: deck.slides,
    currentHasMotion,
    seriesHasMotion,
    canExport: currentHasMotion || deck.isSeries,
  };
}

/**
 * Arma un nombre de archivo slug limpio y seguro (ASCII en minúsculas separado por guiones)
 * para el video MP4/WebM o GIF exportado desde el Editor, CLI o MCP, evitando espacios,
 * acentos o signos como `·` que complican enlaces web y scripts.
 */
export function motionExportFileName(baseName: string, format: MotionExportFormat): string {
  const slug = baseName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 110) || "animacion";
  return `${slug}.${motionExportFormatMeta[format].extension}`;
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
  const rawLimit = maxDimension !== undefined && Number.isFinite(maxDimension)
    ? maxDimension
    : motionExportFormatMeta[format].defaultMaxDimension;
  const limit = Math.max(
    motionExportLimits.maxDimension.min,
    Math.min(motionExportLimits.maxDimension.max, Math.round(rawLimit)),
  );
  const longest = Math.max(w, h);
  const scale = longest > limit ? limit / longest : 1;
  let outW = Math.max(2, Math.round(w * scale));
  let outH = Math.max(2, Math.round(h * scale));
  if (format === "webm" || format === "mp4") {
    // Asegura ancho y alto pares para compatibilidad estricta con YUV 4:2:0 en H.264 y VP8/VP9.
    if (outW % 2 !== 0) outW = Math.max(2, outW - 1);
    if (outH % 2 !== 0) outH = Math.max(2, outH - 1);
  }
  return { width: outW, height: outH };
}

/**
 * Resuelve la duración en milisegundos de una lámina dentro del clip final.
 * Si hay `autoAdvanceSeconds` explícito, lo respeta acotado a `0.5..30 s` y garantiza
 * completar al menos las entradas de una sola vez (`entranceEndMs + 300 ms`) para no cortar gráficas a medias.
 */
export function resolveSlideDurationMs(
  summary: ReturnType<typeof summarizeDocumentMotion>,
  autoAdvanceSeconds: number | undefined,
): number {
  if (autoAdvanceSeconds !== undefined && Number.isFinite(autoAdvanceSeconds)) {
    const requestedMs = Math.max(
      motionExportLimits.minSlideDurationMs,
      Math.min(motionTiming.maxDurationMs, Math.round(autoAdvanceSeconds * 1000)),
    );
    if (summary.entranceEndMs > 0) {
      return Math.max(requestedMs, Math.min(motionTiming.maxDurationMs, summary.entranceEndMs + 300));
    }
    return requestedMs;
  }
  return summary.totalDurationMs > 0
    ? summary.totalDurationMs
    : motionExportLimits.staticSlideHoldMs;
}

/**
 * Genera la lista determinista de cuadros (`t = 0, Δt, 2Δt ...`) para uno o varios documentos.
 * - En una sola lámina exige al menos una capa animada visible (`layer.motion`).
 * - En series de 2+ láminas admite láminas animadas, estáticas o mixtas enlazadas con transiciones.
 */
export function planMotionExportTimeline(
  docs: readonly TemplateDocument[],
  options: MotionExportPlanOptions,
): MotionExportPlan {
  if (!docs.length) {
    throw Error("Selecciona al menos una lámina para exportar la animación.");
  }
  const meta = motionExportFormatMeta[options.format];
  const rawFps = options.fps !== undefined && Number.isFinite(options.fps)
    ? options.fps
    : meta.defaultFps;
  const fps = Math.max(
    motionExportLimits.fps.min,
    Math.min(motionExportLimits.fps.max, Math.round(rawFps)),
  );

  const effectiveDocs = options.speedMultiplier !== undefined
    ? docs.map((doc) => applyExportSpeedMultiplier(doc, options.speedMultiplier))
    : docs;
  const summaries = effectiveDocs.map((doc) => summarizeDocumentMotion(doc));
  const hasAnyMotion = summaries.some((summary) => summary.totalDurationMs > 0);
  if (effectiveDocs.length === 1 && !hasAnyMotion && !options.allowStaticSingle) {
    throw Error("Agrega al menos una animación en alguna capa antes de exportar video o GIF.");
  }

  const { width, height } = planMotionExportDimensions(
    effectiveDocs[0].width,
    effectiveDocs[0].height,
    options.format,
    options.maxDimension,
  );

  const maxFrames = maxFramesForMotionFormat(options.format);
  const frameDurationMs = 1000 / fps;
  const defaultTransition: PptxTransition = options.transition ?? "none";
  const frames: MotionTimelineFrame[] = [];
  const slides: MotionExportSlideSummary[] = [];
  let accumulatedMs = 0;

  for (let slideIndex = 0; slideIndex < effectiveDocs.length; slideIndex += 1) {
    const doc = effectiveDocs[slideIndex];
    const summary = summaries[slideIndex];
    // Prioridad idéntica a PPTX: override del diálogo > metadato en `doc.series` > valor global.
    const timing = resolveEffectiveSlidePptxTiming(
      options.slideOverrides?.[doc.id],
      doc.series,
      { transition: defaultTransition, autoAdvanceSeconds: options.autoAdvanceSeconds },
    );
    // La primera lámina no tiene predecesora, por lo que siempre arranca limpia sin transición de entrada.
    const effectiveTransition: PptxTransition = slideIndex === 0 ? "none" : timing.transition;
    const slideDurationMs = resolveSlideDurationMs(summary, timing.autoAdvanceSeconds);
    const slideFrames = Math.max(1, Math.round((slideDurationMs / 1000) * fps));

    // Ventana de transición escalada al ritmo global de la lámina y acotada a 45 % para que siempre se lea completa.
    const scaledTransitionBaseMs = Math.round(motionTransitionDurationMs / resolveDocumentSpeed(doc.motion));
    const transitionMs = effectiveTransition !== "none"
      ? Math.min(scaledTransitionBaseMs, Math.round(slideDurationMs * 0.45))
      : 0;
    const transitionFrames = effectiveTransition !== "none" && slideFrames > 1
      ? Math.min(slideFrames - 1, Math.max(1, Math.round((transitionMs / 1000) * fps)))
      : 0;

    for (let localIdx = 0; localIdx < slideFrames; localIdx += 1) {
      if (frames.length >= maxFrames) {
        const hint = options.format === "gif"
          ? `La animación supera el máximo de ${maxFrames} cuadros para GIF. Baja los FPS, acorta la serie o exporta en MP4/WebM.`
          : `La animación supera el máximo de ${maxFrames} cuadros. Reduce láminas, acorta tiempos o baja los FPS.`;
        throw Error(hint);
      }
      // En bucles `idle` puros de una sola lámina evita repetir el último cuadro idéntico a t=0;
      // en el resto de láminas el último cuadro alcanza exactamente `slideDurationMs` para cerrar salidas `exit` a opacidad 0.
      const useSeamlessLoop = docs.length === 1 && summary.loopable;
      const slideTimeMs = useSeamlessLoop
        ? (localIdx / slideFrames) * slideDurationMs
        : slideFrames > 1
          ? (localIdx / (slideFrames - 1)) * slideDurationMs
          : slideDurationMs;
      const frameIndex = frames.length;
      // Calcula inicio y fin directo desde el índice global para evitar deriva acumulada en series largas.
      const timestampUs = Math.round((frameIndex * 1_000_000) / fps);
      const durationUs = Math.round(((frameIndex + 1) * 1_000_000) / fps) - timestampUs;
      const transition: SlideTransitionSpec | undefined = effectiveTransition !== "none" && localIdx < transitionFrames
        // Progreso estrictamente en `(0, 1)` para no duplicar ni el último cuadro saliente ni el primero asentado.
        ? { kind: effectiveTransition, progress: (localIdx + 1) / (transitionFrames + 1), feel: resolveDocumentFeel(doc.motion) }
        : undefined;
      frames.push({
        slideIndex,
        frameIndex,
        slideTimeMs,
        slideDurationMs,
        timestampUs,
        durationUs,
        delayMs: frameDurationMs,
        ...(transition ? { transition } : {}),
      });
    }
    slides.push({
      index: slideIndex,
      durationMs: slideDurationMs,
      transition: effectiveTransition,
      animatedLayers: summary.animatedLayers,
      ...(summary.animatedGroups ? { animatedGroups: summary.animatedGroups } : {}),
    });
    accumulatedMs += slideDurationMs;
  }

  return {
    format: options.format,
    width,
    height,
    fps,
    totalDurationMs: accumulatedMs,
    slideCount: docs.length,
    slides,
    frames,
  };
}

/**
 * Estima una tasa de bits equilibrada para WebM (VP8/VP9) según el área en píxeles, los FPS
 * y el perfil de calidad elegido (`"ligera"`, `"estandar"` o `"alta"`).
 */
export function recommendedWebmBitrate(
  width: number,
  height: number,
  fps: number,
  videoQuality: MotionVideoQuality = "estandar",
): number {
  return recommendedVideoBitrate(width, height, fps, "webm", videoQuality);
}

/** Diagnóstico orientativo de peso y fluidez de un plan de exportación animado (sin bloquear). */
export type MotionExportWeightAssessment = {
  /** `true` cuando un MP4/WebM supera el umbral suave (`softWarningFrames = 1800`) y conviene avisar. */
  isLongClip: boolean;
  /** Peso aproximado del archivo final en megabytes (redondeado a 1 decimal). */
  estimatedMb: number;
  /** `true` cuando bajar de 30 fps a 24 fps ahorraría ~20 % de tiempo y peso. */
  canSuggest24Fps: boolean;
  /** Cantidad estimada de cuadros al pasar el mismo clip a 24 fps. */
  framesAt24Fps: number;
};

/**
 * Evalúa el peso y la duración de un plan ya calculado para orientar a la persona en clips largos
 * (> 60 s en MP4/WebM) y ofrecerle bajar a 24 fps en 1 clic sin bloquear nunca la descarga.
 */
export function assessMotionExportWeight(
  plan: Pick<MotionExportPlan, "format" | "width" | "height" | "fps" | "totalDurationMs" | "frames">,
  hasAudio = false,
  videoQuality: MotionVideoQuality = "estandar",
): MotionExportWeightAssessment {
  const durationSec = Math.max(0.1, plan.totalDurationMs / 1000);
  const videoBitrate = plan.format === "gif"
    ? recommendedVideoBitrate(plan.width, plan.height, plan.fps, "webm", videoQuality)
    : recommendedVideoBitrate(plan.width, plan.height, plan.fps, plan.format, videoQuality);
  const audioBitrate = hasAudio && plan.format !== "gif" ? recommendedAudioBitrate(videoQuality) : 0;
  // Estima en MB con factor conservador de compresión real en gráficos planos (~0.75 del techo de tasa).
  const rawMb = ((videoBitrate * 0.75 + audioBitrate) * durationSec) / 8 / (1024 * 1024);
  const estimatedMb = Math.max(0.1, Math.round(rawMb * 10) / 10);
  const isLongClip = plan.format !== "gif" && plan.frames.length > motionExportLimits.softWarningFrames;
  return {
    isLongClip,
    estimatedMb,
    canSuggest24Fps: isLongClip && plan.fps > 24,
    framesAt24Fps: Math.max(1, Math.round(durationSec * 24)),
  };
}
