import { z } from "zod";
import { clampMotionSpeed, effectiveLayerSpeed, motionSpeedLimits, resolveDocumentHoldMs, resolveDocumentSpeed, type DocumentMotion } from "./documentMotion";

/**
 * Contrato declarativo y motor matemático puro de animaciones por capa (`layer.motion`).
 *
 * Todas las funciones de este módulo son deterministas y no dependen del DOM ni de Konva:
 * dado un documento y un instante `timeMs` en milisegundos, cualquier consumidor
 * (vista previa en el lienzo, exportación WebM/GIF, CLI o MCP) obtiene exactamente
 * los mismos desplazamientos, opacidad, escala y fracción de revelado `0..1`.
 */

/** Catálogo acotado de entradas editoriales disponibles para las capas. */
export const motionEntrances = ["none", "fade", "fadeUp", "popScale", "drawStroke"] as const;
export type MotionEntrance = (typeof motionEntrances)[number];

/** Catálogo acotado de movimientos ambientales sutiles tras la aparición. */
export const motionIdles = ["none", "float", "pulse"] as const;
export type MotionIdle = (typeof motionIdles)[number];

/** Rango permitido para el orden de secuencia `step` en la coreografía automática. */
export const motionStepLimits = { min: 0, max: 20 } as const;

/** Tiempos base en milisegundos usados por el reloj único de Qroma. */
export const motionTiming = {
  /** Retraso automático agregado por cada incremento de `step`. */
  staggerMs: 154,
  /** Duración estándar de las entradas `fade`, `fadeUp` y `popScale`. */
  entranceMs: 528,
  /** Duración del trazado progresivo `drawStroke` en conectores y líneas. */
  drawStrokeMs: 660,
  /** Duración del llenado progresivo `dataReveal` en gráficas y barras de progreso. */
  dataRevealMs: 836,
  /** Duración de un ciclo completo del movimiento ambiental `idle`. */
  idleCycleMs: 3080,
  /** Tiempo de amortiguación al entrar en el bucle `idle` para evitar saltos bruscos. */
  idleRampMs: 440,
  /** Pausa final de lectura tras completar todas las entradas antes de cerrar el clip. */
  defaultHoldMs: 1800,
  /** Duración mínima de un clip animado cuando existe al menos una capa con animación. */
  minDurationMs: 2400,
  /** Tope de duración para un clip de una lámina, evitando exportaciones desproporcionadas. */
  maxDurationMs: 15000,
} as const;

/** Magnitudes editoriales sutiles de desplazamiento y escala en unidades del lienzo. */
export const motionAmplitudes = {
  /** Desplazamiento vertical inicial en píxeles del anuncio para `fadeUp`. */
  fadeUpPx: 16,
  /** Escala inicial (factor 0..1) desde la que crece `popScale`. */
  popScaleFrom: 0.94,
  /** Desplazamiento vertical máximo (±px) del bucle suave `float`. */
  idleFloatPx: 3,
  /** Variación relativa máxima de escala (±factor) del bucle suave `pulse`. */
  idlePulseFactor: 0.015,
} as const;

/** Estilos gráficos que dibujan trazos compatibles con el revelado `drawStroke`. */
export const drawStrokeStyles = new Set(["connector", "ruleLine", "arc", "dimensionLine"]);

/** Estilos gráficos de datos e infografía compatibles con el revelado progresivo `dataReveal`. */
export const dataRevealStyles = new Set([
  "progressRing",
  "barChart",
  "progressBar",
  "funnelChart",
  "dumbbellChart",
  "donutChart",
  "sparkline",
  "groupedBar",
  "multiLine",
  "stackedBar",
  "waffleChart",
  "pictogramChart",
  "timeline",
  "ratingStars",
]);

/**
 * Esquema estricto de `layer.motion` en el documento v1 (`.qroma`).
 * Todos los campos son opcionales para conservar 100 % de compatibilidad con documentos existentes
 * y mantener esquemas válidos para Gemini (sin números dentro de `enum`).
 */
