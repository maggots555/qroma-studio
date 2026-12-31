/** Catálogo oficial de ambientes musicales generativos 100 % offline y sin derechos de autor. */
export const ambientAudioPresets = [
  "editorial",
  "tecnologia",
  "calma",
  "dinamico",
  "romantico",
  "curioso",
  "rewind",
] as const;
export type AmbientAudioPreset = (typeof ambientAudioPresets)[number];

/** Etiquetas y descripciones en español para el selector en el Editor, CLI y MCP. */
export const ambientAudioPresetMeta: Record<AmbientAudioPreset, { label: string; hint: string }> = {
  editorial: { label: "Editorial cálido", hint: "Acordes suaves con pulso moderado para casos y carruseles." },
  tecnologia: { label: "Tecnología moderna", hint: "Arpegio cristalino y bajo sutil para producto y datos." },
  calma: { label: "Calma ambiental", hint: "Pad lento y envolvente para citas, historias y lecturas." },
  dinamico: { label: "Dinámico redes", hint: "Pulso ágil y brillante pensado para Reels y anuncios cortos." },
  romantico: { label: "Romántico íntimo", hint: "Piano cálido y arpegio dulce sin percusión para recuerdos y dedicatorias." },
  curioso: { label: "Datos curiosos", hint: "Pulso ligero y arpegio juguetón pensado para trivias y datos rápidos." },
  rewind: { label: "Rewind nostálgico", hint: "Vibra retro-emotiva con pulso constante para resúmenes y recap." },
};

/** Perfil armónico, rítmico y tímbrico determinista (Sección A principal + Sección B de puente). */
export type AmbientAudioPresetProfile = {
  /** Progresión principal de 4 acordes en Hz (Sección A). */
  chords: readonly (readonly number[])[];
  /** Progresión complementaria de 4 acordes en la misma tonalidad para videos largos (Sección B). */
  chordsB: readonly (readonly number[])[];
  /** Duración de cada acorde en segundos. */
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
  /** Orden de índices de nota (0..3) usado por el arpegio durante la Sección B. */
  sectionBArpPattern: readonly [number, number, number, number];
  /** Multiplicador sutil de energía del arpegio durante la Sección B. */
  sectionBArpGainScale: number;
  /** Multiplicador sutil de brillo armónico del pad durante la Sección B. */
  sectionBHarmonicScale: number;
};

/**
 * Perfiles musicales deterministas de los 4 ambientes integrados.
 * Cada preset conserva sus acordes originales en Sección A y suma una Sección B complementaria
 * para dar arco musical (A → A → B → A) en videos de más de 40 segundos sin fatigar el oído.
 */
