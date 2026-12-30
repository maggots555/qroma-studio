import { applyStereoMicroReverb, applyWarmLowPass, applyWarmSoftLimiter } from "./ambientAudioDsp";
import {
  applyAudioEnvelope,
  motionAudioChannels,
  motionAudioSampleRate,
  type MotionAudioInput,
  type PreparedAudioPcm,
} from "./audioTrack";

/** Catálogo oficial de ambientes musicales generativos 100 % offline y sin derechos de autor. */
export const ambientAudioPresets = ["editorial", "tecnologia", "calma", "dinamico"] as const;
export type AmbientAudioPreset = (typeof ambientAudioPresets)[number];

/** Etiquetas y descripciones en español para el selector en el Editor, CLI y MCP. */
export const ambientAudioPresetMeta: Record<AmbientAudioPreset, { label: string; hint: string }> = {
  editorial: { label: "Editorial cálido", hint: "Acordes suaves con pulso moderado para casos y carruseles." },
  tecnologia: { label: "Tecnología moderna", hint: "Arpegio cristalino y bajo sutil para producto y datos." },
  calma: { label: "Calma ambiental", hint: "Pad lento y envolvente para citas, historias y lecturas." },
  dinamico: { label: "Dinámico redes", hint: "Pulso ágil y brillante pensado para Reels y anuncios cortos." },
};

type PresetProfile = {
  chords: readonly (readonly number[])[];
  chordSeconds: number;
  arpRateHz: number;
  arpGain: number;
  arpDecay: number;
  kickRateHz: number;
  kickGain: number;
  padPulseHz: number;
  /** Riqueza armónica del pad (peso de 2.º y 3.er armónico para color Rhodes/lo-fi). */
  harmonicMix: number;
  /** Peso del sub-bajo una octava debajo de la fundamental del acorde. */
  subGain: number;
  /** Frecuencia de corte central del filtro paso-bajo cálido (Hz). */
  filterCutoffHz: number;
  /** Velocidad del barrido LFO del filtro (Hz) y amplitud (Hz). */
  filterLfoHz: number;
  filterSweepHz: number;
  /** Mezcla (`0..0.5`) y cola (`0..0.6`) de la micro-reverberación estéreo. */
  reverbWet: number;
  reverbDecay: number;
};

/** Perfiles armónicos, rítmicos y tímbricos deterministas para los 4 ambientes integrados. */
const presetProfiles: Record<AmbientAudioPreset, PresetProfile> = {
  editorial: {
    chords: [
      [130.81, 196.0, 261.63, 329.63],
      [110.0, 164.81, 220.0, 261.63],
      [146.83, 220.0, 293.66, 349.23],
      [98.0, 146.83, 196.0, 246.94],
    ],
    chordSeconds: 4,
    arpRateHz: 2,
    arpGain: 0.095,
    arpDecay: 5.2,
    kickRateHz: 1,
    kickGain: 0.15,
    padPulseHz: 0.5,
    harmonicMix: 0.28,
    subGain: 0.14,
    filterCutoffHz: 2100,
    filterLfoHz: 0.14,
    filterSweepHz: 480,
    reverbWet: 0.24,
    reverbDecay: 0.36,
  },
  tecnologia: {
    chords: [
      [110.0, 164.81, 220.0, 293.66],
      [87.31, 130.81, 174.61, 261.63],
      [98.0, 146.83, 196.0, 293.66],
      [123.47, 164.81, 246.94, 329.63],
    ],
    chordSeconds: 3.5,
    arpRateHz: 3,
    arpGain: 0.11,
    arpDecay: 6.2,
    kickRateHz: 1.25,
    kickGain: 0.16,
    padPulseHz: 0.65,
    harmonicMix: 0.32,
    subGain: 0.15,
    filterCutoffHz: 3300,
    filterLfoHz: 0.2,
    filterSweepHz: 700,
    reverbWet: 0.22,
    reverbDecay: 0.32,
  },
  calma: {
    chords: [
      [130.81, 196.0, 246.94, 329.63],
      [116.54, 174.61, 220.0, 293.66],
      [110.0, 164.81, 220.0, 261.63],
      [98.0, 146.83, 196.0, 293.66],
    ],
    chordSeconds: 5,
    arpRateHz: 1,
    arpGain: 0.055,
    arpDecay: 3.4,
    kickRateHz: 0,
    kickGain: 0,
    padPulseHz: 0.25,
    harmonicMix: 0.22,
    subGain: 0.16,
    filterCutoffHz: 1450,
    filterLfoHz: 0.1,
    filterSweepHz: 320,
    reverbWet: 0.34,
    reverbDecay: 0.48,
  },
  dinamico: {
    chords: [
      [146.83, 220.0, 293.66, 369.99],
      [110.0, 164.81, 220.0, 277.18],
      [123.47, 185.0, 246.94, 293.66],
      [98.0, 146.83, 196.0, 246.94],
    ],
    chordSeconds: 3,
    arpRateHz: 4,
    arpGain: 0.115,
    arpDecay: 6.8,
    kickRateHz: 2,
    kickGain: 0.19,
    padPulseHz: 1,
    harmonicMix: 0.35,
    subGain: 0.15,
    filterCutoffHz: 3000,
    filterLfoHz: 0.25,
    filterSweepHz: 620,
    reverbWet: 0.16,
    reverbDecay: 0.26,
  },
};

