import { synthesizeAmbientAudioPcm, type AmbientAudioPreset } from "./ambientAudioSynth";
import { mixMotionSfxIntoPcm, type MotionSfxEvent, type MotionSfxMode } from "./motionSfxSynth";

/**
 * Decodificación, recorte, bucle con crossfade, síntesis offline y envolventes suaves (`fadeIn` / `fadeOut`)
 * para pistas de audio opcionales al exportar video MP4 o WebM 100 % en el navegador.
 *
 * Acepta cualquier formato que el navegador decodifique nativamente (MP3, WAV, M4A/AAC, OGG, WebM)
 * o un ambiente integrado sin derechos de autor (`preset`), y devuelve PCM estéreo a 48 kHz listo
 * para alimentar `AudioEncoder` (AAC-LC u Opus).
 */

/** Tamaño máximo permitido para una pista de audio de exportación (24 MB). */
export const maxMotionAudioBytes = 24 * 1024 * 1024;

/** Frecuencia estándar de muestreo usada por AAC-LC y Opus en Qroma Studio (48 kHz). */
export const motionAudioSampleRate = 48000;

/** Número de canales de salida estándar (estéreo). */
export const motionAudioChannels = 2;

/** Parámetros opcionales de la pista de audio que acompañará la exportación de video. */
export type MotionAudioInput = {
  /** Archivo o bytes de audio (MP3, WAV, M4A/AAC, OGG o WebM). Opcional si se elige `preset`. */
  data?: Blob | ArrayBuffer | Uint8Array;
  /** Ambiente musical generativo 100 % offline (`editorial`, `tecnologia`, `calma` o `dinamico`). */
  preset?: AmbientAudioPreset;
  /** Nombre legible opcional para mostrar en la interfaz. */
  name?: string;
  /** Volumen lineal `0..1` (defecto `0.85`). */
  volume?: number;
  /** Segundo inicial del archivo desde donde empezar la música o narración (defecto `0`). */
  trimStartSeconds?: number;
  /** Desvanecido inicial suave en segundos (defecto `0.25`). */
  fadeInSeconds?: number;
  /** Desvanecido final suave en segundos para evitar cortes bruscos (defecto `1.2`). */
  fadeOutSeconds?: number;
  /** Repite la pista en bucle si es más corta que el video (defecto `true`). */
  loop?: boolean;
  /** Micro-sonidos generativos sincronizados opcionales (`none`, `sutil` o `pop`), combinables con música o solos. */
  sfx?: MotionSfxMode;
};

/** PCM estéreo planar a 48 kHz ya recortado, nivelado y listo para codificarse con WebCodecs. */
export type PreparedAudioPcm = {
  sampleRate: number;
  numberOfChannels: number;
  totalFrames: number;
  /** Canales independientes (`channels[0]` = izquierdo, `channels[1]` = derecho). */
  channels: Float32Array[];
};

