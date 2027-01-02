import { z } from "zod";
import {
  clampMotionSpeed,
  effectiveLayerSpeed,
  motionSpeedLimits,
  resolveDocumentFeel,
  resolveDocumentLoop,
  resolveDocumentSpeed,
  type DocumentMotion,
} from "./documentMotion";
import { harmonicCycleMs } from "./motionLoop";
import { layerSelectionBounds, type Bounds } from "./layerLayout";
import {
  applyExitPose,
  applyIdlePose,
  clamp01,
  evaluateEntrancePose,
  motionAmplitudes,
  motionFeelProfile,
  type LayerClipReveal,
} from "./layerMotionMath";
import { motionExits, motionStepLimits, type MotionExit } from "./motionRules";
import {
  groupIncludesBackground,
  groupMotionStaggers,
  groupStaggerStepMs,
  type GroupMotionStagger,
} from "./groupMotionStagger";

export { groupIncludesBackground, groupMotionStaggers, groupStaggerStepMs, type GroupMotionStagger };

/**
 * Motor puro y determinista de animación rígida a nivel de grupo (`group.motion`).
 *
 * Permite animar una pieza física compuesta (por ejemplo un sello de lacre con su corazón,
 * un globo de diálogo con su texto o un boleto con sus columnas) como un solo bloque sólido
 * alrededor del centro geométrico del grupo, conservando distancias y ángulos entre miembros
 * sin alterar su orden de dibujo (`z-index`), `clipTo` ni `backdropBlur`.
 */

/** Entradas editoriales admitidas por un grupo (excluye `drawStroke`, exclusivo de trazos). */
export const groupMotionEntrances = [
  "none",
  "fade",
  "fadeUp",
  "fadeDown",
  "fadeLeft",
  "fadeRight",
  "popScale",
  "zoomIn",
  "bounceIn",
  "tiltIn",
  "wipeLeft",
  "wipeRight",
  "wipeUp",
  "wipeDown",
  "blurIn",
] as const;
export type GroupMotionEntrance = (typeof groupMotionEntrances)[number];

/** Movimientos ambientales admitidos por un grupo (excluye `marquee`, exclusivo de `textMarquee`). */
export const groupMotionIdles = ["none", "float", "pulse", "sway", "spinSlow", "shimmer", "nudge"] as const;
export type GroupMotionIdle = (typeof groupMotionIdles)[number];

/** Tiempos base compartidos con el reloj único de Qroma (`motionTiming` en `layerMotion.ts`). */
const groupMotionTiming = {
  staggerMs: 154,
  entranceMs: 528,
  exitMs: 420,
  idleCycleMs: 3080,
  idleRampMs: 440,
} as const;

/**
 * Esquema estricto de `group.motion` en el documento v1 (`.qroma`).
 * Compatible con Gemini (sin números dentro de `enum`) y 100 % retrocompatible al ser opcional.
 */
export const groupMotionSchema = z.strictObject({
  entrance: z.enum(groupMotionEntrances)
    .describe("Entrada rígida del grupo completo: none, fade, fadeUp/Down/Left/Right, popScale, zoomIn, bounceIn, tiltIn, wipeLeft/Right/Up/Down o blurIn.")
    .optional(),
  step: z.number().int().min(motionStepLimits.min).max(motionStepLimits.max)
    .describe("Orden de secuencia del grupo en la coreografía (entero de 0 a 20).")
    .optional(),
  idle: z.enum(groupMotionIdles)
    .describe("Movimiento ambiental continuo del grupo completo tras aparecer: none, float, pulse, sway, spinSlow, shimmer o nudge.")
    .optional(),
  exit: z.enum(motionExits)
    .describe("Salida editorial del grupo completo al cierre de la lámina.")
    .optional(),
  speed: z.number().min(motionSpeedLimits.min).max(motionSpeedLimits.max)
    .describe("Velocidad propia del grupo (0.5 = más pausado, 1 = normal, 2 = doble de ágil).")
    .optional(),
  stagger: z.enum(groupMotionStaggers)
    .describe("Cascada automática entre los hijos del grupo: none (bloque rígido, defecto), agil (65 ms entre capas) o suave (115 ms entre capas en orden de dibujo).")
    .optional(),
});

export type GroupMotion = z.infer<typeof groupMotionSchema>;