/** Comprueba si una cadena corresponde a un ambiente musical integrado válido. */
export function isAmbientAudioPreset(value: unknown): value is AmbientAudioPreset {
  return typeof value === "string" && (ambientAudioPresets as readonly string[]).includes(value);
}

/**
 * Sintetiza una pista estéreo PCM a 48 kHz 100 % determinista para `preset` y `targetDurationMs`,
 * aplicando volumen y envolventes suaves (`fadeInSeconds` / `fadeOutSeconds`).
 * No requiere archivos externos ni `OfflineAudioContext`, por lo que corre idéntico en navegador y Node.
 */
export function synthesizeAmbientAudioPcm(
  preset: AmbientAudioPreset,
  targetDurationMs: number,
  options: Pick<MotionAudioInput, "volume" | "fadeInSeconds" | "fadeOutSeconds"> = {},
): PreparedAudioPcm {
  const profile = presetProfiles[preset];
  const targetSeconds = Math.max(0.1, Number.isFinite(targetDurationMs) ? targetDurationMs / 1000 : 1);
  const totalFrames = Math.max(1, Math.round(targetSeconds * motionAudioSampleRate));
  const rawLeft = new Float32Array(totalFrames);
  const rawRight = new Float32Array(totalFrames);

  const twoPi = Math.PI * 2;
  const chordFadeSec = 0.035;
  for (let i = 0; i < totalFrames; i += 1) {
    const t = i / motionAudioSampleRate;
    const chordLocalSec = t % profile.chordSeconds;
    const chord = profile.chords[Math.floor(t / profile.chordSeconds) % profile.chords.length]!;
    // Envolvente suave de 35 ms en los bordes de cada acorde para evitar clics audibles al cambiar de armonía.
    const chordIn = Math.min(1, chordLocalSec / chordFadeSec);
    const chordOut = Math.min(1, Math.max(0, profile.chordSeconds - chordLocalSec) / chordFadeSec);
    const chordEnv = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(chordIn, chordOut));
    const pulse = (0.65 + 0.35 * Math.sin(twoPi * profile.padPulseHz * t)) * chordEnv;
    // Capa sub-bajo limpia una octava debajo de la raíz para dar cuerpo cálido en bocinas pequeñas.
    const subSample = Math.sin(twoPi * (chord[0]! * 0.5) * chordLocalSec) * profile.subGain * chordEnv;
    let padL = subSample * 0.5;
    let padR = subSample * 0.5;
    for (let k = 0; k < chord.length; k += 1) {
      const freq = chord[k]!;
      const amp = k === 0 ? 0.2 : 0.1;
      const phase = twoPi * freq * chordLocalSec;
      // Armónicos suaves 2.º y 3.º dan timbre tipo piano eléctrico / pad cálido en lugar de seno puro.
      const tone = Math.sin(phase)
        + Math.sin(phase * 2) * (profile.harmonicMix * 0.65)
        + Math.sin(phase * 3) * (profile.harmonicMix * 0.22);
      const sample = tone * amp;
      const panL = k % 2 === 0 ? 0.64 : 0.36;
      padL += sample * panL;
      padR += sample * (1 - panL);
    }

    let arp = 0;
    let arpPanL = 0.58;
    if (profile.arpRateHz > 0 && profile.arpGain > 0) {
      const stepIndex = Math.floor(t * profile.arpRateHz);
      const stepPhase = (t * profile.arpRateHz) % 1;
      const noteLocalSec = stepPhase / profile.arpRateHz;
      const noteFreq = chord[stepIndex % chord.length]! * 2;
      // Ataque suave de 4 ms, fase reiniciada en 0 y 2.º armónico más corto para simular ataque de teclado suave.
      const attack = Math.min(1, noteLocalSec / 0.004);
      const envMain = Math.exp(-stepPhase * profile.arpDecay);
      const envBright = Math.exp(-stepPhase * (profile.arpDecay * 1.9));
      const arpWave = Math.sin(twoPi * noteFreq * noteLocalSec) * envMain
        + Math.sin(twoPi * noteFreq * 2 * noteLocalSec) * envBright * 0.32;
      arp = arpWave * attack * profile.arpGain;
      arpPanL = stepIndex % 2 === 0 ? 0.66 : 0.34;
    }

    let kick = 0;
    if (profile.kickRateHz > 0 && profile.kickGain > 0) {
      const beat = (t * profile.kickRateHz) % 1;
      const pitch = 54 + 46 * Math.exp(-beat * 18);
      kick = Math.exp(-beat * 14) * Math.sin(twoPi * pitch * beat) * profile.kickGain;
    }

    rawLeft[i] = padL * pulse + arp * arpPanL + kick;
    rawRight[i] = padR * pulse + arp * (1 - arpPanL) + kick;
  }

  // Post-proceso DSP determinista: filtro paso-bajo orgánico, micro-reverb estéreo y limitador suave `tanh`.
  applyWarmLowPass(
    rawLeft,
    rawRight,
    motionAudioSampleRate,
    profile.filterCutoffHz,
    profile.filterLfoHz,
    profile.filterSweepHz,
  );
  applyStereoMicroReverb(rawLeft, rawRight, motionAudioSampleRate, profile.reverbWet, profile.reverbDecay);
  applyWarmSoftLimiter(rawLeft, 1.22);
  applyWarmSoftLimiter(rawRight, 1.22);

  const envelopeOpts = {
    volume: options.volume ?? 0.78,
    fadeInSeconds: options.fadeInSeconds ?? 0.4,
    fadeOutSeconds: options.fadeOutSeconds ?? 1.4,
  };
  return {
    sampleRate: motionAudioSampleRate,
    numberOfChannels: motionAudioChannels,
    totalFrames,
    channels: [
      applyAudioEnvelope(rawLeft, motionAudioSampleRate, envelopeOpts),
      applyAudioEnvelope(rawRight, motionAudioSampleRate, envelopeOpts),
    ],
  };
}

