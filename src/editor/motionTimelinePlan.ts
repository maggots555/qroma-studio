import { effectiveLayerSpeed, resolveDocumentSpeed, type DocumentMotion } from "./documentMotion";
import {
  acceptsCamera,
  acceptsCountUp,
  acceptsDataReveal,
  acceptsLayerMotion,
  acceptsTextReveal,
  isActiveMotion,
  layerMotionDelayMs,
  motionStepLimits,
  motionTiming,
  type DocumentMotionSummary,
  type LayerMotion,
} from "./layerMotion";

/** Capa mínima necesaria para construir una fila en la mini línea de tiempo visual. */
export type TimelineLayerLike = {
  id: string;
  name: string;
  kind: string;
  style: string;
  assetId: string | null;
  visible?: boolean;
  locked?: boolean;
  design?: { textCurve?: number };
  motion?: LayerMotion;
};

/** Pista calculada para una capa visible animada dentro de la mini línea de tiempo. */
export type MotionTimelineTrack = {
  id: string;
  name: string;
  step: number;
  locked: boolean;
  /** Inicio de la capa en milisegundos según su `step` y el ritmo global. */
  delayMs: number;
  /** Milisegundo en el que termina su entrada/revelado principal (`delayMs` si solo tiene `idle`). */
  entranceEndMs: number;
  /** Milisegundo donde arranca su salida `exit` (o `null` si la capa no tiene `exit`). */
  exitStartMs: number | null;
  /** Milisegundo donde finaliza su salida `exit` (o `null` si no tiene `exit`). */
  exitEndMs: number | null;
  /** true cuando la capa tiene movimiento continuo (`idle` o `camera`). */
  hasContinuous: boolean;
  /** Etiquetas cortas descriptivas (p. ej. `blurIn`, `maskUp`, `nudge`, `blurOut`). */
  tags: string[];
};

/** Calcula la duración de entrada base en milisegundos según el tipo de entrada. */
function entranceBaseMs(entrance: LayerMotion["entrance"]): number {
  if (!entrance || entrance === "none") return 0;
  return entrance === "drawStroke" ? motionTiming.drawStrokeMs : motionTiming.entranceMs;
}

/**
 * Construye la lista ordenada de pistas visuales para la mini línea de tiempo a partir del
 * documento y su resumen de animación. Es pura (sin DOM) y refleja exactamente el mismo reloj
 * que `evaluateLayerMotion` y el exportador de video.
 */
export function buildMotionTimelineTracks(
  doc: { layers: readonly TimelineLayerLike[]; motion?: DocumentMotion },
  summary: Pick<DocumentMotionSummary, "totalDurationMs">,
): MotionTimelineTrack[] {
  const totalMs = Math.max(1, summary.totalDurationMs);
  const tracks: Array<MotionTimelineTrack & { order: number }> = [];

  doc.layers.forEach((layer, order) => {
    if (layer.visible === false || !acceptsLayerMotion(layer) || !isActiveMotion(layer.motion)) return;
    const motion = layer.motion!;
    const step = motion.step ?? 0;
    const delayMs = Math.min(totalMs, Math.round(layerMotionDelayMs(motion, doc.motion)));
    const rate = effectiveLayerSpeed(doc.motion, motion.speed);

    const entranceDur = entranceBaseMs(motion.entrance) / rate;
    const dataDur = motion.dataReveal && acceptsDataReveal(layer) ? motionTiming.dataRevealMs / rate : 0;
    const countDur = motion.countUp && acceptsCountUp(layer) ? motionTiming.dataRevealMs / rate : 0;
    const textDur = motion.textReveal && motion.textReveal !== "none" && acceptsTextReveal(layer)
      ? motionTiming.textRevealMs / rate
      : 0;
    const oneShotDur = Math.max(entranceDur, dataDur, countDur, textDur);
    const entranceEndMs = Math.min(totalMs, Math.round(delayMs + oneShotDur));

    let exitStartMs: number | null = null;
    let exitEndMs: number | null = null;
    if (motion.exit && motion.exit !== "none") {
      const exitDur = motionTiming.exitMs / rate;
      exitStartMs = Math.min(totalMs, Math.round(Math.max(entranceEndMs, totalMs - exitDur)));
      exitEndMs = totalMs;
    }

    const hasIdle = Boolean(motion.idle && motion.idle !== "none");
    const hasCamera = Boolean(motion.camera && motion.camera !== "none" && acceptsCamera(layer));
    const tags: string[] = [];
    if (motion.entrance && motion.entrance !== "none") tags.push(motion.entrance);
    if (motion.textReveal && motion.textReveal !== "none") tags.push(motion.textReveal);
    if (motion.dataReveal) tags.push("data");
    if (motion.countUp) tags.push("KPI");
    if (hasCamera) tags.push(motion.camera!);
    if (hasIdle) tags.push(motion.idle!);
    if (motion.exit && motion.exit !== "none") tags.push(`→${motion.exit}`);

    tracks.push({
      id: layer.id,
      name: layer.name,
      step,
      locked: Boolean(layer.locked),
      delayMs,
      entranceEndMs,
      exitStartMs,
      exitEndMs,
      hasContinuous: hasIdle || hasCamera,
      tags,
      order,
    });
  });

  // Ordena por `step` ascendente para leer la coreografía de arriba a abajo; empates conservan orden de capas.
  tracks.sort((a, b) => (a.step !== b.step ? a.step - b.step : a.order - b.order));
  return tracks.map(({ order: _order, ...track }) => track);
}

/**
 * Convierte un desplazamiento horizontal `deltaPx` sobre una pista de ancho `trackWidthPx`
 * en un nuevo índice entero `step` dentro de `[0, 20]`, escalado al ritmo global del documento.
 */
export function stepFromTimelineDrag(
  initialStep: number,
  deltaPx: number,
  trackWidthPx: number,
  totalDurationMs: number,
  docMotion?: DocumentMotion,
): number {
  if (!Number.isFinite(deltaPx) || !Number.isFinite(trackWidthPx) || trackWidthPx <= 1) {
    return Math.max(motionStepLimits.min, Math.min(motionStepLimits.max, Math.round(initialStep)));
  }
  const safeDuration = Math.max(1, totalDurationMs);
  const deltaMs = (deltaPx / trackWidthPx) * safeDuration;
  const stepMs = motionTiming.staggerMs / resolveDocumentSpeed(docMotion);
  const nextStep = Math.round(initialStep + deltaMs / Math.max(1, stepMs));
  return Math.max(motionStepLimits.min, Math.min(motionStepLimits.max, nextStep));
}
