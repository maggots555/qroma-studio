/**
 * Procesamiento DSP puro y determinista (sin DOM ni dependencias externas) para dar calidez,
 * aire estéreo y control suave de picos a los ambientes musicales offline de Qroma Studio.
 *
 * Corre idéntico en navegador y Node a 48 kHz estéreo, operando directamente sobre `Float32Array`
 * para mantener tiempos de síntesis muy por debajo del segundo incluso en videos largos.
 */

/**
 * Aplica un filtro paso-bajo cálido de 1 polo con barrido LFO lento sobre un par estéreo in-place.
 * Suaviza armónicos agudos y da respiración orgánica al pad y al arpegio sin alterar la duración.
 * @param left Canal izquierdo PCM (`-1..1`), modificado en sitio.
 * @param right Canal derecho PCM (`-1..1`), modificado en sitio.
 * @param sampleRate Frecuencia de muestreo en Hz (p. ej. `48000`).
 * @param baseCutoffHz Frecuencia de corte central en Hz (p. ej. `1400..3400`).
 * @param lfoHz Velocidad de modulación del filtro en Hz (p. ej. `0.12..0.25`).
 * @param sweepHz Amplitud del barrido en Hz alrededor de `baseCutoffHz`.
 */
export function applyWarmLowPass(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  baseCutoffHz: number,
  lfoHz: number,
  sweepHz: number,
): void {
  const n = Math.min(left.length, right.length);
  if (n === 0) return;
  const twoPi = Math.PI * 2;
  const dt = 1 / Math.max(1, sampleRate);
  let prevL = 0;
  let prevR = 0;
  let alpha = 1;

  for (let i = 0; i < n; i += 1) {
    // Recalcula el coeficiente cada 32 muestras (~0.66 ms a 48 kHz): imperceptible al oído y 30× más rápido.
    if ((i & 31) === 0) {
      const t = i * dt;
      const cutoff = Math.max(240, Math.min(sampleRate * 0.42, baseCutoffHz + Math.sin(twoPi * lfoHz * t) * sweepHz));
      const rc = 1 / (twoPi * cutoff);
      alpha = dt / (rc + dt);
    }
    prevL += alpha * (left[i]! - prevL);
    prevR += alpha * (right[i]! - prevR);
    left[i] = prevL;
    right[i] = prevR;
  }
}

/**
 * Aplica una micro-reverberación estéreo determinista con 2 tomas de retardo cruzadas por canal
 * y amortiguación suave en la realimentación para dar sensación de espacio cálido sin embarrar el ritmo.
 * @param left Canal izquierdo PCM, modificado en sitio.
 * @param right Canal derecho PCM, modificado en sitio.
 * @param sampleRate Frecuencia de muestreo en Hz (`48000`).
 * @param wetMix Proporción de señal reverberada (`0..0.5`, ej. `0.22`).
 * @param decay Ganancia de realimentación (`0..0.6`, ej. `0.35`).
 */
export function applyStereoMicroReverb(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  wetMix: number,
  decay: number,
): void {
  const n = Math.min(left.length, right.length);
  if (n === 0 || wetMix <= 0.001) return;
  const safeWet = Math.max(0, Math.min(0.5, wetMix));
  const safeDecay = Math.max(0, Math.min(0.6, decay));
  const dry = 1 - safeWet * 0.45;

  // Tiempos primos entre sí (41, 67 ms en L y 53, 83 ms en R) para decorrelación estéreo natural.
  const delayL1 = Math.max(1, Math.round(sampleRate * 0.041));
  const delayL2 = Math.max(1, Math.round(sampleRate * 0.067));
  const delayR1 = Math.max(1, Math.round(sampleRate * 0.053));
  const delayR2 = Math.max(1, Math.round(sampleRate * 0.083));

  const bufL1 = new Float32Array(delayL1);
  const bufL2 = new Float32Array(delayL2);
  const bufR1 = new Float32Array(delayR1);
  const bufR2 = new Float32Array(delayR2);
  let idxL1 = 0;
  let idxL2 = 0;
  let idxR1 = 0;
  let idxR2 = 0;
  let dampL = 0;
  let dampR = 0;

  for (let i = 0; i < n; i += 1) {
    const inL = left[i]!;
    const inR = right[i]!;
    const tapL = (bufL1[idxL1]! + bufL2[idxL2]! * 0.72) * 0.58;
    const tapR = (bufR1[idxR1]! + bufR2[idxR2]! * 0.72) * 0.58;

    // Amortigua ligeramente los agudos de las reflexiones para que la cola suene tibia y no metálica.
    dampL = dampL * 0.35 + tapL * 0.65;
    dampR = dampR * 0.35 + tapR * 0.65;

    // Cruce parcial L↔R para ensanchar la imagen estéreo de forma natural.
    bufL1[idxL1] = inL + dampR * safeDecay;
    bufL2[idxL2] = inL * 0.75 + dampL * safeDecay * 0.85;
    bufR1[idxR1] = inR + dampL * safeDecay;
    bufR2[idxR2] = inR * 0.75 + dampR * safeDecay * 0.85;

    idxL1 = idxL1 + 1 < delayL1 ? idxL1 + 1 : 0;
    idxL2 = idxL2 + 1 < delayL2 ? idxL2 + 1 : 0;
    idxR1 = idxR1 + 1 < delayR1 ? idxR1 + 1 : 0;
    idxR2 = idxR2 + 1 < delayR2 ? idxR2 + 1 : 0;

    left[i] = inL * dry + dampL * safeWet;
    right[i] = inR * dry + dampR * safeWet;
  }
}

/**
 * Aplica un limitador suave analógico (`tanh`) in-place para redondear picos y evitar recorte duro.
 * @param samples Canal PCM, modificado en sitio.
 * @param drive Empuje cálido antes de la saturación suave (`1..2`, defecto `1.25`).
 */
export function applyWarmSoftLimiter(samples: Float32Array, drive = 1.25): void {
  const safeDrive = Math.max(0.5, Math.min(2.5, drive));
  const norm = 0.94 / Math.tanh(safeDrive);
  for (let i = 0; i < samples.length; i += 1) {
    samples[i] = Math.tanh(samples[i]! * safeDrive) * norm;
  }
}