export const layerMotionSchema = z.strictObject({
  entrance: z.enum(motionEntrances)
    .describe("Aparición inicial de la capa: none (sin entrada), fade (desvanecer), fadeUp (subida suave de 16 px con opacidad), popScale (escala elástica de 0.94 a 1.0) o drawStroke (trazado progresivo para conectores y líneas).")
    .optional(),
  step: z.number().int().min(motionStepLimits.min).max(motionStepLimits.max)
    .describe("Orden de secuencia en la coreografía (entero de 0 a 20). El motor calcula automáticamente el retraso como step × 154 ms.")
    .optional(),
  dataReveal: z.boolean()
    .describe("true anima los datos desde cero hasta su valor real en gráficas e infografías compatibles (progressRing, barChart, progressBar, funnelChart, dumbbellChart, donutChart, sparkline, groupedBar, multiLine, stackedBar, waffleChart, pictogramChart, timeline y ratingStars).")
    .optional(),
  idle: z.enum(motionIdles)
    .describe("Movimiento ambiental continuo y sutil después de aparecer: none (quieto), float (flotación vertical de ±3 px) o pulse (respiración leve de escala).")
    .optional(),
  speed: z.number().min(motionSpeedLimits.min).max(motionSpeedLimits.max)
    .describe("Velocidad propia de esta capa (0.5 = más pausada, 1 = normal, 2 = doble de ágil). Multiplica al ritmo global del documento sin desincronizar su paso.")
    .optional(),
});

export type LayerMotion = z.infer<typeof layerMotionSchema>;

/** Mínimo de campos de una capa necesarios para validar o evaluar su animación. */
export type MotionLayerLike = {
  kind: string;
  style: string;
  assetId: string | null;
  visible?: boolean;
  motion?: LayerMotion;
};

/** Estado visual calculado para una capa en un instante `timeMs` dado. */
export type LayerMotionFrame = {
  /** Factor multiplicativo de opacidad de 0 a 1 aplicado sobre `layer.opacity`. */
  opacityFactor: number;
  /** Desplazamiento horizontal temporal en píxeles del documento. */
  offsetX: number;
  /** Desplazamiento vertical temporal en píxeles del documento. */
  offsetY: number;
  /** Factor de escala uniforme respecto al centro de la caja de la capa (1 = sin cambio). */
  scale: number;
  /** Fracción de revelado de datos de 0 a 1 para gráficas con `dataReveal` (1 = completo). */
  dataRevealProgress: number;
  /** Fracción de trazado de 0 a 1 para conectores y líneas con `drawStroke` (1 = completo). */
  strokeRevealProgress: number;
};

/** Estado neutro devuelto cuando el lienzo está en reposo (`timeMs === undefined`) o sin animación. */
export const neutralLayerMotionFrame: Readonly<LayerMotionFrame> = Object.freeze({
  opacityFactor: 1,
  offsetX: 0,
  offsetY: 0,
  scale: 1,
  dataRevealProgress: 1,
  strokeRevealProgress: 1,
});

/** Resumen agregado de la coreografía de un documento completo. */
export type DocumentMotionSummary = {
  /** Número de capas visibles con al menos un efecto activo (`entrance`, `dataReveal` o `idle`). */
  animatedLayers: number;
  /** Número de capas ocultas que todavía conservan metadatos de animación. */
  hiddenAnimatedLayers: number;
  /** Índice `step` más alto presente en las capas visibles animadas (0 si no hay animación). */
  maxStep: number;
  /** Milisegundo en el que terminan todas las entradas y revelados de datos. */
  entranceEndMs: number;
  /** Milisegundos de lectura agregados después de la última entrada. */
  holdMs: number;
  /** Duración total recomendada del clip en milisegundos (0 si el diseño es estático). */
  totalDurationMs: number;
  /** Factor de ritmo global efectivo aplicado al documento (`0.5..2`, defecto `1`). */
  speed: number;
  /** true cuando todas las capas animadas solo usan `idle` y el clip puede ciclarse sin cortes. */
  loopable: boolean;
};

/** Indica si el tipo de capa admite animación (todas excepto el fondo base). */
export function acceptsLayerMotion(layer: Pick<MotionLayerLike, "kind">): boolean {
  return layer.kind !== "background";
}

/** Indica si la capa dibuja un trazo compatible con la entrada `drawStroke`. */
export function acceptsDrawStroke(layer: Pick<MotionLayerLike, "kind" | "style" | "assetId">): boolean {
  return layer.kind === "graphic" && !layer.assetId && drawStrokeStyles.has(layer.style);
}

/** Indica si la capa corresponde a una gráfica compatible con `dataReveal`. */
export function acceptsDataReveal(layer: Pick<MotionLayerLike, "kind" | "style" | "assetId">): boolean {
  return layer.kind === "graphic" && !layer.assetId && dataRevealStyles.has(layer.style);
}

/** Comprueba si una configuración de `motion` produce algún efecto visual real. */
export function isActiveMotion(motion: LayerMotion | undefined): boolean {
  if (!motion) return false;
  return (
    (motion.entrance !== undefined && motion.entrance !== "none") ||
    motion.dataReveal === true ||
    (motion.idle !== undefined && motion.idle !== "none")
  );
}