/** Pose rígida evaluada para un grupo en un instante `timeMs`. */
export type GroupMotionPose = {
  opacityFactor: number;
  offsetX: number;
  offsetY: number;
  scale: number;
  rotationOffset: number;
  blurPx: number;
  clipReveal: LayerClipReveal;
};

/** Contexto rígido ya evaluado para un grupo activo en el cuadro actual. */
export type ActiveGroupMotion = {
  pose: GroupMotionPose;
  bounds: Bounds;
};

/** Comprueba si una configuración `group.motion` produce algún efecto visual real. */
export function isActiveGroupMotion(motion: GroupMotion | undefined): boolean {
  if (!motion) return false;
  return (
    (motion.entrance !== undefined && motion.entrance !== "none") ||
    (motion.idle !== undefined && motion.idle !== "none") ||
    (motion.exit !== undefined && motion.exit !== "none")
  );
}

/**
 * Limpia valores neutros (`none`, `step: 0`, `speed: 1`) y devuelve `undefined` si no queda
 * ningún efecto activo, evitando guardar metadatos vacíos en el documento v1.
 */
export function cleanGroupMotion(motion: GroupMotion | undefined): GroupMotion | undefined {
  if (!motion) return undefined;
  const cleaned: GroupMotion = {};
  if (motion.entrance && motion.entrance !== "none") cleaned.entrance = motion.entrance;
  if (motion.idle && motion.idle !== "none") cleaned.idle = motion.idle;
  if (motion.exit && motion.exit !== "none") cleaned.exit = motion.exit;
  if (!isActiveGroupMotion(cleaned)) return undefined;
  if (motion.step !== undefined && motion.step > 0) cleaned.step = motion.step;
  if (motion.speed !== undefined && Number.isFinite(motion.speed)) {
    const speed = clampMotionSpeed(motion.speed);
    if (Math.abs(speed - motionSpeedLimits.default) >= 1e-4) cleaned.speed = speed;
  }
  // Conserva `stagger` solo cuando el grupo tiene entrada activa y el modo no es el defecto `"none"`.
  if (cleaned.entrance && motion.stagger && motion.stagger !== "none") {
    cleaned.stagger = motion.stagger;
  }
  return cleaned;
}

/** Combina un parche parcial sobre `group.motion`; `null` elimina la animación del grupo. */
export function patchGroupMotion(
  current: GroupMotion | undefined,
  patch: Partial<GroupMotion> | null | undefined,
): GroupMotion | undefined {
  if (patch === null) return undefined;
  if (patch === undefined) return current;
  return cleanGroupMotion({ ...current, ...patch });
}

/**
 * Actualiza inmutablemente `group.motion` dentro del documento conservando el resto de grupos.
 * Si el documento incluye sus capas y el grupo contiene un fondo, solo permite limpiar (`null`).
 */
export function setLayerGroupMotion<
  TDoc extends {
    layers?: readonly { id: string; kind: string }[];
    groups?: readonly { id: string; layerIds?: readonly string[]; motion?: GroupMotion }[];
  },
>(doc: TDoc, group: { id: string; layerIds?: readonly string[] }, patch: Partial<GroupMotion> | null): TDoc {
  if (!doc.groups) return doc;
  const target = doc.groups.find((entry) => entry.id === group.id);
  if (!target) return doc;
  const memberIds = target.layerIds ?? group.layerIds;
  if (patch !== null && doc.layers && memberIds && groupIncludesBackground(doc.layers, { layerIds: memberIds })) {
    throw Error("Un grupo con animación no puede incluir la capa de fondo.");
  }
  return {
    ...doc,
    groups: doc.groups.map((entry) => {
      if (entry.id !== group.id) return entry;
      const nextMotion = patchGroupMotion(entry.motion, patch);
      const { motion: _removed, ...rest } = entry;
      return nextMotion ? { ...rest, motion: nextMotion } : rest;
    }),
  };
}

/**
 * Valida dentro de `documentSchema.superRefine` que un grupo con `motion` no incluya
 * una capa `background` (el fondo base usa `doc.motion.ambientBackground`, no traslación rígida).
 */