/**
 * Empaqueta un `PreparedAudioPcm` estéreo/mono en bytes WAV PCM 16-bit estándar (`RIFF`/`WAVE`),
 * útil para previsualización instantánea en `<audio>` del navegador sin depender de librerías externas.
 */
export function encodePcmToWavBytes(pcm: PreparedAudioPcm): Uint8Array {
  const channels = Math.max(1, pcm.numberOfChannels);
  const frames = Math.max(1, pcm.totalFrames);
  const dataBytes = frames * channels * 2;
  const out = new Uint8Array(44 + dataBytes);
  const view = new DataView(out.buffer);
  const writeTag = (offset: number, tag: string) => {
    for (let i = 0; i < 4; i += 1) out[offset + i] = tag.charCodeAt(i);
  };
  writeTag(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeTag(8, "WAVE");
  writeTag(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, pcm.sampleRate, true);
  view.setUint32(28, pcm.sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  writeTag(36, "data");
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < frames; i += 1) {
    for (let ch = 0; ch < channels; ch += 1) {
      const chBuf = pcm.channels[ch] ?? pcm.channels[0]!;
      const sample = Math.max(-1, Math.min(1, chBuf[i] ?? 0));
      view.setInt16(offset, Math.round(sample * 32767), true);
      offset += 2;
    }
  }
  return out;
}
