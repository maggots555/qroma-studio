import {
  synthesizeAmbientAudioPcm,
  type AmbientAudioPreset,
} from "./ambientAudioSynth";
import type { PreparedAudioPcm } from "./audioTrack";
import {
  collectMotionSfxEvents,
  mixMotionSfxIntoPcm,
  type MotionSfxEvent,
  type MotionSfxMode,
} from "./motionSfxSynth";
import type { SeriesPreviewTimeline } from "./seriesPreviewPlan";

/**
 * Síntesis de audio en vivo para la vista previa continua de series (`SeriesPreviewPlayer`).
 *
 * Comparte exactamente el mismo motor offline de música ambiental (`synthesizeAmbientAudioPcm`),
 * detección de eventos clave (`collectMotionSfxEvents`) y mezcla con auto-ducking sidechain
 * (`mixMotionSfxIntoPcm`) que usa la exportación MP4/WebM, de modo que lo que la persona escucha
 * en el diálogo de Vista previa coincide con el archivo final.
 */

/** Frecuencia de muestreo estándar usada por el sintetizador de vista previa y exportación. */
const previewSampleRate = 44100;

/** Crea un buffer PCM estéreo silencioso con la duración exacta en milisegundos de la serie. */
function createSilentPreviewPcm(durationMs: number): PreparedAudioPcm {
  const totalFrames = Math.max(1, Math.round((Math.max(1, durationMs) / 1000) * previewSampleRate));
  return {
    sampleRate: previewSampleRate,
    numberOfChannels: 2,
    totalFrames,
    channels: [new Float32Array(totalFrames), new Float32Array(totalFrames)],
  };
}

/**
 * Extrae los eventos de micro-sonidos (`transition`, `pop`, `kpi`, `emphasis`) directamente desde
 * un `SeriesPreviewTimeline`, traduciéndolo a la misma forma que consume `collectMotionSfxEvents`.
 */
export function collectSeriesPreviewSfxEvents(timeline: SeriesPreviewTimeline): MotionSfxEvent[] {
  if (timeline.totalDurationMs <= 0 || !timeline.segments.length) return [];
  const docs = timeline.segments.map((segment) => segment.doc);
  const slides = timeline.segments.map((segment, index) => ({
    index,
    durationMs: segment.durationMs,
    transition: segment.transition,
    animatedLayers: 0,
  }));
  return collectMotionSfxEvents(docs, {
    totalDurationMs: timeline.totalDurationMs,
    slides,
  });
}

/**
 * Construye el buffer PCM estéreo listo para reproducir en `SeriesPreviewPlayer`:
 * - Solo `audioPreset`: música ambiental integrada con entradas y salidas suaves.
 * - Solo `audioSfx`: micro-sonidos sincronizados sobre silencio limpio.
 * - Ambos activos: música ambiental con auto-ducking automático bajo cada micro-SFX.
 * - Ninguno activo (o duración 0): devuelve `null` para no instanciar audio innecesario.
 */
export function buildSeriesPreviewAudioPcm(
  timeline: SeriesPreviewTimeline,
  options: {
    audioPreset?: "" | AmbientAudioPreset;
    audioSfx?: MotionSfxMode;
  },
): PreparedAudioPcm | null {
  const hasPreset = Boolean(options.audioPreset);
  const sfxMode: MotionSfxMode = options.audioSfx ?? "none";
  const hasSfx = sfxMode !== "none";
  if ((!hasPreset && !hasSfx) || timeline.totalDurationMs <= 0 || !timeline.segments.length) {
    return null;
  }

  // Genera la música ambiental cuando se eligió un ambiente, o un lienzo silencioso si solo hay micro-SFX.
  const basePcm = options.audioPreset
    ? synthesizeAmbientAudioPcm(options.audioPreset, timeline.totalDurationMs, {
      volume: 0.72,
      fadeInSeconds: 0.35,
      fadeOutSeconds: 1.2,
    })
    : createSilentPreviewPcm(timeline.totalDurationMs);

  if (!hasSfx) return basePcm;
  const events = collectSeriesPreviewSfxEvents(timeline);
  return mixMotionSfxIntoPcm(basePcm, events, sfxMode);
}
