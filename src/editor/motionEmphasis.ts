import { effectiveLayerSpeed, resolveDocumentFeel, resolveDocumentSpeed, type DocumentMotion } from "./documentMotion";
import { clamp01, motionFeelProfile } from "./layerMotionMath";
import { aliasKey } from "./recipeValues";

/**
 * Énfasis puntual en escena (`layer.motion.emphasis` y `layer.motion.emphasisStep`).
 *
 * Permite dar un único gesto de atención sobre una capa ya visible (como un código QR,
 * un botón CTA o una cifra KPI) en un escalón `step` posterior, sin dejarla latiendo todo
 * el video ni introducir fotogramas clave manuales. Toda la matemática es pura y determinista.
 */

/** Catálogo acotado de gestos puntuales de énfasis disponibles tras aparecer la capa. */
export const motionEmphases = ["none", "pulse", "pop", "nudge", "shimmer"] as const;
export type MotionEmphasis = (typeof motionEmphases)[number];

/** Etiquetas en español para el selector de énfasis puntual en el Inspector. */
export const motionEmphasisLabels: Record<MotionEmphasis, string> = {
  none: "Sin énfasis",
  pulse: "Latido único",
  pop: "Golpe pop único",
  nudge: "Guiño único",
  shimmer: "Destello único",
};

/** Constantes de duración y separación mínima (en milisegundos) para el énfasis puntual. */
export const motionEmphasisTiming = {
  /** Duración base de un gesto de énfasis puntual a velocidad 1×. */
  durationMs: 620,
  /** Respiro mínimo tras completar la entrada de la capa antes de disparar el énfasis. */
  afterEntranceGapMs: 120,
  /** Retraso base por cada escalón `step` (alineado con `motionTiming.staggerMs`). */
  staggerMs: 154,
  /** Escala adicional máxima en `"pulse"` (+6 %). */
  pulseScaleBoost: 0.06,
  /** Escala adicional máxima en `"pop"` (+10 %). */
  popScaleBoost: 0.1,
  /** Escala adicional máxima en `"nudge"` (+4.5 %) y giro (±4.5°). */
  nudgeScaleBoost: 0.045,
  nudgeTiltDeg: 4.5,
  /** Caída mínima de opacidad en el destello único `"shimmer"` (`1.0 → 0.72 → 1.0`). */
  shimmerMinOpacity: 0.72,
} as const;

const emphasisAliases: Record<string, MotionEmphasis> = {
  none: "none",
  ninguno: "none",
  ninguna: "none",
  off: "none",
  pulse: "pulse",
  pulso: "pulse",
  latido: "pulse",
  pulseonce: "pulse",
  pop: "pop",
  poponce: "pop",
  golpe: "pop",
  resalte: "pop",
  nudge: "nudge",
  guino: "nudge",
  nudgeonce: "nudge",
  atencion: "nudge",
  shimmer: "shimmer",
  destello: "shimmer",
  brillo: "shimmer",
  flash: "shimmer",
};

/** Traduce un texto o alias conocido al valor canónico de `emphasis`, conservando desconocidos para validación. */
export function normalizeEmphasisValue(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const key = aliasKey(value);
  return emphasisAliases[key] ?? value;
}

/**
 * Absorbe alias de `emphasis` y `emphasisStep` desde la raíz de `set` o dentro de `motion`
 * y devuelve `true` si se encontró algún campo relacionado.
 */
export function foldEmphasisAliases(
  set: Record<string, unknown>,
  motion: Record<string, unknown>,
): boolean {
  let touched = false;
  const rootPairs: Array<[string, "emphasis" | "emphasisStep"]> = [
    ["emphasis", "emphasis"], ["enfasis", "emphasis"], ["motionEmphasis", "emphasis"],
    ["emphasisStep", "emphasisStep"], ["pasoEnfasis", "emphasisStep"], ["emphasis_step", "emphasisStep"],
  ];
  for (const [alias, canonical] of rootPairs) {
    if (set[alias] !== undefined) {
      if (motion[canonical] === undefined) motion[canonical] = set[alias];
      delete set[alias];
      touched = true;
    }
  }
  const nestedPairs: Array<[string, "emphasis" | "emphasisStep"]> = [
    ["enfasis", "emphasis"], ["atencion", "emphasis"], ["destello", "emphasis"],
    ["pasoEnfasis", "emphasisStep"], ["paso-enfasis", "emphasisStep"], ["emphasis-step", "emphasisStep"], ["emphasis_step", "emphasisStep"],
  ];
  for (const [alias, canonical] of nestedPairs) {
    if (motion[alias] !== undefined) {
      if (motion[canonical] === undefined) motion[canonical] = motion[alias];
      delete motion[alias];
      touched = true;
    }
  }
  if (motion.emphasis !== undefined) {
    motion.emphasis = normalizeEmphasisValue(motion.emphasis);
    touched = true;
  }
  if (typeof motion.emphasisStep === "string" && /^\d+$/.test(motion.emphasisStep.trim())) {
    motion.emphasisStep = Number(motion.emphasisStep.trim());
    touched = true;
  }
  return touched;
}

