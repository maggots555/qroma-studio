import type { MotionFeel } from "./documentMotion";
import type { MotionEntrance, MotionExit, MotionIdle } from "./motionRules";

/**
 * Curvas puras y evaluadores de pose (entrada, movimiento continuo `idle` y salida `exit`)
 * extraídos de `layerMotion.ts` para mantener ambos módulos claros y muy debajo de 500 líneas.
 *
 * Todas las funciones aquí son deterministas y no dependen del DOM ni de Konva.
 */

/** Recorte direccional tipo cortina (`wipeLeft`/`wipeRight`/`wipeUp`/`wipeDown`) sobre la caja local. */
export type LayerClipReveal = {
  /** Dirección desde la cual avanza la cortina (`left`, `right`, `up` = abajo→arriba, `down` = arriba→abajo). */
  direction: "left" | "right" | "up" | "down";
  /** Fracción visible `0..1` del lado recorrido de la capa. */
  progress: number;
} | null;

/** Magnitudes editoriales sutiles de desplazamiento, escala, ángulo, enfoque y brillo en unidades del lienzo. */
export const motionAmplitudes = {
  /** Desplazamiento direccional inicial en píxeles del anuncio para `fadeUp`/`fadeDown`/`fadeLeft`/`fadeRight`. */
  fadeUpPx: 16,
  /** Escala inicial (factor 0..1) desde la que crece `popScale`. */
  popScaleFrom: 0.94,
  /** Escala inicial limpia sin rebote (factor 0..1) para `zoomIn`. */
  zoomInScaleFrom: 0.88,
  /** Escala inicial (factor 0..1) desde la que rebota `bounceIn`. */
  bounceScaleFrom: 0.84,
  /** Inclinación inicial/final en grados para `tiltIn` (−6° → 0°) y `tiltOut` (0° → +6°). */
  tiltDeg: 6,
  /** Desenfoque máximo en píxeles del lienzo para `blurIn` (12 → 0) y `blurOut` (0 → 12). */
  blurMaxPx: 12,
  /** Escala final en la salida `zoomOut` (1.0 → 0.90). */
  exitZoomOutTo: 0.9,
  /** Desplazamiento vertical máximo (±px) del bucle suave `float`. */
  idleFloatPx: 3,
  /** Variación relativa máxima de escala (±factor) del bucle suave `pulse`. */
  idlePulseFactor: 0.015,
  /** Oscilación angular máxima (±grados) del vaivén `sway`. */
  idleSwayDeg: 2.5,
  /** Opacidad mínima del destello ambiental `shimmer` (`0.86..1.0`). */
  idleShimmerMin: 0.86,
  /** Duración base en milisegundos de una vuelta completa (360°) en `spinSlow`. */
  spinSlowCycleMs: 10000,
  /** Duración base en milisegundos de un ciclo periódico `nudge` (25 % guiño + 75 % reposo). */
  nudgeCycleMs: 2800,
  /** Duración base en milisegundos para desplazar una unidad completa de `textMarquee`. */
  marqueeCycleMs: 4200,
} as const;

