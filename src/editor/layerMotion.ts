import { ambientBackgroundTiming, documentHasAmbientBackground } from "./ambientBackgroundMotion";
import { summarizeGroupMotionContributions, type GroupMotion } from "./groupMotion";
import {
  effectiveLayerSpeed,
  resolveDocumentFeel,
  resolveDocumentHoldMs,
  resolveDocumentLoop,
  resolveDocumentSpeed,
  type DocumentMotion,
} from "./documentMotion";
import { harmonicCycleMs, resolveSeamlessLoopDurationMs } from "./motionLoop";
import {
  applyExitPose,
  applyIdlePose,
  clamp01,
  easeOutCubic,
  evaluateEntrancePose,
  motionAmplitudes,
  motionFeelProfile,
  type LayerClipReveal,
} from "./layerMotionMath";
import { applyEmphasisPose, resolveEmphasisWindowMs } from "./motionEmphasis";
import {
  acceptsCamera,
  acceptsCountUp,
  acceptsDataReveal,
  acceptsDrawStroke,
  acceptsLayerMotion,
  acceptsMarqueeMotion,
  acceptsTextReveal,
  isActiveMotion,
  motionStepLimits,
  type LayerMotion,
  type MotionCamera,
  type MotionCameraIntensity,
  type MotionEntrance,
  type MotionExit,
  type MotionLayerLike,
  type MotionTextReveal,
} from "./motionRules";

export { motionAmplitudes, type LayerClipReveal } from "./layerMotionMath";

export {
  acceptsCamera,
  acceptsCountUp,
  acceptsDataReveal,
  acceptsDrawStroke,
  acceptsLayerMotion,
  acceptsMarqueeMotion,
  acceptsTextReveal,
  cleanLayerMotion,
  dataRevealStyles,
  documentHasMotion,
  drawStrokeStyles,
  hasActiveLayerMotion,
  isActiveMotion,
  layerMotionSchema,
  motionCameras,
  motionCameraIntensities,
  motionEmphases,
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
  type MotionCameraIntensity,
  type MotionEmphasis,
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
  /** Tope de duración para un clip de una lámina (30 s, cubre entradas + pausa de presentación de hasta 20 s + salidas). */
  maxDurationMs: 30000,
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
  /** Giro temporal en grados alrededor del centro de la capa (`0` = sin cambio). */
  rotationOffset: number;
  /** Desenfoque temporal en píxeles (`0` = nítido, hasta `12` en `blurIn`/`blurOut`). */
  blurPx: number;
  /** Recorte direccional tipo cortina (`wipeLeft`/`wipeRight`/`wipeUp`/`wipeDown`), o `null` cuando la capa está completa. */
  clipReveal: LayerClipReveal;
  /** Progreso cíclico `0..1` del desplazamiento continuo en capas `textMarquee` con `idle: "marquee"`. */
  marqueeProgress: number;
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
  /** Intensidad del recorrido de cámara Ken Burns (`"subtle"`, `"normal"` o `"strong"`). */
  cameraIntensity: MotionCameraIntensity;
  /** Progreso continuo `0..1` del movimiento de cámara a lo largo de la lámina. */
  cameraProgress: number;
};

/** Estado neutro devuelto cuando el lienzo está en reposo (`timeMs === undefined`) o sin animación. */
export const neutralLayerMotionFrame: Readonly<LayerMotionFrame> = Object.freeze({
  opacityFactor: 1,
  offsetX: 0,
  offsetY: 0,
  scale: 1,
  rotationOffset: 0,
  blurPx: 0,
  clipReveal: null,
  marqueeProgress: 0,
  dataRevealProgress: 1,
  strokeRevealProgress: 1,
  countUpProgress: 1,
  textRevealMode: "none",
  textRevealProgress: 1,
  cameraMode: "none",
  cameraIntensity: "normal",
  cameraProgress: 0,
});