/** Comprueba si una capa visible tiene animación activa. */
export function hasActiveLayerMotion(layer: Pick<MotionLayerLike, "kind" | "visible" | "motion">): boolean {
  return layer.visible !== false && acceptsLayerMotion(layer) && isActiveMotion(layer.motion);
}

/** Indica si un documento tiene al menos una capa visible con animación activa. */
export function documentHasMotion(doc: { layers: readonly MotionLayerLike[] }): boolean {
  return doc.layers.some((item) => hasActiveLayerMotion(item));
}

/**
 * Limpia propiedades en valor neutro (`none`, `false`) y devuelve `undefined`
 * cuando no queda ningún efecto activo, evitando guardar metadatos huérfanos como `{ step: 2 }`.
 */
export function cleanLayerMotion(motion: LayerMotion | undefined): LayerMotion | undefined {
  if (!motion) return undefined;
  const cleaned: LayerMotion = {};
  if (motion.entrance && motion.entrance !== "none") cleaned.entrance = motion.entrance;
  if (motion.dataReveal === true) cleaned.dataReveal = true;
  if (motion.idle && motion.idle !== "none") cleaned.idle = motion.idle;
  const hasEffect = cleaned.entrance !== undefined || cleaned.dataReveal === true || cleaned.idle !== undefined;
  if (!hasEffect) return undefined;
  if (motion.step !== undefined && motion.step > 0) {
    cleaned.step = motion.step;
  }
  if (motion.speed !== undefined && Number.isFinite(motion.speed)) {
    const speed = clampMotionSpeed(motion.speed);
    if (Math.abs(speed - motionSpeedLimits.default) >= 1e-4) cleaned.speed = speed;
  }
  return cleaned;
}

/**
 * Combina un cambio parcial de animación con el estado actual de la capa.
 * Pasar `null` elimina completamente la animación de la capa.
 */
export function patchLayerMotion(
  current: LayerMotion | undefined,
  patch: Partial<LayerMotion> | null | undefined,
): LayerMotion | undefined {
  if (patch === null) return undefined;
  if (patch === undefined) return current;
  return cleanLayerMotion({ ...current, ...patch });
}

/**
 * Retira campos de `motion` heredados que dejaron de ser válidos tras cambiar el estilo o imagen
 * de la capa, sin ocultar errores si el cambio actual solicitó explícitamente el campo incompatible.
 */
export function sanitizeInheritedMotion(
  target: MotionLayerLike,
  explicitMotion: LayerMotion | undefined,
): LayerMotion | undefined {
  const current = target.motion;
  if (!current) return undefined;
  if (!acceptsLayerMotion(target)) {
    return explicitMotion ? current : undefined;
  }
  let next: LayerMotion = { ...current };
  let changed = false;
  if (next.dataReveal && !acceptsDataReveal(target) && explicitMotion?.dataReveal !== true) {
    delete next.dataReveal;
    changed = true;
  }
  if (next.entrance === "drawStroke" && !acceptsDrawStroke(target) && explicitMotion?.entrance !== "drawStroke") {
    delete next.entrance;
    changed = true;
  }
  return changed ? cleanLayerMotion(next) : current;
}

/**
 * Valida dentro de `documentSchema.superRefine` que `layer.motion` solo use efectos
 * compatibles con el tipo y estilo de esa capa.
 */
export function validateLayerMotion(
  item: MotionLayerLike,
  index: number,
  ctx: z.RefinementCtx,
): void {
  const motion = item.motion;
  if (!motion) return;
  if (!acceptsLayerMotion(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "motion"],
      message: "La animación se usa en capas encima del fondo",
    });
    return;
  }
  if (motion.entrance === "drawStroke" && !acceptsDrawStroke(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "motion", "entrance"],
      message: "Usa drawStroke solo en conectores, líneas divisorias, arcos o líneas de cota",
    });
  }
  if (motion.dataReveal && !acceptsDataReveal(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "motion", "dataReveal"],
      message: "Usa dataReveal solo en gráficas e infografías compatibles (progressRing, barChart, progressBar, funnelChart, dumbbellChart, donutChart, sparkline, groupedBar, multiLine, stackedBar, waffleChart, pictogramChart, timeline o ratingStars)",
    });
  }
}

