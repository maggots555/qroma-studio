import { ambientBackgroundTiming, documentHasAmbientBackground } from "./ambientBackgroundMotion";
import { effectiveLayerSpeed, resolveDocumentHoldMs, resolveDocumentSpeed, type DocumentMotion } from "./documentMotion";
import {
  acceptsCamera,
  acceptsCountUp,
  acceptsDataReveal,
  acceptsDrawStroke,
  acceptsLayerMotion,
  acceptsTextReveal,
  isActiveMotion,
  motionStepLimits,
  type LayerMotion,
  type MotionCamera,
  type MotionEntrance,
  type MotionExit,
  type MotionLayerLike,
  type MotionTextReveal,
} from "./motionRules";

export {
  acceptsCamera,
  acceptsCountUp,
  acceptsDataReveal,
  acceptsDrawStroke,
  acceptsLayerMotion,
  acceptsTextReveal,
  cleanLayerMotion,
  dataRevealStyles,
  documentHasMotion,
  drawStrokeStyles,
  hasActiveLayerMotion,
  isActiveMotion,
  layerMotionSchema,
  motionCameras,
  motionEntrances,
  motionExits,
  motionIdles,
  motionStepLimits,
  motionTextReveals,
  patchLayerMotion,
  sanitizeInheritedMotion,
  validateLayerMotion,
  type LayerMotion,
  type MotionCamera,
  type MotionEntrance,
  type MotionExit,
  type MotionIdle,
  type MotionLayerLike,
  type MotionTextReveal,
} from "./motionRules";

/**
 * Motor matemático puro y determinista de animaciones por capa (`layer.motion`).
 *
 * Todas las funciones de este módulo son deterministas y no dependen del DOM ni de Konva:
 * dado un documento y un instante `timeMs` en milisegundos, cualquier consumidor
 * (vista previa en el lienzo, exportación WebM/GIF, CLI o MCP) obtiene exactamente
 * los mismos desplazamientos, opacidad, escala y fracción de revelado `0..1`.
 */

/** Tiempos base en milisegundos usados por el reloj único de Qroma. */
export const motionTiming = {
  /** Retraso automático agregado por cada incremento de `step`. */
  staggerMs: 154,
  /** Duración estándar de las entradas direccionales, `fade` y `popScale`. */
  entranceMs: 528,
  /** Duración del trazado progresivo `drawStroke` en conectores y líneas. */
  drawStrokeMs: 660,
  /** Duración del llenado progresivo `dataReveal` y del conteo KPI `countUp`. */
  dataRevealMs: 836,
  /** Duración estándar del revelado tipográfico cinético `textReveal`. */
  textRevealMs: 760,
  /** Duración estándar de las animaciones de salida `exit` al cierre de la lámina. */
  exitMs: 420,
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
  /** Desplazamiento direccional inicial en píxeles del anuncio para `fadeUp`/`fadeDown`/`fadeLeft`/`fadeRight`. */
  fadeUpPx: 16,
  /** Escala inicial (factor 0..1) desde la que crece `popScale`. */
  popScaleFrom: 0.94,
  /** Desplazamiento vertical máximo (±px) del bucle suave `float`. */
  idleFloatPx: 3,
  /** Variación relativa máxima de escala (±factor) del bucle suave `pulse`. */
  idlePulseFactor: 0.015,
} as const;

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
  /** Fracción de revelado de datos de 0 a 1 para gráficas y tablas con `dataReveal` (1 = completo). */
  dataRevealProgress: number;
  /** Fracción de trazado de 0 a 1 para conectores y líneas con `drawStroke` (1 = completo). */
  strokeRevealProgress: number;
  /** Fracción de conteo KPI de 0 a 1 para textos y distintivos con `countUp` (1 = texto final completo). */
  countUpProgress: number;
  /** Modo de revelado tipográfico cinético activo en la capa (`"none"` si no aplica). */
  textRevealMode: MotionTextReveal;
  /** Fracción de revelado tipográfico de 0 a 1 para `textReveal` (1 = completo). */
  textRevealProgress: number;
  /** Modo de cámara fotográfica Ken Burns activo en la capa (`"none"` si no aplica). */
  cameraMode: MotionCamera;
  /** Progreso continuo `0..1` del movimiento de cámara a lo largo de la lámina. */
  cameraProgress: number;
};