export function validateGroupMotions(
  doc: {
    layers: readonly { id: string; kind: string }[];
    groups?: readonly { id: string; layerIds: readonly string[]; motion?: GroupMotion }[];
  },
  ctx: z.RefinementCtx,
): void {
  if (!doc.groups?.length) return;
  const layerKinds = new Map(doc.layers.map((item) => [item.id, item.kind]));
  for (const [index, group] of doc.groups.entries()) {
    if (!group.motion) continue;
    const hasBackground = group.layerIds.some((id) => layerKinds.get(id) === "background");
    if (hasBackground) {
      ctx.addIssue({
        code: "custom",
        path: ["groups", index, "motion"],
        message: "Un grupo con animación no puede incluir la capa de fondo",
      });
    }
  }
}

/** Calcula el retraso en milisegundos de un grupo a partir de `step`, ritmo y carácter global. */
export function groupMotionDelayMs(motion: GroupMotion | undefined, docMotion?: DocumentMotion): number {
  const step = motion?.step ?? 0;
  const feelScale = motionFeelProfile(resolveDocumentFeel(docMotion)).staggerScale;
  return (Math.max(0, Math.min(motionStepLimits.max, step)) * groupMotionTiming.staggerMs * feelScale)
    / resolveDocumentSpeed(docMotion);
}

/**
 * Evalúa la pose determinista de un grupo (o de un miembro concreto en cascada con `memberOffsetMs`)
 * en el instante `timeMs` (en ms). Cuando `memberOffsetMs > 0`, escalona la entrada del miembro
 * pero mantiene sincronizada la fase del movimiento continuo `idle` con el reloj del grupo.
 */
export function evaluateGroupMotion(
  motion: GroupMotion | undefined,
  timeMs: number | undefined,
  docMotion?: DocumentMotion,
  clipDurationMs?: number,
  memberOffsetMs = 0,
): GroupMotionPose | null {
  if (timeMs === undefined || !Number.isFinite(timeMs) || !isActiveGroupMotion(motion)) return null;
  const active = motion!;
  const t = Math.max(0, timeMs);
  const feel = resolveDocumentFeel(docMotion);
  const feelProfile = motionFeelProfile(feel);
  const baseDelayMs = groupMotionDelayMs(active, docMotion);
  const delayMs = baseDelayMs + Math.max(0, memberOffsetMs);
  const elapsed = t - delayMs;
  const rate = effectiveLayerSpeed(docMotion, active.speed);
  const entrance = active.entrance ?? "none";
  const exit: MotionExit = active.exit ?? "none";
  const entranceDur = entrance !== "none" ? groupMotionTiming.entranceMs / rate : 0;
  const exitDur = exit !== "none" ? groupMotionTiming.exitMs / rate : 0;
  const idleCycleDur = groupMotionTiming.idleCycleMs / rate;
  const spinCycleDur = motionAmplitudes.spinSlowCycleMs / rate;
  const idleRampDur = groupMotionTiming.idleRampMs / rate;

  const pose = evaluateEntrancePose(entrance, elapsed, entranceDur, false, feel);

  let easedExit = 0;
  if (exit !== "none" && clipDurationMs !== undefined && Number.isFinite(clipDurationMs) && clipDurationMs > 0 && exitDur > 0) {
    const oneShotEnd = delayMs + entranceDur;
    const exitStart = Math.max(oneShotEnd, clipDurationMs - exitDur);
    if (t > exitStart) {
      easedExit = feelProfile.easeExit((t - exitStart) / Math.max(1, clipDurationMs - exitStart));
    }
  }

  const idle = active.idle ?? "none";
  if (idle !== "none") {
    const idleStart = delayMs + entranceDur;
    if (t > idleStart) {
      const localElapsed = t - idleStart;
      const phaseElapsed = Math.max(0, t - (baseDelayMs + entranceDur));
      const loopEnabled = resolveDocumentLoop(docMotion);
      const loopSpan = entranceDur > 0 && clipDurationMs
        ? Math.max(1, clipDurationMs - (baseDelayMs + entranceDur))
        : clipDurationMs;
      const ramp = entranceDur > 0 ? clamp01(localElapsed / idleRampDur) : 1;
      applyIdlePose(
        pose,
        idle,
        phaseElapsed,
        harmonicCycleMs(idleCycleDur, loopSpan, loopEnabled),
        harmonicCycleMs(spinCycleDur, loopSpan, loopEnabled),
        ramp,
        1 - easedExit,
        harmonicCycleMs(motionAmplitudes.nudgeCycleMs / rate, loopSpan, loopEnabled),
      );
    }
  }

  applyExitPose(pose, exit, easedExit);

  return {
    opacityFactor: pose.opacityFactor,
    offsetX: pose.offsetX === 0 ? 0 : pose.offsetX,
    offsetY: pose.offsetY === 0 ? 0 : pose.offsetY,
    scale: pose.scale,
    rotationOffset: pose.rotationOffset === 0 ? 0 : pose.rotationOffset,
    blurPx: pose.blurPx <= 0.01 ? 0 : pose.blurPx,
    clipReveal: pose.clipReveal,
  };
}

