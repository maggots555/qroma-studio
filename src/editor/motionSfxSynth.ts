import type { MotionExportPlan } from "./exportMotion";
import { groupMotionDelayMs, isActiveGroupMotion } from "./groupMotion";
import {
  acceptsCountUp,
  acceptsDataReveal,
  acceptsLayerMotion,
  acceptsTextReveal,
  isActiveMotion,
  layerMotionDelayMs,
  motionTiming,
} from "./layerMotion";
import type { TemplateDocument } from "./model";
import { resolveEmphasisWindowMs } from "./motionEmphasis";
import { effectiveLayerSpeed } from "./documentMotion";
import type { PreparedAudioPcm } from "./audioTrack";

/**
 * Sintetizador DSP 100 % offline y determinista de micro-sonidos sincronizados (`audioSfx`)
 * para videos MP4 y WebM de Qroma Studio.
 *
 * Genera toques sonoros muy discretos y limpios (whoosh filtrado en transiciones de lámina,
 * pop suave en entradas clave, campana cálida en KPIs/datos y destello breve en `emphasis`)
 * a partir de los instantes exactos del plan de exportación, sin archivos externos ni AudioContext.
 */

/** Modos disponibles de micro-sonidos sincronizados al exportar MP4 o WebM. */
export const motionSfxModes = ["none", "sutil", "pop"] as const;
export type MotionSfxMode = (typeof motionSfxModes)[number];

/** Etiquetas y descripciones en español para el selector de micro-sonidos en el Editor. */
export const motionSfxMeta: Record<MotionSfxMode, { label: string; hint: string }> = {
  none: { label: "Sin micro-sonidos", hint: "No agrega efectos sonoros sobre transiciones ni golpes." },
  sutil: { label: "Sutil (editorial)", hint: "Whoosh suave en transiciones y toques muy discretos en KPIs y énfasis." },
  pop: { label: "Pop (redes)", hint: "Toques más vivos en entradas pop, contadores KPI y cambios de lámina." },
};

/** Tipo de evento sonoro detectado sobre la línea de tiempo determinista. */
export type MotionSfxEventKind = "transition" | "pop" | "kpi" | "emphasis";

/** Evento puntual en milisegundos dentro de la línea de tiempo total del video. */
export type MotionSfxEvent = {
  /** Instante exacto en milisegundos desde el inicio del video. */
  timeMs: number;
  /** Familia del micro-sonido a sintetizar. */
  kind: MotionSfxEventKind;
};

/** Separación mínima en milisegundos entre eventos de la misma familia para evitar saturación. */
const minEventGapMs: Record<MotionSfxEventKind, number> = {
  transition: 280,
  pop: 160,
  kpi: 180,
  emphasis: 180,
};

/** Tope de eventos por video para conservar síntesis instantánea incluso en presentaciones largas. */
const maxSfxEvents = 140;

const popEntrances = new Set(["popScale", "bounceIn", "tiltIn"]);

/**
 * Extrae de forma pura y determinista los instantes clave (transiciones, golpes pop/rebote,
 * revelados KPI/datos y énfasis puntuales) a partir de los documentos efectivos y su plan de video.
 * Cuando el plan incluye `frames` cuantizados al FPS de salida, lee el inicio real de cada lámina
 * desde su primer cuadro para evitar deriva acumulada en series largas.
 */