/** Acota un número finito al rango cerrado `[min, max]`, devolviendo `fallback` si es inválido. */
function clampNumber(value: number | undefined, min: number, max: number, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

/**
 * Calcula las ganancias efectivas y longitudes de envolvente (`fadeIn`, `fadeOut`) acotadas a la
 * duración real del video para evitar que `fadeIn` y `fadeOut` se crucen en clips muy breves.
 */
export function resolveAudioEnvelopePlan(
  durationSeconds: number,
  options: Pick<MotionAudioInput, "volume" | "fadeInSeconds" | "fadeOutSeconds"> = {},
): { volume: number; fadeInSeconds: number; fadeOutSeconds: number } {
  const safeDuration = Math.max(0.05, Number.isFinite(durationSeconds) ? durationSeconds : 0.05);
  const volume = clampNumber(options.volume, 0, 1, 0.85);
  const requestedFadeIn = clampNumber(options.fadeInSeconds, 0, 10, 0.25);
  const requestedFadeOut = clampNumber(options.fadeOutSeconds, 0, 10, 1.2);
  const fadeInSeconds = Math.min(requestedFadeIn, safeDuration * 0.3);
  const fadeOutSeconds = Math.min(requestedFadeOut, Math.max(0, safeDuration - fadeInSeconds));
  return { volume, fadeInSeconds, fadeOutSeconds };
}

/**
 * Aplica volumen y envolventes lineales de entrada y salida directamente sobre un canal PCM.
 * Cuando `audibleFrames` es menor que `samples.length` (p. ej. `loop: false` con audio más corto que el video),
 * el desvanecido final `fadeOut` se aplica al cierre real del tramo audible para evitar un corte seco.
 */
export function applyAudioEnvelope(
  samples: Float32Array,
  sampleRate: number,
  options: Pick<MotionAudioInput, "volume" | "fadeInSeconds" | "fadeOutSeconds"> = {},
  audibleFrames?: number,
): Float32Array {
  const out = new Float32Array(samples.length);
  const effectiveLen = audibleFrames !== undefined && Number.isFinite(audibleFrames)
    ? Math.max(0, Math.min(samples.length, Math.floor(audibleFrames)))
    : samples.length;
  if (effectiveLen === 0) return out;
  const durationSeconds = effectiveLen / Math.max(1, sampleRate);
  const { volume, fadeInSeconds, fadeOutSeconds } = resolveAudioEnvelopePlan(durationSeconds, options);
  const fadeInSamples = Math.round(fadeInSeconds * sampleRate);
  const fadeOutSamples = Math.round(fadeOutSeconds * sampleRate);
  const fadeOutStart = Math.max(fadeInSamples, effectiveLen - fadeOutSamples);

  for (let i = 0; i < effectiveLen; i += 1) {
    let gain = volume;
    if (fadeInSamples > 0 && i < fadeInSamples) {
      gain *= i / fadeInSamples;
    } else if (fadeOutSamples > 0 && i >= fadeOutStart) {
      const remaining = Math.max(0, effectiveLen - 1 - i);
      gain *= remaining / fadeOutSamples;
    }
    out[i] = samples[i]! * gain;
  }
  return out;
}

/** Duración por defecto del empalme suave (`crossfade`) al repetir en bucle una pista más corta que el video. */
export const motionAudioLoopCrossfadeSeconds = 0.35;

/**
 * Construye un canal PCM de `targetFrames` muestras a partir de `source`, comenzando en `trimStartFrame`.
 * Cuando `loop` es `true` y el segmento útil es más corto que `targetFrames`, repite el segmento
 * aplicando un empalme lineal (`crossfade`) en cada costura para eliminar clics audibles.
 * Es una función pura (sin DOM) verificable directamente en pruebas unitarias de Node.
 */
export function renderLoopedChannelWithCrossfade(
  source: Float32Array,
  sampleRate: number,
  targetFrames: number,
  trimStartFrame = 0,
  loop = true,
  crossfadeSeconds = motionAudioLoopCrossfadeSeconds,
): Float32Array {
  const safeTarget = Math.max(1, Math.floor(targetFrames));
  const out = new Float32Array(safeTarget);
  if (source.length === 0) return out;
  const start = Math.max(0, Math.min(source.length - 1, Math.floor(trimStartFrame)));
  const segLen = source.length - start;
  if (segLen <= 0) return out;

  if (!loop || segLen >= safeTarget) {
    const copyLen = Math.min(segLen, safeTarget);
    out.set(source.subarray(start, start + copyLen), 0);
    return out;
  }

  // Acota el crossfade al 20 % del segmento para conservar siempre al menos 60 % de cuerpo estable.
  const requestedFade = Math.max(0, Math.round(crossfadeSeconds * Math.max(1, sampleRate)));
  const fadeFrames = Math.min(requestedFade, Math.floor(segLen * 0.2));
  const stride = Math.max(1, segLen - fadeFrames);

  let writePos = 0;
  let iteration = 0;
  while (writePos < safeTarget) {
    const chunkStart = iteration === 0 ? 0 : writePos;
    for (let i = 0; i < segLen && chunkStart + i < safeTarget; i += 1) {
      const sample = source[start + i]!;
      const destIdx = chunkStart + i;
      if (iteration > 0 && fadeFrames > 0 && i < fadeFrames) {
        // Zona de empalme: desvanece la cola anterior mientras sube suavemente el inicio de la nueva vuelta.
        const t = i / fadeFrames;
        out[destIdx] = out[destIdx]! * (1 - t) + sample * t;
      } else {
        out[destIdx] = sample;
      }
    }
    writePos = chunkStart + stride;
    iteration += 1;
  }
  return out;
}
/** Convierte la entrada de audio (`Blob`, `ArrayBuffer` o `Uint8Array`) en un `ArrayBuffer` validado. */
async function readAudioArrayBuffer(data: NonNullable<MotionAudioInput["data"]>): Promise<ArrayBuffer> {
  if (data instanceof Blob) {
    if (data.size <= 0) throw Error("El archivo de audio está vacío.");
    if (data.size > maxMotionAudioBytes) throw Error("El archivo de audio supera los 24 MB permitidos.");
    return data.arrayBuffer();
  }
  if (data instanceof Uint8Array) {
    if (data.byteLength <= 0) throw Error("El archivo de audio está vacío.");
    if (data.byteLength > maxMotionAudioBytes) throw Error("El archivo de audio supera los 24 MB permitidos.");
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    return copy.buffer;
  }
  if (data.byteLength <= 0) throw Error("El archivo de audio está vacío.");
  if (data.byteLength > maxMotionAudioBytes) throw Error("El archivo de audio supera los 24 MB permitidos.");
  return data.slice(0);
}

/**
 * Decodifica un archivo de audio en el navegador, lo re-muestrea a 48 kHz estéreo mediante
 * `OfflineAudioContext`, ajusta recorte/bucle a la duración exacta del video, aplica `fadeIn`/`fadeOut`
 * y mezcla opcionalmente micro-sonidos sincronizados (`audio.sfx`) —incluso sin música de fondo.
 */
export async function prepareAudioTrackPcm(
  audio: MotionAudioInput,
  targetDurationMs: number,
  sfxEvents: readonly MotionSfxEvent[] = [],
  signal?: AbortSignal,
): Promise<PreparedAudioPcm> {
  if (signal?.aborted) throw Error("Exportación cancelada.");
  const sfxMode: MotionSfxMode = audio.sfx ?? "none";
  if (audio.preset) {
    const base = synthesizeAmbientAudioPcm(audio.preset, targetDurationMs, {
      volume: audio.volume,
      fadeInSeconds: audio.fadeInSeconds,
      fadeOutSeconds: audio.fadeOutSeconds,
    });
    if (signal?.aborted) throw Error("Exportación cancelada.");
    return mixMotionSfxIntoPcm(base, sfxEvents, sfxMode);
  }
  if (!audio.data) {
    if (sfxMode !== "none") {
      // Modo solo micro-sonidos sin música de fondo: parte de un lienzo estéreo silencioso.
      const totalFrames = Math.max(1, Math.round(Math.max(0.1, targetDurationMs / 1000) * motionAudioSampleRate));
      const silent: PreparedAudioPcm = {
        sampleRate: motionAudioSampleRate,
        numberOfChannels: motionAudioChannels,
        totalFrames,
        channels: [new Float32Array(totalFrames), new Float32Array(totalFrames)],
      };
      if (signal?.aborted) throw Error("Exportación cancelada.");
      return mixMotionSfxIntoPcm(silent, sfxEvents, sfxMode);
    }
    throw Error("Indica un archivo de audio, un ambiente musical integrado o micro-sonidos sfx.");
  }
  if (typeof OfflineAudioContext !== "function") {
    throw Error("Este navegador no soporta OfflineAudioContext para mezclar pistas de audio.");
  }
  const rawBuffer = await readAudioArrayBuffer(audio.data);
  if (signal?.aborted) throw Error("Exportación cancelada.");
  const decoderCtx = new OfflineAudioContext(motionAudioChannels, 1, motionAudioSampleRate);
  let decoded: AudioBuffer;
  try {
    // `readAudioArrayBuffer` ya entrega un ArrayBuffer independiente; evitamos duplicarlo con `.slice(0)`.
    decoded = await decoderCtx.decodeAudioData(rawBuffer);
  } catch {
    throw Error("No se pudo decodificar el archivo de audio. Usa un MP3, WAV, M4A, OGG o WebM válido.");
  }
  if (signal?.aborted) throw Error("Exportación cancelada.");
  if (decoded.duration <= 0 || decoded.length <= 0) {
    throw Error("El archivo de audio no contiene muestras reproducibles.");
  }

  const targetSeconds = Math.max(0.1, targetDurationMs / 1000);
  const totalFrames = Math.max(1, Math.round(targetSeconds * motionAudioSampleRate));
  const requestedTrim = audio.trimStartSeconds !== undefined && Number.isFinite(audio.trimStartSeconds)
    ? Math.max(0, audio.trimStartSeconds)
    : 0;
  // Rechaza un punto de inicio que cae al final o fuera del archivo en lugar de ciclar los últimos 50 ms.
  if (requestedTrim > 0 && requestedTrim >= decoded.duration - 0.05) {
    throw Error(`El inicio del audio (${requestedTrim.toFixed(1)} s) supera la duración del archivo (${decoded.duration.toFixed(1)} s).`);
  }
  const trimStart = requestedTrim;
  const shouldLoop = audio.loop !== false;
  const availableSeconds = Math.max(0.05, decoded.duration - trimStart);
  // Re-muestrea únicamente la ventana necesaria en lugar de decodificar minutos completos en RAM.
  const windowSeconds = Math.min(availableSeconds, targetSeconds + (shouldLoop ? motionAudioLoopCrossfadeSeconds : 0));
  const resampledFrames = Math.max(1, Math.round(windowSeconds * motionAudioSampleRate));
  const resampleCtx = new OfflineAudioContext(motionAudioChannels, resampledFrames, motionAudioSampleRate);
  const source = resampleCtx.createBufferSource();
  source.buffer = decoded;
  source.connect(resampleCtx.destination);
  source.start(0, trimStart, windowSeconds);
  const resampled = await resampleCtx.startRendering();
  if (signal?.aborted) throw Error("Exportación cancelada.");

  const rawLeft = renderLoopedChannelWithCrossfade(
    resampled.getChannelData(0),
    motionAudioSampleRate,
    totalFrames,
    0,
    shouldLoop,
  );
  const rawRight = renderLoopedChannelWithCrossfade(
    resampled.numberOfChannels > 1 ? resampled.getChannelData(1) : resampled.getChannelData(0),
    motionAudioSampleRate,
    totalFrames,
    0,
    shouldLoop,
  );
  // Si `loop: false` y la pista termina antes que el video, desvanece justo al final del tramo audible.
  const audibleFrames = shouldLoop ? totalFrames : Math.min(totalFrames, resampledFrames);
  const envelopeOpts = {
    volume: audio.volume,
    fadeInSeconds: audio.fadeInSeconds,
    fadeOutSeconds: audio.fadeOutSeconds,
  };
  const left = applyAudioEnvelope(rawLeft, motionAudioSampleRate, envelopeOpts, audibleFrames);
  const right = applyAudioEnvelope(rawRight, motionAudioSampleRate, envelopeOpts, audibleFrames);

  const prepared: PreparedAudioPcm = {
    sampleRate: motionAudioSampleRate,
    numberOfChannels: motionAudioChannels,
    totalFrames,
    channels: [left, right],
  };
  return mixMotionSfxIntoPcm(prepared, sfxEvents, sfxMode);
}