/** Resumen agregado de la coreografía de un documento completo. */
export type DocumentMotionSummary = {
  /** Número de capas visibles con al menos un efecto activo (`entrance`, `dataReveal` o `idle`). */
  animatedLayers: number;
  /** Número de grupos visibles con `group.motion` activo (presente solo cuando hay al menos uno). */
  animatedGroups?: number;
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

/** Calcula el retraso en milisegundos de una capa a partir de su índice `step`, ritmo y carácter global. */
export function layerMotionDelayMs(motion: LayerMotion | undefined, docMotion?: DocumentMotion): number {
  const step = motion?.step ?? 0;
  const feelScale = motionFeelProfile(resolveDocumentFeel(docMotion)).staggerScale;
  // El escalonamiento depende solo del ritmo/carácter global para que capas en el mismo `step` arranquen juntas.
  return (Math.max(0, Math.min(motionStepLimits.max, step)) * motionTiming.staggerMs * feelScale) / resolveDocumentSpeed(docMotion);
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
  const feel = resolveDocumentFeel(docMotion);
  const feelProfile = motionFeelProfile(feel);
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
  const spinCycleDur = motionAmplitudes.spinSlowCycleMs / layerRate;
  const idleRampDur = motionTiming.idleRampMs / layerRate;

  // Fase 1: aparición inicial de la capa (desplazamientos, pop, rebote, inclinación, cortina o trazo).
  const pose = evaluateEntrancePose(entrance, elapsed, entranceDur, acceptsDrawStroke(layer), feel);

  // Fase 2: revelado progresivo de datos (gráficas/tablas), conteo KPI (`countUp`) y tipografía cinética (`textReveal`).
  let dataRevealProgress = 1;
  let countUpProgress = 1;
  let textRevealMode: MotionTextReveal = "none";
  let textRevealProgress = 1;
  let cameraMode: MotionCamera = "none";
  let cameraIntensity: MotionCameraIntensity = "normal";
  let cameraProgress = 0;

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
    cameraIntensity = motion.cameraIntensity ?? "normal";
    const totalWindowMs = clipDurationMs !== undefined && Number.isFinite(clipDurationMs) && clipDurationMs > delayMs
      ? clipDurationMs - delayMs
      : motionTiming.minDurationMs / layerRate;
    cameraProgress = elapsed <= 0 ? 0 : clamp01(elapsed / Math.max(1, totalWindowMs));
  }

  // Calcula con antelación el cierre de la entrada y la ventana de énfasis puntual para coordinarlos con `exit`.
  const oneShotDur = Math.max(entranceDur, hasReveal || hasCountUp ? dataRevealDur : 0, hasTextReveal ? textRevealDur : 0);
  const oneShotEnd = oneShotDur > 0 ? delayMs + oneShotDur : 0;
  const emphasisWindow = resolveEmphasisWindowMs(motion.emphasis, motion.emphasisStep, oneShotEnd, motion.speed, docMotion);
  const activeOneShotEnd = Math.max(oneShotEnd, emphasisWindow?.endMs ?? 0);

  let easedExit = 0;
  if (exit !== "none" && clipDurationMs !== undefined && Number.isFinite(clipDurationMs) && clipDurationMs > 0 && exitDur > 0) {
    const exitStart = Math.max(activeOneShotEnd, clipDurationMs - exitDur);
    if (t > exitStart) {
      const span = Math.max(1, clipDurationMs - exitStart);
      easedExit = feelProfile.easeExit((t - exitStart) / span);
    }
  }

  // Fase 3: movimiento ambiental continuo una vez terminada la entrada (sin saltos al iniciar ni al salir).
  let marqueeProgress = 0;
  const idle = motion.idle ?? "none";
  if (idle !== "none") {
    const idleStart = delayMs + entranceDur;
    if (t > idleStart) {
      const idleElapsed = t - idleStart;
      // En modo bucle perfecto sincroniza el periodo del idle con el tramo activo para cerrar sin salto.
      const loopEnabled = resolveDocumentLoop(docMotion);
      const loopSpan = entranceDur > 0 && clipDurationMs ? Math.max(1, clipDurationMs - idleStart) : clipDurationMs;
      const ramp = entranceDur > 0 ? clamp01(idleElapsed / idleRampDur) : 1;
      if (idle === "marquee" && acceptsMarqueeMotion(layer)) {
        const marqueeCycleDur = harmonicCycleMs(motionAmplitudes.marqueeCycleMs / layerRate, loopSpan, loopEnabled);
        marqueeProgress = ((idleElapsed / Math.max(1, marqueeCycleDur)) % 1 + 1) % 1;
      } else {
        applyIdlePose(
          pose,
          idle,
          idleElapsed,
          harmonicCycleMs(idleCycleDur, loopSpan, loopEnabled),
          harmonicCycleMs(spinCycleDur, loopSpan, loopEnabled),
          ramp,
          1 - easedExit,
          harmonicCycleMs(motionAmplitudes.nudgeCycleMs / layerRate, loopSpan, loopEnabled),
        );
      }
    }
  }

  // Fase 3b: gesto puntual de énfasis (`emphasis`) una sola vez en su escalón `emphasisStep`.
  applyEmphasisPose(pose, motion.emphasis, t, emphasisWindow, 1 - easedExit);

  // Fase 4: animación de salida al cierre de la lámina (`exit`).
  applyExitPose(pose, exit, easedExit);

  return {
    opacityFactor: pose.opacityFactor,
    offsetX: pose.offsetX === 0 ? 0 : pose.offsetX,
    offsetY: pose.offsetY === 0 ? 0 : pose.offsetY,
    scale: pose.scale,
    rotationOffset: pose.rotationOffset === 0 ? 0 : pose.rotationOffset,
    blurPx: pose.blurPx <= 0.01 ? 0 : pose.blurPx,
    clipReveal: pose.clipReveal,
    marqueeProgress,
    dataRevealProgress,
    strokeRevealProgress: pose.strokeRevealProgress,
    countUpProgress,
    textRevealMode,
    textRevealProgress,
    cameraMode,
    cameraIntensity,
    cameraProgress,
  };
}

/**
 * Resume la duración y coreografía completa de un documento para el reproductor,
 * el exportador de video/GIF y el informe de `qroma_medir`.
 */