export function collectMotionSfxEvents(
  docs: readonly TemplateDocument[],
  plan: Pick<MotionExportPlan, "slides" | "totalDurationMs"> & Partial<Pick<MotionExportPlan, "frames">>,
): MotionSfxEvent[] {
  const raw: MotionSfxEvent[] = [];
  const slideStartByIndex = new Map<number, number>();
  if (plan.frames?.length) {
    for (const frame of plan.frames) {
      if (!slideStartByIndex.has(frame.slideIndex)) {
        slideStartByIndex.set(frame.slideIndex, frame.timestampUs / 1000);
      }
    }
  }
  const effectiveTotalMs = plan.frames?.length
    ? Math.max(
        plan.totalDurationMs,
        (plan.frames[plan.frames.length - 1]!.timestampUs + plan.frames[plan.frames.length - 1]!.durationUs) / 1000,
      )
    : plan.totalDurationMs;

  let slideOffsetMs = 0;

  for (let i = 0; i < plan.slides.length; i += 1) {
    const slideSummary = plan.slides[i];
    const doc = docs[slideSummary.index];
    if (!doc) continue;
    const actualSlideStartMs = slideStartByIndex.get(i) ?? slideOffsetMs;

    // 1. Transición entre láminas (`i > 0` con transición distinta de `"none"`).
    if (i > 0 && slideSummary.transition !== "none") {
      raw.push({ timeMs: Math.max(0, actualSlideStartMs - 20), kind: "transition" });
    }

    // 2. Capas visibles animadas de esta lámina (entradas pop/bounce, KPIs/datos y énfasis).
    for (const item of doc.layers) {
      if (item.visible === false || !acceptsLayerMotion(item) || !isActiveMotion(item.motion)) continue;
      const motion = item.motion!;
      const delayMs = layerMotionDelayMs(motion, doc.motion);
      const rate = effectiveLayerSpeed(doc.motion, motion.speed);

      if ((motion.countUp && acceptsCountUp(item)) || (motion.dataReveal && acceptsDataReveal(item))) {
        raw.push({ timeMs: actualSlideStartMs + delayMs, kind: "kpi" });
      } else if (motion.entrance && popEntrances.has(motion.entrance)) {
        raw.push({ timeMs: actualSlideStartMs + delayMs, kind: "pop" });
      }

      if (motion.emphasis && motion.emphasis !== "none") {
        // Mismo cálculo de cierre one-shot que `evaluateLayerMotion` (entrada, datos, countUp y textReveal).
        const entDur = motion.entrance && motion.entrance !== "none"
          ? (motion.entrance === "drawStroke" ? motionTiming.drawStrokeMs : motionTiming.entranceMs) / rate
          : 0;
        const dataDur = (motion.dataReveal && acceptsDataReveal(item)) || (motion.countUp && acceptsCountUp(item))
          ? motionTiming.dataRevealMs / rate
          : 0;
        const textDur = motion.textReveal && motion.textReveal !== "none" && acceptsTextReveal(item)
          ? motionTiming.textRevealMs / rate
          : 0;
        const oneShotDur = Math.max(entDur, dataDur, textDur);
        const oneShotEnd = oneShotDur > 0 ? delayMs + oneShotDur : 0;
        const win = resolveEmphasisWindowMs(motion.emphasis, motion.emphasisStep, oneShotEnd, motion.speed, doc.motion);
        if (win) {
          raw.push({ timeMs: actualSlideStartMs + win.startMs, kind: "emphasis" });
        }
      }
    }

    // 3. Grupos animados con al menos una capa visible y entrada `popScale`, `bounceIn` o `tiltIn`.
    if (doc.groups?.length) {
      const visibleLayerIds = new Set(doc.layers.filter((layer) => layer.visible !== false).map((layer) => layer.id));
      for (const group of doc.groups) {
        if (!isActiveGroupMotion(group.motion)) continue;
        if (!group.layerIds.some((id) => visibleLayerIds.has(id))) continue;
        if (group.motion?.entrance && popEntrances.has(group.motion.entrance)) {
          raw.push({
            timeMs: actualSlideStartMs + groupMotionDelayMs(group.motion, doc.motion),
            kind: "pop",
          });
        }
      }
    }

    slideOffsetMs += slideSummary.durationMs;
  }

  // Ordena cronológicamente y desduplica eventos muy cercanos para mantener un audio aireado y limpio.
  raw.sort((a, b) => a.timeMs - b.timeMs);
  const lastByKind: Partial<Record<MotionSfxEventKind, number>> = {};
  const filtered: MotionSfxEvent[] = [];
  for (const ev of raw) {
    if (ev.timeMs < 0 || ev.timeMs > effectiveTotalMs - 40) continue;
    const prev = lastByKind[ev.kind];
    if (prev !== undefined && ev.timeMs - prev < minEventGapMs[ev.kind]) continue;
    lastByKind[ev.kind] = ev.timeMs;
    filtered.push({ timeMs: Math.round(ev.timeMs), kind: ev.kind });
    if (filtered.length >= maxSfxEvents) break;
  }
  return filtered;
}

/** Generador pseudoaleatorio determinista (LCG) para producir ruido filtrado reproducible en whoosh. */
function nextNoise(state: { seed: number }): number {
  state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0;
  return (state.seed / 0xffffffff) * 2 - 1;
}

/** Estampa un micro-whoosh de aire suavemente paneado sobre los canales estéreo. */
function renderWhoosh(left: Float32Array, right: Float32Array, startFrame: number, sr: number, gain: number): void {
  const durFrames = Math.round(0.24 * sr);
  const rng = { seed: (startFrame * 2654435761) >>> 0 || 1337 };
  let lp = 0;
  let hp = 0;
  for (let i = 0; i < durFrames; i += 1) {
    const idx = startFrame + i;
    if (idx < 0 || idx >= left.length) continue;
    const u = i / durFrames;
    const env = Math.sin(u * Math.PI) ** 2;
    // Barrido de filtro paso-banda suave (sube brillo en el centro y vuelve a aire cálido).
    const alpha = 0.04 + 0.16 * Math.sin(u * Math.PI);
    const white = nextNoise(rng);
    lp += alpha * (white - lp);
    hp += 0.015 * (lp - hp);
    const sample = (lp - hp) * env * gain * 1.45;
    const pan = 0.35 + 0.3 * u;
    left[idx] += sample * (1 - pan * 0.45);
    right[idx] += sample * (0.55 + pan * 0.45);
  }
}