/** Acota cualquier número al rango cerrado `[0, 1]`. */
export function clamp01(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/** Curva suave de desaceleración cúbica (`easeOutCubic`) para entradas editoriales limpias. */
export function easeOutCubic(progress: number): number {
  const t = clamp01(progress);
  return 1 - (1 - t) ** 3;
}

/** Curva rápida con asentamiento quirúrgico (`easeOutQuint`) para el carácter `"agil"`. */
export function easeOutQuint(progress: number): number {
  const t = clamp01(progress);
  return 1 - (1 - t) ** 5;
}

/** Curva suave de aceleración cúbica (`easeInCubic`), espejo natural de `easeOutCubic` para salidas `exit`. */
export function easeInCubic(progress: number): number {
  const t = clamp01(progress);
  return t ** 3;
}

/** Curva de aceleración cuadrática (`easeInQuad`) para salidas rápidas en carácter `"agil"`. */
export function easeInQuad(progress: number): number {
  const t = clamp01(progress);
  return t * t;
}

/**
 * Curva de resorte parametrizada (`easeOutBack`): parte de 0, rebasa brevemente según `overshoot`
 * y asienta exactamente en `1` al completar `progress === 1`.
 */
export function easeOutSpring(progress: number, overshoot = 1.15): number {
  const t = clamp01(progress);
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const c1 = Math.max(0, overshoot);
  const c3 = c1 + 1;
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
}

/**
 * Curva de resorte corto muy contenido (`easeOutBack` suave):
 * parte de 0, rebasa apenas ~3 % al final y asienta exactamente en 1 sin rebotes exagerados.
 */
export function easeOutSoftSpring(progress: number): number {
  return easeOutSpring(progress, 1.15);
}

/** Parámetros de sensación derivados de `doc.motion.feel` (`suave`, `agil` o `elastico`). */
export type MotionFeelProfile = {
  travelScale: number;
  staggerScale: number;
  popOvershoot: number;
  easeEntrance: (t: number) => number;
  easeExit: (t: number) => number;
};

/** Devuelve las curvas y factores de recorrido propios de cada carácter de movimiento `feel`. */
export function motionFeelProfile(feel: MotionFeel = "suave"): MotionFeelProfile {
  if (feel === "agil") {
    return {
      travelScale: 0.75,
      staggerScale: 0.85,
      popOvershoot: 0,
      easeEntrance: easeOutQuint,
      easeExit: easeInQuad,
    };
  }
  if (feel === "elastico") {
    return {
      travelScale: 1.25,
      staggerScale: 0.92,
      popOvershoot: 1.65,
      easeEntrance: (t) => easeOutSpring(t, 1.05),
      easeExit: easeInCubic,
    };
  }
  return {
    travelScale: 1,
    staggerScale: 1,
    popOvershoot: 1.15,
    easeEntrance: easeOutCubic,
    easeExit: easeInCubic,
  };
}

/**
 * Curva elástica controlada (`easeOutBounce` amortiguada) para `bounceIn`:
 * ofrece un rebote juguetón y limpio en stickers, badges y CTA, asentando exactamente en `1`.
 */
export function easeOutBounce(progress: number): number {
  const t = clamp01(progress);
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const n1 = 7.5625;
  const d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) {
    const k = t - 1.5 / d1;
    return n1 * k * k + 0.75;
  }
  if (t < 2.5 / d1) {
    const k = t - 2.25 / d1;
    return n1 * k * k + 0.9375;
  }
  const k = t - 2.625 / d1;
  return n1 * k * k + 0.984375;
}

/** Resultado espacial de evaluar la fase 1 (`entrance`) de una capa. */
export type EntrancePose = {
  opacityFactor: number;
  offsetX: number;
  offsetY: number;
  scale: number;
  rotationOffset: number;
  blurPx: number;
  strokeRevealProgress: number;
  clipReveal: LayerClipReveal;
};

/**
 * Evalúa la pose de entrada (`entrance`) en `elapsed` milisegundos respecto al `step` de la capa.
 * `allowDrawStroke` indica si la capa es un trazo compatible con `drawStroke`, y `feel` ajusta
 * la curva de aceleración y el recorrido (`suave`, `agil` o `elastico`).
 */