export function summarizeDocumentMotion(
  doc: {
    layers: readonly (MotionLayerLike & { id?: string })[];
    groups?: readonly { layerIds: readonly string[]; motion?: GroupMotion }[];
    motion?: DocumentMotion;
  },
): DocumentMotionSummary {
  const speed = resolveDocumentSpeed(doc.motion);
  const requestedHoldMs = resolveDocumentHoldMs(doc.motion);
  let animatedLayers = 0;
  let animatedGroups = 0;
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
    const oneShotEndMs = oneShotDur > 0 ? delayMs + oneShotDur : 0;
    const emphasisWin = resolveEmphasisWindowMs(motion.emphasis, motion.emphasisStep, oneShotEndMs, motion.speed, doc.motion);
    if (oneShotDur > 0 || emphasisWin) {
      hasOneShot = true;
      entranceEndMs = Math.max(entranceEndMs, oneShotEndMs, emphasisWin?.endMs ?? 0);
      if (emphasisWin && (motion.emphasisStep ?? 0) > maxStep) maxStep = motion.emphasisStep ?? 0;
    }
    if ((motion.camera && motion.camera !== "none" && acceptsCamera(item)) || (motion.progressSync && motion.progressSync !== "none")) {
      hasCamera = true;
    }
    if (exitDur > 0) {
      hasOneShot = true;
      maxExitMs = Math.max(maxExitMs, exitDur);
    }
    if (motion.idle && motion.idle !== "none") {
      hasIdle = true;
      const cycleBase = motion.idle === "spinSlow"
        ? motionAmplitudes.spinSlowCycleMs
        : motion.idle === "marquee"
          ? motionAmplitudes.marqueeCycleMs
          : motion.idle === "nudge"
            ? motionAmplitudes.nudgeCycleMs
            : motionTiming.idleCycleMs;
      maxIdleCycleMs = Math.max(maxIdleCycleMs, cycleBase / layerRate);
    }
  }

  // Suma los grupos con animación rígida propia (`group.motion`) al reloj y resumen del documento.
  const groupContrib = summarizeGroupMotionContributions(doc);
  animatedGroups = groupContrib.animatedGroups;
  hiddenAnimatedLayers += groupContrib.hiddenAnimatedGroups;
  maxStep = Math.max(maxStep, groupContrib.maxStep);
  entranceEndMs = Math.max(entranceEndMs, groupContrib.entranceEndMs);
  maxExitMs = Math.max(maxExitMs, groupContrib.maxExitMs);
  maxIdleCycleMs = Math.max(maxIdleCycleMs, groupContrib.maxIdleCycleMs);
  hasOneShot = hasOneShot || groupContrib.hasOneShot;
  hasIdle = hasIdle || groupContrib.hasIdle;

  const hasAmbientBg = documentHasAmbientBackground(doc);
  if (animatedLayers === 0 && animatedGroups === 0 && !hasAmbientBg) {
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

  const groupTag = animatedGroups > 0 ? { animatedGroups } : {};
  const ambientMode = doc.motion?.ambientBackground;
  const ambientBase = ambientMode === "flow"
    ? ambientBackgroundTiming.flowCycleMs
    : ambientMode === "drift"
      ? ambientBackgroundTiming.driftCycleMs
      : ambientBackgroundTiming.breatheCycleMs;
  const ambientCycleMs = hasAmbientBg ? ambientBase / speed : 0;
  const loopable = (hasIdle || hasAmbientBg) && !hasOneShot && !hasCamera;
  // Si solo hay movimiento ambiental `idle` o fondo vivo, se usa un ciclo completo para cerrar sin brinco.
  if (loopable) {
    const baseCycle = Math.max(maxIdleCycleMs, ambientCycleMs) || motionTiming.idleCycleMs / speed;
    const cycleMs = Math.min(motionTiming.maxDurationMs, Math.max(500, Math.round(baseCycle)));
    return {
      animatedLayers,
      ...groupTag,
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
  const minClipMs = doc.motion?.holdSeconds !== undefined ? 500 : motionTiming.minDurationMs;
  // Si hay animación de salida (`exit`), el último cuadro debe alcanzar `totalDurationMs` para cerrar en opacidad 0.
  const seamlessRequested = resolveDocumentLoop(doc.motion) && (hasIdle || hasAmbientBg) && roundedExitMs === 0;
  const dominantCycleMs = Math.max(maxIdleCycleMs, ambientCycleMs);
  const totalDurationMs = seamlessRequested
    ? resolveSeamlessLoopDurationMs(rawTotal, dominantCycleMs, minClipMs, motionTiming.maxDurationMs)
    : Math.min(motionTiming.maxDurationMs, Math.max(minClipMs, rawTotal));
  const holdMs = Math.max(0, totalDurationMs - roundedEntranceEndMs - roundedExitMs);

  return {
    animatedLayers,
    ...groupTag,
    hiddenAnimatedLayers,
    maxStep,
    entranceEndMs: roundedEntranceEndMs,
    holdMs,
    totalDurationMs,
    speed,
    loopable: seamlessRequested,
  };
}