/**
 * Calcula la ventana `[startMs, endMs]` en milisegundos donde ocurre el énfasis puntual.
 * Garantiza que nunca choque con la entrada propia de la capa: si `emphasisStep` cae antes de que
 * la capa termine su entrada/revelado (`oneShotEndMs`), espera un breve respiro automático.
 */
export function resolveEmphasisWindowMs(
  emphasis: MotionEmphasis | undefined,
  emphasisStep: number | undefined,
  oneShotEndMs: number,
  layerSpeed: number | undefined,
  docMotion?: DocumentMotion,
): { startMs: number; durationMs: number; endMs: number } | null {
  if (!emphasis || emphasis === "none") return null;
  const feelScale = motionFeelProfile(resolveDocumentFeel(docMotion)).staggerScale;
  const docSpeed = resolveDocumentSpeed(docMotion);
  const clampedStep = Math.max(0, Math.min(20, Math.round(emphasisStep ?? 0)));
  const requestedStartMs = (clampedStep * motionEmphasisTiming.staggerMs * feelScale) / docSpeed;
  const rate = effectiveLayerSpeed(docMotion, layerSpeed);
  const minAfterEntrance = oneShotEndMs > 0
    ? oneShotEndMs + motionEmphasisTiming.afterEntranceGapMs / rate
    : 0;
  const startMs = Math.max(requestedStartMs, minAfterEntrance);
  const durationMs = motionEmphasisTiming.durationMs / rate;
  return { startMs, durationMs, endMs: startMs + durationMs };
}

/**
 * Aplica in-place el gesto de énfasis puntual en el instante `timeMs`, amortiguado por `exitDamping`
 * para que nunca brinque si coincide con la salida final de la lámina.
 * Fuera de `[startMs, endMs]` no modifica la pose (regreso exacto a reposo).
 */
export function applyEmphasisPose(
  pose: { opacityFactor: number; scale: number; rotationOffset: number },
  emphasis: MotionEmphasis | undefined,
  timeMs: number,
  window: { startMs: number; durationMs: number; endMs: number } | null,
  exitDamping: number,
): void {
  if (!emphasis || emphasis === "none" || !window) return;
  if (timeMs <= window.startMs || timeMs >= window.endMs) return;
  const progress = clamp01((timeMs - window.startMs) / Math.max(1, window.durationMs));
  // Campana suave `sin(π·t)` que parte en 0, alcanza su pico y regresa exactamente a 0 al terminar.
  const bell = Math.sin(progress * Math.PI) * clamp01(exitDamping);

  if (emphasis === "pulse") {
    pose.scale *= 1 + bell * motionEmphasisTiming.pulseScaleBoost;
  } else if (emphasis === "pop") {
    // Arranque rápido (pico al 30 % del gesto) y asentamiento elástico limpio de vuelta a 1.
    const sharpBell = Math.sin(Math.pow(progress, 0.65) * Math.PI) * clamp01(exitDamping);
    pose.scale *= 1 + sharpBell * motionEmphasisTiming.popScaleBoost;
  } else if (emphasis === "nudge") {
    pose.scale *= 1 + bell * motionEmphasisTiming.nudgeScaleBoost;
    pose.rotationOffset += Math.sin(progress * Math.PI * 3) * motionEmphasisTiming.nudgeTiltDeg * bell;
  } else if (emphasis === "shimmer") {
    const drop = (1 - motionEmphasisTiming.shimmerMinOpacity) * bell;
    pose.opacityFactor *= 1 - drop;
  }
}