/** Estado neutro devuelto cuando el lienzo está en reposo (`timeMs === undefined`) o sin animación. */
export const neutralLayerMotionFrame: Readonly<LayerMotionFrame> = Object.freeze({
  opacityFactor: 1,
  offsetX: 0,
  offsetY: 0,
  scale: 1,
  dataRevealProgress: 1,
  strokeRevealProgress: 1,
  countUpProgress: 1,
  textRevealMode: "none",
  textRevealProgress: 1,
  cameraMode: "none",
  cameraProgress: 0,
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

/** Curva suave de aceleración cúbica (`easeInCubic`), espejo natural de `easeOutCubic` para salidas `exit`. */
function easeInCubic(progress: number): number {
  const t = clamp01(progress);
  return t ** 3;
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

/** Devuelve la duración en milisegundos de la salida de la capa (0 si no tiene salida). */
function exitDurationMs(exit: MotionExit | undefined): number {
  return !exit || exit === "none" ? 0 : motionTiming.exitMs;
}

/**
 * Evalúa el estado visual determinista de una capa en el instante `timeMs` (en milisegundos).
 * Si `timeMs` es `undefined`, devuelve el estado neutro para que el lienzo estático y
 * `qroma_medir` conserven exactamente el mismo resultado que antes de las animaciones.
 * Recibe opcionalmente `clipDurationMs` (duración efectiva de la lámina) para activar `exit` al cierre.
 */
export function evaluateLayerMotion(
  layer: Pick<MotionLayerLike, "kind" | "style" | "assetId" | "design" | "motion">,
  timeMs: number | undefined,
  docMotion?: DocumentMotion,
  clipDurationMs?: number,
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
  const exit = motion.exit ?? "none";
  const entranceDur = entranceDurationMs(entrance) / layerRate;
  const dataRevealDur = motionTiming.dataRevealMs / layerRate;
  const textRevealDur = motionTiming.textRevealMs / layerRate;
  const exitDur = exitDurationMs(exit) / layerRate;
  const idleCycleDur = motionTiming.idleCycleMs / layerRate;
  const idleRampDur = motionTiming.idleRampMs / layerRate;

  let opacityFactor = 1;
  let offsetX = 0;
  let offsetY = 0;
  let scale = 1;
  let dataRevealProgress = 1;
  let strokeRevealProgress = 1;
  let countUpProgress = 1;
  let textRevealMode: MotionTextReveal = "none";
  let textRevealProgress = 1;
  let cameraMode: MotionCamera = "none";
  let cameraProgress = 0;

  // Fase 1: aparición inicial de la capa (incluye desplazamientos direccionales sutiles de 16 px).
  if (entrance === "fade") {
    opacityFactor = elapsed <= 0 ? 0 : easeOutCubic(elapsed / entranceDur);
  } else if (entrance === "fadeUp" || entrance === "fadeDown" || entrance === "fadeLeft" || entrance === "fadeRight") {
    const eased = elapsed <= 0 ? 0 : easeOutCubic(elapsed / entranceDur);
    opacityFactor = eased;
    const travel = (1 - eased) * motionAmplitudes.fadeUpPx;
    if (travel > 0) {
      if (entrance === "fadeUp") offsetY = travel;
      else if (entrance === "fadeDown") offsetY = -travel;
      else if (entrance === "fadeLeft") offsetX = travel;
      else offsetX = -travel;
    }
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

  // Fase 2: revelado progresivo de datos (gráficas/tablas), conteo KPI (`countUp`) y tipografía cinética (`textReveal`).
  const hasReveal = Boolean(motion.dataReveal && acceptsDataReveal(layer));
  const hasCountUp = Boolean(motion.countUp && acceptsCountUp(layer));
  const hasTextReveal = Boolean(motion.textReveal && motion.textReveal !== "none" && acceptsTextReveal(layer));
  if (hasReveal) {
    dataRevealProgress = elapsed <= 0 ? 0 : easeOutCubic(elapsed / dataRevealDur);
  }
  if (hasCountUp) {
    countUpProgress = elapsed <= 0 ? 0 : easeOutCubic(elapsed / dataRevealDur);
  }
  if (hasTextReveal) {
    textRevealMode = motion.textReveal!;
    textRevealProgress = elapsed <= 0 ? 0 : clamp01(elapsed / textRevealDur);
  }

  // Cámara fotográfica Ken Burns continua a lo largo de la duración visible de la lámina.
  if (motion.camera && motion.camera !== "none" && acceptsCamera(layer)) {
    cameraMode = motion.camera;
    const totalWindowMs = clipDurationMs !== undefined && Number.isFinite(clipDurationMs) && clipDurationMs > delayMs
      ? clipDurationMs - delayMs
      : motionTiming.minDurationMs / layerRate;
    cameraProgress = elapsed <= 0 ? 0 : clamp01(elapsed / Math.max(1, totalWindowMs));
  }

  // Calcula con antelación la salida opcional `exit` para amortiguar también el bucle `idle` sin cortes.
  let easedExit = 0;
  if (exit !== "none" && clipDurationMs !== undefined && Number.isFinite(clipDurationMs) && clipDurationMs > 0 && exitDur > 0) {
    const oneShotEnd = delayMs + Math.max(
      entranceDur,
      hasReveal || hasCountUp ? dataRevealDur : 0,
      hasTextReveal ? textRevealDur : 0,
    );
    const exitStart = Math.max(oneShotEnd, clipDurationMs - exitDur);
    if (t > exitStart) {
      const span = Math.max(1, clipDurationMs - exitStart);
      easedExit = easeInCubic((t - exitStart) / span);
    }
  }

  // Fase 3: movimiento ambiental continuo una vez terminada la entrada (sin saltos al iniciar ni al salir).
  const idle = motion.idle ?? "none";
  if (idle !== "none") {
    const idleStart = delayMs + entranceDur;
    if (t > idleStart) {
      const idleElapsed = t - idleStart;
      // Si la capa no tenía entrada, entra en bucle desde t = 0 sin amortiguación artificial para permitir ciclos limpios.
      const ramp = entranceDur > 0 ? clamp01(idleElapsed / idleRampDur) : 1;
      const exitDamping = 1 - easedExit;
      const wave = Math.sin((idleElapsed / idleCycleDur) * Math.PI * 2) * ramp * exitDamping;
      if (idle === "float") {
        offsetY += -wave * motionAmplitudes.idleFloatPx;
      } else if (idle === "pulse") {
        scale *= 1 + wave * motionAmplitudes.idlePulseFactor;
      }
    }
  }

  // Fase 4: animación de salida al cierre de la lámina (`exit`).
  if (easedExit > 0) {
    opacityFactor *= 1 - easedExit;
    const travel = easedExit * motionAmplitudes.fadeUpPx;
    if (exit === "fadeUp") offsetY -= travel;
    else if (exit === "fadeDown") offsetY += travel;
    else if (exit === "fadeLeft") offsetX -= travel;
    else if (exit === "fadeRight") offsetX += travel;
    else if (exit === "popScale") scale *= 1 - easedExit * (1 - motionAmplitudes.popScaleFrom);
  }

  return {
    opacityFactor,
    offsetX: offsetX === 0 ? 0 : offsetX,
    offsetY: offsetY === 0 ? 0 : offsetY,
    scale,
    dataRevealProgress,
    strokeRevealProgress,
    countUpProgress,
    textRevealMode,
    textRevealProgress,
    cameraMode,
    cameraProgress,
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
  let maxExitMs = 0;
  let maxIdleCycleMs = 0;
  let hasOneShot = false;
  let hasIdle = false;
  let hasCamera = false;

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
    const countUpDur = motion.countUp && acceptsCountUp(item) ? motionTiming.dataRevealMs / layerRate : 0;
    const textRevealDur = motion.textReveal && motion.textReveal !== "none" && acceptsTextReveal(item)
      ? motionTiming.textRevealMs / layerRate
      : 0;
    const exitDur = exitDurationMs(motion.exit) / layerRate;
    const oneShotDur = Math.max(entranceDur, revealDur, countUpDur, textRevealDur);
    if (oneShotDur > 0) {
      hasOneShot = true;
      entranceEndMs = Math.max(entranceEndMs, delayMs + oneShotDur);
    }
    if (motion.camera && motion.camera !== "none" && acceptsCamera(item)) {
      hasCamera = true;
    }
    if (exitDur > 0) {
      hasOneShot = true;
      maxExitMs = Math.max(maxExitMs, exitDur);
    }
    if (motion.idle && motion.idle !== "none") {
      hasIdle = true;
      maxIdleCycleMs = Math.max(maxIdleCycleMs, motionTiming.idleCycleMs / layerRate);
    }
  }

  const hasAmbientBg = documentHasAmbientBackground(doc);
  if (animatedLayers === 0 && !hasAmbientBg) {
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

  const loopable = (hasIdle || hasAmbientBg) && !hasOneShot && !hasCamera;
  // Si solo hay movimiento ambiental `idle` o fondo vivo, se usa un ciclo completo para cerrar sin brinco.
  if (loopable) {
    const ambientCycleMs = hasAmbientBg
      ? (doc.motion?.ambientBackground === "drift"
        ? ambientBackgroundTiming.driftCycleMs
        : ambientBackgroundTiming.breatheCycleMs) / speed
      : 0;
    const baseCycle = Math.max(maxIdleCycleMs, ambientCycleMs) || motionTiming.idleCycleMs / speed;
    const cycleMs = Math.min(motionTiming.maxDurationMs, Math.max(500, Math.round(baseCycle)));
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
  const roundedExitMs = Math.round(maxExitMs);
  const rawTotal = roundedEntranceEndMs + requestedHoldMs + roundedExitMs;
  // Si la lámina fija `holdSeconds` explícito, respeta esa pausa en lugar de inflarla a `minDurationMs`.
  const minClipMs = doc.motion?.holdSeconds !== undefined ? 500 : motionTiming.minDurationMs;
  const totalDurationMs = Math.min(motionTiming.maxDurationMs, Math.max(minClipMs, rawTotal));
  const holdMs = Math.max(0, totalDurationMs - roundedEntranceEndMs - roundedExitMs);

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
