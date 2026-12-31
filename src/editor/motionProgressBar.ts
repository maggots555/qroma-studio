import { clamp01 } from "./layerMotionMath";
import { defaultProgress, defaultProgressSegments, isProgressBarStyle, progressBarLimits } from "./progressBarGeometry";
import { aliasKey } from "./recipeValues";

/**
 * Sincronización temporal de barras de progreso (`layer.motion.progressSync`) durante videos y vistas previas.
 *
 * Permite que una capa `progressBar` se llene en tiempo real conforme avanza la duración de la lámina
 * (`"slide"`, llenando solo el segmento activo en barras segmentadas estilo Historias de Instagram)
 * o a lo largo de la duración acumulada de toda una serie exportada (`"series"`), conservando intacto
 * el valor final `design.progress` en PNG y PDF estáticos (`timeMs === undefined`).
 */

/** Modos de sincronización temporal disponibles en `layer.motion.progressSync` (exclusivos de `progressBar`). */
export const motionProgressSyncs = ["none", "slide", "series"] as const;
export type MotionProgressSync = (typeof motionProgressSyncs)[number];

/** Etiquetas en español mostradas en el Inspector para `layer.motion.progressSync`. */
export const motionProgressSyncLabels: Record<MotionProgressSync, string> = {
  none: "Fijo (según porcentaje)",
  slide: "Duración de esta lámina",
  series: "Duración total del video",
};

const progressSyncAliases: Record<string, MotionProgressSync> = {
  none: "none",
  ninguno: "none",
  ninguna: "none",
  off: "none",
  fijo: "none",
  slide: "slide",
  lamina: "slide",
  clip: "slide",
  historia: "slide",
  story: "slide",
  stories: "slide",
  series: "series",
  serie: "series",
  video: "series",
  total: "series",
  completo: "series",
  completa: "series",
};

/** Indica si una capa admite sincronización temporal en vivo (`graphic` sin imagen con estilo `progressBar`). */
export function acceptsProgressSync(layer: { kind: string; style: string; assetId: string | null }): boolean {
  return layer.kind === "graphic" && !layer.assetId && isProgressBarStyle(layer.style);
}

/** Traduce un texto, booleano o alias conocido al valor canónico de `progressSync`. */
export function normalizeProgressSyncValue(value: unknown): unknown {
  if (value === true) return "slide";
  if (value === false) return "none";
  if (typeof value !== "string") return value;
  const key = aliasKey(value);
  return progressSyncAliases[key] ?? value;
}

/**
 * Absorbe alias de `progressSync` desde la raíz de `set` o dentro de `motion`
 * y devuelve `true` si encontró algún campo relacionado.
 */
export function foldProgressSyncAliases(
  set: Record<string, unknown>,
  motion: Record<string, unknown>,
): boolean {
  let touched = false;
  for (const key of ["progressSync", "progress-sync", "progress_sync", "progresoVivo", "timelineProgress"] as const) {
    if (set[key] !== undefined) {
      if (motion.progressSync === undefined) motion.progressSync = set[key];
      delete set[key];
      touched = true;
    }
    if (key !== "progressSync" && motion[key] !== undefined) {
      if (motion.progressSync === undefined) motion.progressSync = motion[key];
      delete motion[key];
      touched = true;
    }
  }
  if (motion.progressSync !== undefined) {
    motion.progressSync = normalizeProgressSyncValue(motion.progressSync);
    touched = true;
  }
  return touched;
}

/**
 * Convierte `progress` (0..100) a unidades de segmento encajando redondeos editoriales como `14.3 %` (1/7)
 * o `33.3 %` (3/9) al bloque entero exacto, con el mismo criterio que `progressBarGeometry.ts`.
 */
function snapSegmentUnits(progress: number, segments: number): number {
  const rawUnits = (progress / 100) * segments;
  const nearest = Math.round(rawUnits);
  if (nearest >= 1 && nearest <= segments) {
    const tolerance = Number.isInteger(progress) ? 0.5 : 0.08;
    if (Math.abs(progress - (nearest / segments) * 100) <= tolerance) {
      return nearest;
    }
  }
  return rawUnits;
}