/** Estampa un pop suave con barrido rápido de tono (estilo golpe táctil de interfaz). */
function renderPop(left: Float32Array, right: Float32Array, startFrame: number, sr: number, gain: number, bright: boolean): void {
  const durFrames = Math.round(0.085 * sr);
  let phase = 0;
  const fStart = bright ? 290 : 230;
  const fEnd = bright ? 580 : 410;
  for (let i = 0; i < durFrames; i += 1) {
    const idx = startFrame + i;
    if (idx < 0 || idx >= left.length) continue;
    const u = i / durFrames;
    const attack = Math.min(1, i / Math.max(1, sr * 0.004));
    const decay = Math.exp(-u * 6.2);
    const freq = fStart + (fEnd - fStart) * (1 - Math.exp(-u * 5));
    phase += (2 * Math.PI * freq) / sr;
    const sample = Math.sin(phase) * attack * decay * gain;
    left[idx] += sample;
    right[idx] += sample;
  }
}

/** Estampa una campana cálida de dos armónicos para revelados KPI y gráficas. */
function renderKpiChime(left: Float32Array, right: Float32Array, startFrame: number, sr: number, gain: number): void {
  const durFrames = Math.round(0.16 * sr);
  const f1 = 880;
  const f2 = 1318.5;
  for (let i = 0; i < durFrames; i += 1) {
    const idx = startFrame + i;
    if (idx < 0 || idx >= left.length) continue;
    const t = i / sr;
    const attack = Math.min(1, i / Math.max(1, sr * 0.005));
    const env = attack * Math.exp(-t * 24);
    const tone = (Math.sin(2 * Math.PI * f1 * t) * 0.72 + Math.sin(2 * Math.PI * f2 * t) * 0.28) * env * gain;
    left[idx] += tone * 0.96;
    right[idx] += tone * 1.04;
  }
}

/** Estampa un destello ascendente de dos notas muy finas para el gesto puntual `emphasis`. */
function renderEmphasisSparkle(left: Float32Array, right: Float32Array, startFrame: number, sr: number, gain: number): void {
  const durFrames = Math.round(0.18 * sr);
  const split = Math.round(0.055 * sr);
  for (let i = 0; i < durFrames; i += 1) {
    const idx = startFrame + i;
    if (idx < 0 || idx >= left.length) continue;
    const t = i / sr;
    const a1 = Math.min(1, i / Math.max(1, sr * 0.004)) * Math.exp(-t * 26);
    const n1 = Math.sin(2 * Math.PI * 1174.66 * t) * a1 * 0.65;
    let n2 = 0;
    if (i >= split) {
      const t2 = (i - split) / sr;
      const a2 = Math.min(1, (i - split) / Math.max(1, sr * 0.004)) * Math.exp(-t2 * 22);
      n2 = Math.sin(2 * Math.PI * 1760 * t2) * a2 * 0.55;
    }
    const sample = (n1 + n2) * gain;
    left[idx] += sample * 1.04;
    right[idx] += sample * 0.96;
  }
}

/** Duración efectiva del cuerpo sonoro (en segundos) para cada familia de micro-SFX. */
const sfxBodyDurationSec: Record<MotionSfxEventKind, number> = {
  transition: 0.24,
  pop: 0.085,
  kpi: 0.16,
  emphasis: 0.18,
};

/**
 * Parámetros de atenuación automática (*sidechain ducking*) aplicada a la música de fondo
 * cuando suena un micro-sonido, para que cada efecto se escuche nítido sin tapar la mezcla.
 */
const sfxDuckProfile: Record<Exclude<MotionSfxMode, "none">, { floor: number; attackSec: number; releaseSec: number }> = {
  // En modo sutil baja la música ~5 dB (a 56 %) y regresa suavemente en 180 ms.
  sutil: { floor: 0.56, attackSec: 0.018, releaseSec: 0.18 },
  // En modo pop abre más espacio (~8.9 dB, a 36 %) con recuperación fluida de 220 ms.
  pop: { floor: 0.36, attackSec: 0.02, releaseSec: 0.22 },
};

