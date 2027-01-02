import { effectiveLayerSpeed, resolveDocumentFeel, resolveDocumentSpeed, type DocumentMotion } from "./documentMotion";
import { groupMotionDelayMs, groupStaggerStepMs, isActiveGroupMotion, type GroupMotion } from "./groupMotion";
import { motionFeelProfile } from "./layerMotionMath";
import { resolveEmphasisWindowMs } from "./motionEmphasis";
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
  /** true cuando la pista corresponde a un grupo animado (`group.motion`). */
  isGroup?: boolean;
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
  doc: {
    layers: readonly TimelineLayerLike[];
    groups?: readonly { id: string; name: string; layerIds: readonly string[]; motion?: GroupMotion }[];
    motion?: DocumentMotion;
  },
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
    const oneShotEnd = oneShotDur > 0 ? delayMs + oneShotDur : 0;
    const emphasisWin = resolveEmphasisWindowMs(motion.emphasis, motion.emphasisStep, oneShotEnd, motion.speed, doc.motion);
    // Si la capa solo tiene `emphasis` (sin entrada ni revelado), su barra inicia donde empieza el énfasis.
    const effectiveDelayMs = oneShotDur === 0 && emphasisWin ? Math.min(totalMs, Math.round(emphasisWin.startMs)) : delayMs;
    const entranceEndMs = Math.min(totalMs, Math.round(Math.max(effectiveDelayMs + oneShotDur, emphasisWin?.endMs ?? 0)));

    let exitStartMs: number | null = null;
    let exitEndMs: number | null = null;
    if (motion.exit && motion.exit !== "none") {
      const exitDur = motionTiming.exitMs / rate;
      exitStartMs = Math.min(totalMs, Math.round(Math.max(entranceEndMs, totalMs - exitDur)));
      exitEndMs = totalMs;
    }

    const hasIdle = Boolean(motion.idle && motion.idle !== "none");
    const hasCamera = Boolean(motion.camera && motion.camera !== "none" && acceptsCamera(layer));
    const hasProgressSync = Boolean(motion.progressSync && motion.progressSync !== "none");
    const tags: string[] = [];
    if (motion.entrance && motion.entrance !== "none") tags.push(motion.entrance);
    if (motion.textReveal && motion.textReveal !== "none") tags.push(motion.textReveal);
    if (motion.dataReveal) tags.push("data");
    if (motion.countUp) tags.push("KPI");
    if (hasCamera) tags.push(motion.camera!);
    if (hasIdle) tags.push(motion.idle!);
    if (hasProgressSync) tags.push(`⏱${motion.progressSync}`);
    if (motion.emphasis && motion.emphasis !== "none") {
      tags.push(motion.emphasisStep ? `✦${motion.emphasis}@${motion.emphasisStep}` : `✦${motion.emphasis}`);
    }
    if (motion.exit && motion.exit !== "none") tags.push(`→${motion.exit}`);

    tracks.push({
      id: layer.id,
      name: layer.name,
      step,
      locked: Boolean(layer.locked),
      delayMs: effectiveDelayMs,
      entranceEndMs,
      exitStartMs,
      exitEndMs,
      hasContinuous: hasIdle || hasCamera || hasProgressSync,
      tags,
      order,
    });
  });

  // Agrega pistas para grupos con animación rígida (`group.motion`) cuando tienen al menos una capa visible.
  if (doc.groups?.length) {
    const byId = new Map(doc.layers.map((item) => [item.id, item]));
    doc.groups.forEach((group, groupIdx) => {
      if (!isActiveGroupMotion(group.motion)) return;
      const members = group.layerIds
        .map((id) => byId.get(id))
        .filter((item): item is TimelineLayerLike => Boolean(item && item.visible !== false));
      if (!members.length) return;
      const motion = group.motion!;
      const step = motion.step ?? 0;
      const delayMs = Math.min(totalMs, Math.round(groupMotionDelayMs(motion, doc.motion)));
      const rate = effectiveLayerSpeed(doc.motion, motion.speed);
      const entranceDur = entranceBaseMs(motion.entrance) / rate;
      const cascadeSpanMs = entranceDur > 0 && members.length > 1
        ? (members.length - 1) * groupStaggerStepMs(motion.stagger, doc.motion)
        : 0;
      const entranceEndMs = Math.min(totalMs, Math.round(delayMs + cascadeSpanMs + entranceDur));
      let exitStartMs: number | null = null;
      let exitEndMs: number | null = null;
      if (motion.exit && motion.exit !== "none") {
        const exitDur = motionTiming.exitMs / rate;
        exitStartMs = Math.min(totalMs, Math.round(Math.max(entranceEndMs, totalMs - exitDur)));
        exitEndMs = totalMs;
      }
      const hasIdle = Boolean(motion.idle && motion.idle !== "none");
      const tags: string[] = ["grupo"];
      if (motion.entrance && motion.entrance !== "none") tags.push(motion.entrance);
      if (motion.stagger && motion.stagger !== "none") tags.push(`cascada:${motion.stagger}`);
      if (hasIdle) tags.push(motion.idle!);
      if (motion.exit && motion.exit !== "none") tags.push(`→${motion.exit}`);
      tracks.push({
        id: group.id,
        name: group.name,
        step,
        locked: members.some((member) => member.locked),
        delayMs,
        entranceEndMs,
        exitStartMs,
        exitEndMs,
        hasContinuous: hasIdle,
        tags,
        isGroup: true,
        order: doc.layers.length + groupIdx,
      });
    });
  }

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
  const feelScale = motionFeelProfile(resolveDocumentFeel(docMotion)).staggerScale;
  const stepMs = (motionTiming.staggerMs * feelScale) / resolveDocumentSpeed(docMotion);
  const nextStep = Math.round(initialStep + deltaMs / Math.max(1, stepMs));
  return Math.max(motionStepLimits.min, Math.min(motionStepLimits.max, nextStep));
}