export const ambientAudioProfiles: Record<AmbientAudioPreset, AmbientAudioPresetProfile> = {
  editorial: {
    // Do mayor cálido: C – Am – Dm – G  |  Puente B: Fmaj7 – G6 – Em7 – Am7
    chords: [
      [130.81, 196.0, 261.63, 329.63],
      [110.0, 164.81, 220.0, 261.63],
      [146.83, 220.0, 293.66, 349.23],
      [98.0, 146.83, 196.0, 246.94],
    ],
    chordsB: [
      [174.61, 220.0, 261.63, 329.63],
      [98.0, 146.83, 196.0, 329.63],
      [164.81, 246.94, 293.66, 392.0],
      [110.0, 164.81, 261.63, 392.0],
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
    sectionBArpPattern: [0, 2, 1, 3],
    sectionBArpGainScale: 1.15,
    sectionBHarmonicScale: 1.18,
  },
  tecnologia: {
    // La menor modal: Am9 – Fmaj9 – Gsus2 – Em7/B  |  Puente B: Fmaj7 – G6 – Am9 – Cadd9
    chords: [
      [110.0, 164.81, 220.0, 293.66],
      [87.31, 130.81, 174.61, 261.63],
      [98.0, 146.83, 196.0, 293.66],
      [123.47, 164.81, 246.94, 329.63],
    ],
    chordsB: [
      [87.31, 130.81, 220.0, 329.63],
      [98.0, 146.83, 246.94, 329.63],
      [110.0, 164.81, 246.94, 261.63],
      [130.81, 196.0, 293.66, 329.63],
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
    sectionBArpPattern: [0, 1, 3, 2],
    sectionBArpGainScale: 1.16,
    sectionBHarmonicScale: 1.15,
  },
  calma: {
    // Do mayor lydian: Cmaj7 – Bbmaj9 – Am7 – Gsus2  |  Puente B: Fmaj9 – Em7 – Dm9 – G6
    chords: [
      [130.81, 196.0, 246.94, 329.63],
      [116.54, 174.61, 220.0, 293.66],
      [110.0, 164.81, 220.0, 261.63],
      [98.0, 146.83, 196.0, 293.66],
    ],
    chordsB: [
      [87.31, 130.81, 220.0, 392.0],
      [82.41, 123.47, 196.0, 293.66],
      [146.83, 220.0, 329.63, 349.23],
      [98.0, 146.83, 246.94, 329.63],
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
    sectionBArpPattern: [3, 2, 1, 0],
    sectionBArpGainScale: 1.18,
    sectionBHarmonicScale: 1.14,
  },
  dinamico: {
    // Re mayor brillante: D – A – Bm – G  |  Puente B: Gmaj7 – A6 – F#m7 – Bm7
    chords: [
      [146.83, 220.0, 293.66, 369.99],
      [110.0, 164.81, 220.0, 277.18],
      [123.47, 185.0, 246.94, 293.66],
      [98.0, 146.83, 196.0, 246.94],
    ],
    chordsB: [
      [98.0, 146.83, 246.94, 369.99],
      [110.0, 164.81, 277.18, 369.99],
      [92.5, 138.59, 220.0, 329.63],
      [123.47, 185.0, 293.66, 440.0],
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
    sectionBArpPattern: [0, 2, 3, 1],
    sectionBArpGainScale: 1.18,
    sectionBHarmonicScale: 1.16,
  },
  romantico: {
    // Fa mayor íntimo: Fmaj7 – Dm9 – Bbmaj7 – Csus2  |  Puente B: Gm9 – C9 – Am7 – Dm9
    chords: [
      [174.61, 220.0, 261.63, 329.63],
      [146.83, 174.61, 220.0, 329.63],
      [116.54, 174.61, 220.0, 293.66],
      [130.81, 146.83, 196.0, 261.63],
    ],
    chordsB: [
      [98.0, 146.83, 174.61, 220.0],
      [130.81, 196.0, 233.08, 293.66],
      [110.0, 164.81, 196.0, 261.63],
      [146.83, 220.0, 261.63, 329.63],
    ],
    chordSeconds: 4.5,
    arpRateHz: 1.5,
    arpGain: 0.085,
    arpDecay: 4.2,
    kickRateHz: 0,
    kickGain: 0,
    padPulseHz: 0.35,
    harmonicMix: 0.3,
    subGain: 0.13,
    filterCutoffHz: 1850,
    filterLfoHz: 0.12,
    filterSweepHz: 420,
    reverbWet: 0.36,
    reverbDecay: 0.46,
    sectionBArpPattern: [0, 2, 3, 1],
    sectionBArpGainScale: 1.18,
    sectionBHarmonicScale: 1.16,
  },
  curioso: {
    // Sol mayor juguetón: G – Em7 – Cmaj7 – D6  |  Puente B: Am7 – Bm7 – Cmaj7 – D9
    chords: [
      [196.0, 246.94, 293.66, 392.0],
      [164.81, 196.0, 246.94, 293.66],
      [130.81, 196.0, 246.94, 329.63],
      [146.83, 185.0, 220.0, 246.94],
    ],
    chordsB: [
      [110.0, 164.81, 196.0, 261.63],
      [123.47, 185.0, 220.0, 293.66],
      [130.81, 196.0, 246.94, 329.63],
      [146.83, 220.0, 261.63, 329.63],
    ],
    chordSeconds: 3,
    arpRateHz: 4.5,
    arpGain: 0.12,
    arpDecay: 7.8,
    kickRateHz: 1.5,
    kickGain: 0.12,
    padPulseHz: 0.75,
    harmonicMix: 0.24,
    subGain: 0.11,
    filterCutoffHz: 2950,
    filterLfoHz: 0.22,
    filterSweepHz: 560,
    reverbWet: 0.15,
    reverbDecay: 0.24,
    sectionBArpPattern: [1, 3, 0, 2],
    sectionBArpGainScale: 1.15,
    sectionBHarmonicScale: 1.12,
  },
  rewind: {
    // Mi bemol mayor nostálgico: Eb – Bb – Cm7 – Abmaj7  |  Puente B: Fm9 – Abmaj7 – Eb – Bb6
    chords: [
      [155.56, 196.0, 233.08, 311.13],
      [116.54, 174.61, 233.08, 293.66],
      [130.81, 155.56, 196.0, 233.08],
      [103.83, 155.56, 196.0, 261.63],
    ],
    chordsB: [
      [87.31, 130.81, 174.61, 207.65],
      [103.83, 155.56, 207.65, 261.63],
      [155.56, 196.0, 233.08, 311.13],
      [116.54, 174.61, 196.0, 293.66],
    ],
    chordSeconds: 3.2,
    arpRateHz: 3.5,
    arpGain: 0.11,
    arpDecay: 5.4,
    kickRateHz: 1.875,
    kickGain: 0.17,
    padPulseHz: 0.9375,
    harmonicMix: 0.36,
    subGain: 0.16,
    filterCutoffHz: 2650,
    filterLfoHz: 0.18,
    filterSweepHz: 680,
    reverbWet: 0.28,
    reverbDecay: 0.4,
    sectionBArpPattern: [0, 1, 2, 3],
    sectionBArpGainScale: 1.2,
    sectionBHarmonicScale: 1.22,
  },
};

/** Estado musical activo en un instante `timeSec` dentro del ciclo A → A → B → A. */
export type AmbientSectionState = {
  section: "A" | "B";
  /** Índice del acorde dentro de la progresión de 4 acordes (`0..chordsCount-1`). */
  chordIndex: number;
  /** Tiempo transcurrido dentro del acorde actual en segundos (`0..chordSeconds`). */
  chordLocalSec: number;
  /** Peso suave (`0..1`) de la energía de Sección B para modular brillo y arpegio sin saltos. */
  sectionBMix: number;
};

/**
 * Resuelve la forma musical cíclica **A → A → B → A** para un instante `timeSec` (en segundos).
 * Los primeros 2 ciclos completos suenan en Sección A (conservando idénticos los videos cortos),
 * el 3.er ciclo entra a la Sección B complementaria y el 4.º retorna a A, alineando siempre
 * el cambio con el borde exacto de acorde donde la envolvente pasa por cero (cero clics).
 */
export function resolveAmbientSectionAt(
  timeSec: number,
  chordSeconds: number,
  chordsCount: number,
): AmbientSectionState {
  const safeTime = Math.max(0, timeSec);
  const safeChordSec = Math.max(0.5, chordSeconds);
  const safeCount = Math.max(1, chordsCount);
  const cycleSec = safeChordSec * safeCount;
  const cycleIndex = Math.floor(safeTime / cycleSec);
  const inCycleSec = safeTime - cycleIndex * cycleSec;
  const chordIndex = Math.floor(inCycleSec / safeChordSec) % safeCount;
  const chordLocalSec = inCycleSec - chordIndex * safeChordSec;
  const section: "A" | "B" = cycleIndex % 4 === 2 ? "B" : "A";

  // Rampa coseno suave de 0.6 s en los extremos de la Sección B para modular ganancia y armónicos sin saltos.
  let sectionBMix = 0;
  if (section === "B") {
    const rampSec = Math.min(0.6, cycleSec * 0.15);
    const fadeIn = Math.min(1, inCycleSec / rampSec);
    const fadeOut = Math.min(1, Math.max(0, cycleSec - inCycleSec) / rampSec);
    const linear = Math.min(fadeIn, fadeOut);
    sectionBMix = 0.5 - 0.5 * Math.cos(Math.PI * linear);
  }

  return { section, chordIndex, chordLocalSec, sectionBMix };
}