/**
 * Calcula el porcentaje efectivo `0..100` de una `progressBar` en el instante `timeMs`:
 * - En `"slide"` con 1 segmento: recorre linealmente `0 → targetProgress` durante `[0, clipDurationMs]`.
 * - En `"slide"` con 2..12 segmentos: deja llenos al 100 % los segmentos previos y llena en tiempo real
 *   únicamente el segmento activo (estilo Historias de Instagram).
 * - En `"series"`: cuando llega `seriesProgress` (`0..1` del video completo), llena `0 → 100 %`
 *   continuamente a lo largo de toda la serie; si no llega (lámina suelta), respalda en `"slide"`.
 */
export function resolveLiveProgressBarPercent(
  layer: { design?: { progress?: number; segments?: number } },
  mode: MotionProgressSync | undefined,
  timeMs: number | undefined,
  clipDurationMs?: number,
  seriesProgress?: number,
): number | null {
  if (!mode || mode === "none" || timeMs === undefined || !Number.isFinite(timeMs)) return null;

  const rawProgress = layer.design?.progress ?? defaultProgress;
  const targetProgress = Math.min(progressBarLimits.progress.max, Math.max(progressBarLimits.progress.min, rawProgress));
  const rawSegments = Math.round(layer.design?.segments ?? defaultProgressSegments);
  const segments = Math.min(progressBarLimits.segments.max, Math.max(progressBarLimits.segments.min, rawSegments));

  if (mode === "series" && seriesProgress !== undefined && Number.isFinite(seriesProgress)) {
    const ratio = clamp01(seriesProgress);
    const pct = Math.round(ratio * 10000) / 100;
    return segments > 1 && ratio > 0 && ratio < 1 && pct > 0 && pct < 100 && Number.isInteger(pct) ? pct + 0.001 : pct;
  }

  const safeDur = clipDurationMs !== undefined && Number.isFinite(clipDurationMs) && clipDurationMs > 0
    ? clipDurationMs
    : 2400;
  const slideRatio = clamp01(timeMs / safeDur);

  if (segments <= 1) {
    return Math.round(targetProgress * slideRatio * 100) / 100;
  }

  // En barras segmentadas, conserva los bloques previos ya completados y anima solo el bloque activo.
  const targetUnits = snapSegmentUnits(targetProgress, segments);
  const activeStartUnits = Math.max(0, Math.ceil(targetUnits) - 1);
  const activeSpanUnits = Math.max(0, targetUnits - activeStartUnits);
  const liveUnits = activeStartUnits + activeSpanUnits * slideRatio;
  const pct = Math.round(((liveUnits / segments) * 100) * 100) / 100;
  // Evita que un porcentaje intermedio entero (p. ej. 33.00 en 9 segmentos) dispare el encaje estático de ±0.5 %.
  if (slideRatio > 0 && slideRatio < 1 && pct > 0 && pct < 100 && Number.isInteger(pct)) {
    return pct + 0.001;
  }
  return pct;
}

/**
 * Devuelve una copia ligera de `layer` con `design.progress` actualizado al instante `timeMs`
 * cuando tiene `motion.progressSync` activo; en cualquier otro caso devuelve `layer` intacto.
 */
export function applyLiveProgressBarMotion<
  TLayer extends {
    kind: string;
    style: string;
    assetId: string | null;
    design?: { progress?: number; segments?: number };
    motion?: { progressSync?: MotionProgressSync };
  },
>(
  layer: TLayer,
  timeMs: number | undefined,
  clipDurationMs?: number,
  seriesProgress?: number,
): TLayer {
  const mode = layer.motion?.progressSync;
  if (!mode || mode === "none" || timeMs === undefined || !acceptsProgressSync(layer)) return layer;
  const liveProgress = resolveLiveProgressBarPercent(layer, mode, timeMs, clipDurationMs, seriesProgress);
  if (liveProgress === null) return layer;
  return {
    ...layer,
    design: { ...layer.design, progress: liveProgress },
  };
}