/**
 * Construye un mapa `layerId → ActiveGroupMotion` con la pose rígida y la caja envolvente
 * de cada grupo visible que tenga `group.motion` activo en el instante `timeMs`.
 */
export function buildGroupMotionMap(
  doc: {
    layers: readonly {
      id: string;
      kind: string;
      style: string;
      visible?: boolean;
      x: number;
      y: number;
      width: number;
      height: number;
      rotation: number;
    }[];
    groups?: readonly { id: string; layerIds: readonly string[]; motion?: GroupMotion }[];
    motion?: DocumentMotion;
  },
  timeMs: number | undefined,
  clipDurationMs?: number,
): Map<string, ActiveGroupMotion> | null {
  if (timeMs === undefined || !doc.groups?.length) return null;
  const byId = new Map(doc.layers.map((item, idx) => [item.id, { item, idx }]));
  let map: Map<string, ActiveGroupMotion> | null = null;

  for (const group of doc.groups) {
    if (!isActiveGroupMotion(group.motion)) continue;
    const visibleWithOrder = group.layerIds
      .map((id) => byId.get(id))
      .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry && entry.item.visible !== false && entry.item.kind !== "background"));
    if (!visibleWithOrder.length) continue;
    const visibleMembers = visibleWithOrder.map((entry) => entry.item);
    const bounds = layerSelectionBounds(visibleMembers as never, doc.layers as never);
    if (!bounds) continue;
    const staggerStep = groupStaggerStepMs(group.motion!.stagger, doc.motion);

    if (staggerStep <= 0) {
      const pose = evaluateGroupMotion(group.motion, timeMs, doc.motion, clipDurationMs);
      if (!pose) continue;
      if (!map) map = new Map();
      const entry: ActiveGroupMotion = { pose, bounds };
      for (const member of visibleMembers) map.set(member.id, entry);
      continue;
    }

    // En modo cascada, ordena de atrás hacia delante según `doc.layers` (tarjeta → etiqueta → texto).
    const ordered = [...visibleWithOrder].sort((a, b) => a.idx - b.idx);
    if (!map) map = new Map();
    ordered.forEach(({ item: member }, cascadeIdx) => {
      const pose = evaluateGroupMotion(group.motion, timeMs, doc.motion, clipDurationMs, cascadeIdx * staggerStep);
      if (pose) map!.set(member.id, { pose, bounds });
    });
  }
  return map;
}

/**
 * Compone el `LayerMotionFrame` propio de una capa miembro con la transformación rígida
 * de su grupo alrededor del centro geométrico de `group.bounds`.
 *
 * Al girar o escalar el grupo, el centro de cada capa miembro orbita alrededor del centro
 * común del grupo conservando distancias y ángulos exactos como un solo objeto físico.
 */
export function composeLayerMotionWithGroup<
  TFrame extends {
    opacityFactor: number;
    offsetX: number;
    offsetY: number;
    scale: number;
    rotationOffset: number;
    blurPx: number;
    clipReveal: LayerClipReveal;
  },