/**
 * Calcula una envolvente determinista de atenuación (`0..1`) para la música de fondo durante
 * cada evento de micro-SFX. Usa rampas cosenoidales suaves de ataque anticipado y recuperación
 * (`Math.min` en solapes) para evitar clics o bombeos bruscos.
 */
export function computeSfxDuckEnvelope(
  totalFrames: number,
  sampleRate: number,
  events: readonly MotionSfxEvent[],
  mode: MotionSfxMode,
): Float32Array {
  const safeFrames = Math.max(0, Math.floor(totalFrames));
  const envelope = new Float32Array(safeFrames);
  envelope.fill(1);
  if (mode === "none" || !events.length || safeFrames === 0) return envelope;

  const { floor, attackSec, releaseSec } = sfxDuckProfile[mode];
  const sr = Math.max(1, sampleRate);
  const attackFrames = Math.max(1, Math.round(attackSec * sr));
  const releaseFrames = Math.max(1, Math.round(releaseSec * sr));

  for (const event of events) {
    const startFrame = Math.round((event.timeMs / 1000) * sr);
    const bodyFrames = Math.max(1, Math.round(sfxBodyDurationSec[event.kind] * sr));
    const attackStart = startFrame - attackFrames;
    const holdEnd = startFrame + bodyFrames;
    const releaseEnd = holdEnd + releaseFrames;
    const lo = Math.max(0, attackStart);
    const hi = Math.min(safeFrames, releaseEnd);

    for (let i = lo; i < hi; i += 1) {
      let gain: number;
      if (i < startFrame) {
        const u = (i - attackStart) / attackFrames;
        // Rampa cosenoidal suave de 1.0 hacia `floor` justo antes de que arranque el golpe sonoro.
        gain = 1 - (1 - floor) * (0.5 - 0.5 * Math.cos(u * Math.PI));
      } else if (i < holdEnd) {
        gain = floor;
      } else {
        const u = (i - holdEnd) / releaseFrames;
        // Recuperación suave de `floor` de vuelta a 1.0 para que la música respire sin salto.
        gain = floor + (1 - floor) * (0.5 - 0.5 * Math.cos(u * Math.PI));
      }
      if (gain < envelope[i]!) envelope[i] = gain;
    }
  }
  return envelope;
}

/**
 * Mezcla los micro-sonidos sincronizados sobre un buffer PCM estéreo existente (o sobre silencio
 * cuando el usuario pidió solo `audioSfx` sin música), atenuando automáticamente la música de fondo
 * (*sidechain ducking*) durante cada efecto y aplicando limitación suave para cero distorsión.
 */
export function mixMotionSfxIntoPcm(
  basePcm: PreparedAudioPcm,
  events: readonly MotionSfxEvent[],
  mode: MotionSfxMode,
): PreparedAudioPcm {
  if (mode === "none" || !events.length) return basePcm;
  const sr = basePcm.sampleRate;
  const left = new Float32Array(basePcm.channels[0]);
  const right = new Float32Array(basePcm.channels[1] ?? basePcm.channels[0]);
  const bright = mode === "pop";
  // Aplica auto-ducking solo a la música de fondo antes de estampar los micro-SFX limpios encima.
  const duckEnvelope = computeSfxDuckEnvelope(left.length, sr, events, mode);
  for (let i = 0; i < left.length; i += 1) {
    const g = duckEnvelope[i]!;
    left[i] = left[i]! * g;
    right[i] = right[i]! * g;
  }
  // Niveles discretos (-18 dB en sutil, -12 dB en pop) para acompañar sin dominar la música ni la voz.
  const baseGain = bright ? 0.24 : 0.13;

  for (const event of events) {
    const startFrame = Math.round((event.timeMs / 1000) * sr);
    if (event.kind === "transition") {
      renderWhoosh(left, right, startFrame, sr, baseGain * 0.9);
    } else if (event.kind === "pop") {
      renderPop(left, right, startFrame, sr, baseGain * 0.85, bright);
    } else if (event.kind === "kpi") {
      renderKpiChime(left, right, startFrame, sr, baseGain * 0.72);
    } else if (event.kind === "emphasis") {
      renderEmphasisSparkle(left, right, startFrame, sr, baseGain * 0.78);
    }
  }

  // Limitador suave (`tanh`) para garantizar que música + SFX nunca saturen por encima de ±0.98.
  for (let i = 0; i < left.length; i += 1) {
    left[i] = Math.tanh(left[i]! * 1.05) * 0.96;
    right[i] = Math.tanh(right[i]! * 1.05) * 0.96;
  }

  return {
    sampleRate: sr,
    numberOfChannels: 2,
    totalFrames: left.length,
    channels: [left, right],
  };
}