export function evaluateEntrancePose(
  entrance: MotionEntrance,
  elapsed: number,
  entranceDur: number,
  allowDrawStroke: boolean,
  feel: MotionFeel = "suave",
): EntrancePose {
  const pose: EntrancePose = {
    opacityFactor: 1,
    offsetX: 0,
    offsetY: 0,
    scale: 1,
    rotationOffset: 0,
    blurPx: 0,
    strokeRevealProgress: 1,
    clipReveal: null,
  };
  if (entrance === "none" || entranceDur <= 0) return pose;
  const profile = motionFeelProfile(feel);

  if (entrance === "fade") {
    pose.opacityFactor = elapsed <= 0 ? 0 : clamp01(profile.easeEntrance(elapsed / entranceDur));
    return pose;
  }

  if (entrance === "fadeUp" || entrance === "fadeDown" || entrance === "fadeLeft" || entrance === "fadeRight") {
    const progress = elapsed <= 0 ? 0 : clamp01(elapsed / entranceDur);
    const eased = progress <= 0 ? 0 : profile.easeEntrance(progress);
    pose.opacityFactor = progress <= 0 ? 0 : clamp01(easeOutCubic(Math.min(1, progress * (feel === "elastico" ? 1.35 : 1))));
    const travel = (1 - eased) * motionAmplitudes.fadeUpPx * profile.travelScale;
    if (Math.abs(travel) > 1e-4) {
      if (entrance === "fadeUp") pose.offsetY = travel;
      else if (entrance === "fadeDown") pose.offsetY = -travel;
      else if (entrance === "fadeLeft") pose.offsetX = travel;
      else pose.offsetX = -travel;
    }
    return pose;
  }

  if (entrance === "popScale") {
    const progress = elapsed <= 0 ? 0 : clamp01(elapsed / entranceDur);
    pose.opacityFactor = easeOutCubic(clamp01(progress * 1.4));
    const sprung = elapsed <= 0
      ? 0
      : profile.popOvershoot > 0
        ? easeOutSpring(progress, profile.popOvershoot)
        : profile.easeEntrance(progress);
    pose.scale = motionAmplitudes.popScaleFrom + (1 - motionAmplitudes.popScaleFrom) * sprung;
    return pose;
  }

  if (entrance === "zoomIn") {
    const progress = elapsed <= 0 ? 0 : clamp01(elapsed / entranceDur);
    const eased = progress <= 0 ? 0 : profile.easeEntrance(progress);
    pose.opacityFactor = clamp01(eased);
    pose.scale = motionAmplitudes.zoomInScaleFrom + (1 - motionAmplitudes.zoomInScaleFrom) * eased;
    return pose;
  }

  if (entrance === "bounceIn") {
    const progress = elapsed <= 0 ? 0 : clamp01(elapsed / entranceDur);
    pose.opacityFactor = easeOutCubic(clamp01(progress * 1.8));
    const bounced = elapsed <= 0 ? 0 : easeOutBounce(progress);
    pose.scale = motionAmplitudes.bounceScaleFrom + (1 - motionAmplitudes.bounceScaleFrom) * bounced;
    return pose;
  }

  if (entrance === "tiltIn") {
    const progress = elapsed <= 0 ? 0 : clamp01(elapsed / entranceDur);
    const eased = progress <= 0 ? 0 : profile.easeEntrance(progress);
    pose.opacityFactor = clamp01(eased);
    pose.scale = motionAmplitudes.popScaleFrom + (1 - motionAmplitudes.popScaleFrom) * eased;
    pose.rotationOffset = -(1 - eased) * motionAmplitudes.tiltDeg;
    return pose;
  }

  if (entrance === "blurIn") {
    const eased = elapsed <= 0 ? 0 : clamp01(profile.easeEntrance(elapsed / entranceDur));
    pose.opacityFactor = eased;
    pose.blurPx = Math.round((1 - eased) * motionAmplitudes.blurMaxPx * 100) / 100;
    return pose;
  }

  if (entrance === "wipeLeft" || entrance === "wipeRight" || entrance === "wipeUp" || entrance === "wipeDown") {
    const eased = elapsed <= 0 ? 0 : clamp01(profile.easeEntrance(elapsed / entranceDur));
    pose.opacityFactor = elapsed <= 0 ? 0 : 1;
    const direction = entrance === "wipeLeft"
      ? "left"
      : entrance === "wipeRight"
        ? "right"
        : entrance === "wipeUp"
          ? "up"
          : "down";
    // Al completar `eased >= 0.999` deja `clipReveal = null` para no recortar sombras ni bordes en reposo.
    pose.clipReveal = eased >= 0.999 ? null : { direction, progress: eased };
    return pose;
  }

  if (entrance === "drawStroke" && allowDrawStroke) {
    const eased = elapsed <= 0 ? 0 : clamp01(profile.easeEntrance(elapsed / entranceDur));
    pose.strokeRevealProgress = eased;
    pose.opacityFactor = elapsed <= 0 ? 0 : 1;
  }
  return pose;
}