>(
  layer: { x: number; y: number; width: number; height: number; rotation: number },
  layerFrame: TFrame,
  groupMotion: ActiveGroupMotion,
): TFrame {
  const { pose, bounds } = groupMotion;
  // Centro actual de la capa miembro en coordenadas del anuncio (respetando `layer.rotation`).
  const halfW = layer.width / 2;
  const halfH = layer.height / 2;
  const layerRad = (layer.rotation * Math.PI) / 180;
  const layerCx = layer.x + halfW * Math.cos(layerRad) - halfH * Math.sin(layerRad);
  const layerCy = layer.y + halfW * Math.sin(layerRad) + halfH * Math.cos(layerRad);

  // Centro del grupo envolvente: pivote común de escala y rotación rígida.
  const groupCx = bounds.x + bounds.width / 2;
  const groupCy = bounds.y + bounds.height / 2;
  const relX = layerCx - groupCx;
  const relY = layerCy - groupCy;

  // Rota y escala el vector relativo alrededor del centro del grupo, y suma la traslación del grupo.
  const groupRad = (pose.rotationOffset * Math.PI) / 180;
  const cos = Math.cos(groupRad);
  const sin = Math.sin(groupRad);
  const targetCx = groupCx + pose.offsetX + (relX * cos - relY * sin) * pose.scale;
  const targetCy = groupCy + pose.offsetY + (relX * sin + relY * cos) * pose.scale;

  const extraOffsetX = targetCx - layerCx;
  const extraOffsetY = targetCy - layerCy;

  return {
    ...layerFrame,
    opacityFactor: clamp01(layerFrame.opacityFactor * pose.opacityFactor),
    offsetX: layerFrame.offsetX + extraOffsetX,
    offsetY: layerFrame.offsetY + extraOffsetY,
    scale: layerFrame.scale * pose.scale,
    rotationOffset: layerFrame.rotationOffset + pose.rotationOffset,
    blurPx: Math.min(12, Math.max(layerFrame.blurPx, pose.blurPx)),
    clipReveal: layerFrame.clipReveal ?? pose.clipReveal,
  };
}

/** Contribución agregada de todos los grupos animados de un documento al reloj global. */
export type GroupMotionSummaryContribution = {
  animatedGroups: number;
  hiddenAnimatedGroups: number;
  maxStep: number;
  entranceEndMs: number;
  maxExitMs: number;
  maxIdleCycleMs: number;
  hasOneShot: boolean;
  hasIdle: boolean;
};

/**
 * Resume las contribuciones de duración, paso máximo y ciclos `idle` de todos los grupos
 * con `group.motion` activo para que `summarizeDocumentMotion` conserve un solo reloj.
 */
export function summarizeGroupMotionContributions(
  doc: {
    layers: readonly { id?: string; visible?: boolean }[];
    groups?: readonly { layerIds: readonly string[]; motion?: GroupMotion }[];
    motion?: DocumentMotion;
  },
): GroupMotionSummaryContribution {
  const result: GroupMotionSummaryContribution = {
    animatedGroups: 0,
    hiddenAnimatedGroups: 0,
    maxStep: 0,
    entranceEndMs: 0,
    maxExitMs: 0,
    maxIdleCycleMs: 0,
    hasOneShot: false,
    hasIdle: false,
  };
  if (!doc.groups?.length) return result;

  const visibleById = new Map(
    doc.layers.filter((item) => item.id).map((item) => [item.id!, item.visible !== false]),
  );
  for (const group of doc.groups) {
    if (!isActiveGroupMotion(group.motion)) continue;
    const visibleCount = visibleById.size === 0
      ? group.layerIds.length
      : group.layerIds.filter((id) => visibleById.get(id)).length;
    if (visibleCount === 0) {
      result.hiddenAnimatedGroups += 1;
      continue;
    }
    result.animatedGroups += 1;
    const motion = group.motion!;
    const step = motion.step ?? 0;
    if (step > result.maxStep) result.maxStep = step;
    const delayMs = groupMotionDelayMs(motion, doc.motion);
    const rate = effectiveLayerSpeed(doc.motion, motion.speed);
    const entranceDur = motion.entrance && motion.entrance !== "none" ? groupMotionTiming.entranceMs / rate : 0;
    const cascadeSpanMs = entranceDur > 0 && visibleCount > 1
      ? (visibleCount - 1) * groupStaggerStepMs(motion.stagger, doc.motion)
      : 0;
    const exitDur = motion.exit && motion.exit !== "none" ? groupMotionTiming.exitMs / rate : 0;
    if (entranceDur > 0) {
      result.hasOneShot = true;
      result.entranceEndMs = Math.max(result.entranceEndMs, delayMs + cascadeSpanMs + entranceDur);
    }
    if (exitDur > 0) {
      result.hasOneShot = true;
      result.maxExitMs = Math.max(result.maxExitMs, exitDur);
    }
    if (motion.idle && motion.idle !== "none") {
      result.hasIdle = true;
      const cycleBase = motion.idle === "spinSlow"
        ? motionAmplitudes.spinSlowCycleMs
        : motion.idle === "nudge"
          ? motionAmplitudes.nudgeCycleMs
          : groupMotionTiming.idleCycleMs;
      result.maxIdleCycleMs = Math.max(result.maxIdleCycleMs, cycleBase / rate);
    }
  }
  return result;
}