/** Acota cualquier número al rango cerrado `[0, 1]`. */
function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/** Curva suave de desaceleración cúbica (`easeOutCubic`) para entradas editoriales limpias. */
function easeOutCubic(progress: number): number {
  const t = clamp01(progress);
  return 1 - (1 - t) ** 3;
}

/**
 * Curva de resorte corto muy contenido (`easeOutBack` suave):
 * parte de 0, rebasa apenas ~3 % al final y asienta exactamente en 1 sin rebotes exagerados.
 */
function easeOutSoftSpring(progress: number): number {
  const t = clamp01(progress);
  const c1 = 1.15;
  const c3 = c1 + 1;
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
}

/** Calcula el retraso en milisegundos de una capa a partir de su índice `step` y el ritmo global. */
export function layerMotionDelayMs(motion: LayerMotion | undefined, docMotion?: DocumentMotion): number {
  const step = motion?.step ?? 0;
  // El escalonamiento depende solo del ritmo global para que capas en el mismo `step` arranquen juntas.
  return (Math.max(0, Math.min(motionStepLimits.max, step)) * motionTiming.staggerMs) / resolveDocumentSpeed(docMotion);
}

/** Devuelve la duración en milisegundos de la fase de entrada de la capa (0 si no tiene entrada). */
function entranceDurationMs(entrance: MotionEntrance | undefined): number {
  if (!entrance || entrance === "none") return 0;
  return entrance === "drawStroke" ? motionTiming.drawStrokeMs : motionTiming.entranceMs;
}

/**
 * Evalúa el estado visual determinista de una capa en el instante `timeMs` (en milisegundos).
 * Si `timeMs` es `undefined`, devuelve el estado neutro para que el lienzo estático y
 * `qroma_medir` conserven exactamente el mismo resultado que antes de las animaciones.
 */
export function evaluateLayerMotion(
  layer: Pick<MotionLayerLike, "kind" | "style" | "assetId" | "motion">,
  timeMs: number | undefined,
  docMotion?: DocumentMotion,
): LayerMotionFrame {
  if (timeMs === undefined || !Number.isFinite(timeMs) || !layer.motion || !acceptsLayerMotion(layer)) {
    return neutralLayerMotionFrame;
  }
  const motion = layer.motion;
  if (!isActiveMotion(motion)) return neutralLayerMotionFrame;

  const t = Math.max(0, timeMs);
  const delayMs = layerMotionDelayMs(motion, docMotion);
  const elapsed = t - delayMs;
  const layerRate = effectiveLayerSpeed(docMotion, motion.speed);
  const entrance = motion.entrance ?? "none";
  const entranceDur = entranceDurationMs(entrance) / layerRate;
  const dataRevealDur = motionTiming.dataRevealMs / layerRate;
  const idleCycleDur = motionTiming.idleCycleMs / layerRate;
  const idleRampDur = motionTiming.idleRampMs / layerRate;

  let opacityFactor = 1;
  let offsetX = 0;
  let offsetY = 0;
  let scale = 1;
  let dataRevealProgress = 1;
  let strokeRevealProgress = 1;

  // Fase 1: aparición inicial de la capa.
  if (entrance === "fade") {
    opacityFactor = elapsed <= 0 ? 0 : easeOutCubic(elapsed / entranceDur);
  } else if (entrance === "fadeUp") {
    const eased = elapsed <= 0 ? 0 : easeOutCubic(elapsed / entranceDur);
    opacityFactor = eased;
    offsetY = (1 - eased) * motionAmplitudes.fadeUpPx;
  } else if (entrance === "popScale") {
    const progress = elapsed <= 0 ? 0 : clamp01(elapsed / entranceDur);
    // La opacidad completa ligeramente antes que el asentamiento de escala para que el pop se sienta nítido.
    opacityFactor = easeOutCubic(clamp01(progress * 1.4));
    const sprung = elapsed <= 0 ? 0 : easeOutSoftSpring(progress);
    scale = motionAmplitudes.popScaleFrom + (1 - motionAmplitudes.popScaleFrom) * sprung;
  } else if (entrance === "drawStroke" && acceptsDrawStroke(layer)) {
    const eased = elapsed <= 0 ? 0 : easeOutCubic(elapsed / entranceDur);
    strokeRevealProgress = eased;
    opacityFactor = elapsed <= 0 ? 0 : 1;
  }

  // Fase 2: revelado progresivo de datos en gráficas compatibles.
  if (motion.dataReveal && acceptsDataReveal(layer)) {
    dataRevealProgress = elapsed <= 0 ? 0 : easeOutCubic(elapsed / dataRevealDur);
  }

  // Fase 3: movimiento ambiental continuo una vez terminada la entrada (sin saltos al iniciar).
  const idle = motion.idle ?? "none";
  if (idle !== "none") {
    const idleStart = delayMs + entranceDur;
    if (t > idleStart) {
      const idleElapsed = t - idleStart;
      // Si la capa no tenía entrada, entra en bucle desde t = 0 sin amortiguación artificial para permitir ciclos limpios.
      const ramp = entranceDur > 0 ? clamp01(idleElapsed / idleRampDur) : 1;
      const wave = Math.sin((idleElapsed / idleCycleDur) * Math.PI * 2) * ramp;
      if (idle === "float") {
        offsetY += -wave * motionAmplitudes.idleFloatPx;
      } else if (idle === "pulse") {
        scale *= 1 + wave * motionAmplitudes.idlePulseFactor;
      }
    }
  }

  return {
    opacityFactor,
    offsetX,
    offsetY,
    scale,
    dataRevealProgress,
    strokeRevealProgress,
  };
}