/**
 * Aplica in-place el desplazamiento ambiental continuo (`idle`) tras terminar la entrada,
 * respetando la amortiguación al entrar (`ramp`) y al salir (`exitDamping`).
 * Acepta opcionalmente `nudgeCycleDur` ya armonizado para que `idle: "nudge"` cierre en fase
 * cuando `doc.motion.loop` está activo.
 */
export function applyIdlePose(
  pose: { opacityFactor: number; offsetY: number; scale: number; rotationOffset: number },
  idle: MotionIdle,
  idleElapsed: number,
  idleCycleDur: number,
  spinCycleDur: number,
  ramp: number,
  exitDamping: number,
  nudgeCycleDur?: number,
): void {
  if (idle === "none" || idleElapsed <= 0) return;

  if (idle === "spinSlow") {
    // Giro continuo de 360° en sentido horario; no se multiplica por `exitDamping` para evitar retrocesos al salir.
    const turns = (idleElapsed / Math.max(1, spinCycleDur)) * 360;
    pose.rotationOffset += turns * ramp;
    return;
  }

  if (idle === "nudge") {
    // Guiño periódico de atención: actúa en el primer 25 % de cada ciclo y descansa el 75 % restante.
    const nudgeCycle = Math.max(1, nudgeCycleDur ?? motionAmplitudes.nudgeCycleMs * (idleCycleDur / 3080));
    const phase = (idleElapsed % nudgeCycle) / nudgeCycle;
    if (phase < 0.25) {
      const localT = phase / 0.25;
      const envelope = Math.sin(localT * Math.PI) * ramp * exitDamping;
      pose.scale *= 1 + envelope * 0.04;
      pose.rotationOffset += Math.sin(localT * Math.PI * 3) * 4 * envelope;
    }
    return;
  }

  if (idle === "marquee") return;

  const wave = Math.sin((idleElapsed / Math.max(1, idleCycleDur)) * Math.PI * 2) * ramp * exitDamping;
  if (idle === "float") {
    pose.offsetY += -wave * motionAmplitudes.idleFloatPx;
  } else if (idle === "pulse") {
    pose.scale *= 1 + wave * motionAmplitudes.idlePulseFactor;
  } else if (idle === "sway") {
    pose.rotationOffset += wave * motionAmplitudes.idleSwayDeg;
  } else if (idle === "shimmer") {
    // Oscila suavemente entre `idleShimmerMin` (0.86) y `1.0` sin bajar nunca de 0.86.
    const unitWave = (1 - Math.cos((idleElapsed / Math.max(1, idleCycleDur)) * Math.PI * 2)) / 2;
    const depth = (1 - motionAmplitudes.idleShimmerMin) * ramp * exitDamping;
    pose.opacityFactor *= 1 - unitWave * depth;
  }
}

/**
 * Aplica in-place la animación de salida (`exit`) al cierre de la lámina (`easedExit` en `0..1`).
 */
export function applyExitPose(
  pose: { opacityFactor: number; offsetX: number; offsetY: number; scale: number; rotationOffset: number; blurPx: number },
  exit: MotionExit,
  easedExit: number,
): void {
  if (exit === "none" || easedExit <= 0) return;
  pose.opacityFactor *= 1 - easedExit;
  const travel = easedExit * motionAmplitudes.fadeUpPx;
  if (exit === "fadeUp") pose.offsetY -= travel;
  else if (exit === "fadeDown") pose.offsetY += travel;
  else if (exit === "fadeLeft") pose.offsetX -= travel;
  else if (exit === "fadeRight") pose.offsetX += travel;
  else if (exit === "popScale") pose.scale *= 1 - easedExit * (1 - motionAmplitudes.popScaleFrom);
  else if (exit === "tiltOut") {
    pose.rotationOffset += easedExit * motionAmplitudes.tiltDeg;
    pose.scale *= 1 - easedExit * (1 - motionAmplitudes.popScaleFrom);
  } else if (exit === "zoomOut") {
    pose.scale *= 1 - easedExit * (1 - motionAmplitudes.exitZoomOutTo);
  } else if (exit === "blurOut") {
    pose.blurPx = Math.max(pose.blurPx, Math.round(easedExit * motionAmplitudes.blurMaxPx * 100) / 100);
  }
}