/**
 * Resume la duración y coreografía completa de un documento para el reproductor,
 * el exportador de video/GIF y el informe de `qroma_medir`.
 */
export function summarizeDocumentMotion(
  doc: { layers: readonly MotionLayerLike[]; motion?: DocumentMotion },
): DocumentMotionSummary {
  const speed = resolveDocumentSpeed(doc.motion);
  const requestedHoldMs = resolveDocumentHoldMs(doc.motion);
  let animatedLayers = 0;
  let hiddenAnimatedLayers = 0;
  let maxStep = 0;
  let entranceEndMs = 0;
  let maxIdleCycleMs = 0;
  let hasOneShot = false;
  let hasIdle = false;

  for (const item of doc.layers) {
    if (!acceptsLayerMotion(item) || !isActiveMotion(item.motion)) continue;
    if (item.visible === false) {
      hiddenAnimatedLayers += 1;
      continue;
    }
    animatedLayers += 1;
    const motion = item.motion!;
    const step = motion.step ?? 0;
    if (step > maxStep) maxStep = step;
    const delayMs = layerMotionDelayMs(motion, doc.motion);
    const layerRate = effectiveLayerSpeed(doc.motion, motion.speed);
    const entranceDur = entranceDurationMs(motion.entrance) / layerRate;
    const revealDur = motion.dataReveal && acceptsDataReveal(item) ? motionTiming.dataRevealMs / layerRate : 0;
    const oneShotDur = Math.max(entranceDur, revealDur);
    if (oneShotDur > 0) {
      hasOneShot = true;
      entranceEndMs = Math.max(entranceEndMs, delayMs + oneShotDur);
    }
    if (motion.idle && motion.idle !== "none") {
      hasIdle = true;
      maxIdleCycleMs = Math.max(maxIdleCycleMs, motionTiming.idleCycleMs / layerRate);
    }
  }

  if (animatedLayers === 0) {
    return {
      animatedLayers: 0,
      hiddenAnimatedLayers,
      maxStep: 0,
      entranceEndMs: 0,
      holdMs: 0,
      totalDurationMs: 0,
      speed,
      loopable: false,
    };
  }

  const loopable = hasIdle && !hasOneShot;
  // Si solo hay movimiento ambiental `idle`, se usa un ciclo completo del bucle más lento para cerrar sin brinco.
  if (loopable) {
    const cycleMs = Math.min(motionTiming.maxDurationMs, Math.max(500, Math.round(maxIdleCycleMs || motionTiming.idleCycleMs / speed)));
    return {
      animatedLayers,
      hiddenAnimatedLayers,
      maxStep,
      entranceEndMs: 0,
      holdMs: cycleMs,
      totalDurationMs: cycleMs,
      speed,
      loopable: true,
    };
  }

  const roundedEntranceEndMs = Math.round(entranceEndMs);
  const rawTotal = roundedEntranceEndMs + requestedHoldMs;
  // Si la lámina fija `holdSeconds` explícito, respeta esa pausa en lugar de inflarla a `minDurationMs`.
  const minClipMs = doc.motion?.holdSeconds !== undefined ? 500 : motionTiming.minDurationMs;
  const totalDurationMs = Math.min(motionTiming.maxDurationMs, Math.max(minClipMs, rawTotal));
  const holdMs = Math.max(0, totalDurationMs - roundedEntranceEndMs);

  return {
    animatedLayers,
    hiddenAnimatedLayers,
    maxStep,
    entranceEndMs: roundedEntranceEndMs,
    holdMs,
    totalDurationMs,
    speed,
    loopable: false,
  };
}
