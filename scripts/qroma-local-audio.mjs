import { basename, extname, resolve } from "node:path";
import { inPhase } from "./qroma-diagnostics.mjs";
import { readBoundedLocalFile } from "./qroma-local-file.mjs";

/**
 * Lectura y validación segura de un archivo de audio local (MP3, WAV, M4A, OGG o WebM)
 * para adjuntarlo al exportar video MP4 o WebM desde CLI y MCP sin exponer rutas a Chromium.
 * No importa módulos de `src/editor/` con dependencias relativas para arrancar directo en Node ESM.
 */

/** Tamaño máximo permitido para una pista de audio de exportación (espejo de `audioTrack.ts`: 24 MB). */
const maxMotionAudioBytes = 24 * 1024 * 1024;

const allowedAudioExtensions = new Set([".mp3", ".wav", ".m4a", ".aac", ".ogg", ".oga", ".opus", ".webm"]);

/** Identifica el tipo MIME real de un archivo de audio por firma binaria y extensión conocida. */
function detectAudioMime(bytes, filePath) {
  if (bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WAVE") {
    return "audio/wav";
  }
  if (bytes.length >= 4 && bytes.toString("ascii", 0, 4) === "OggS") {
    return "audio/ogg";
  }
  if (bytes.length >= 8 && bytes.toString("ascii", 4, 8) === "ftyp") {
    return "audio/mp4";
  }
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return "audio/webm";
  }
  if (
    (bytes.length >= 3 && bytes.toString("ascii", 0, 3) === "ID3") ||
    (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
  ) {
    return "audio/mpeg";
  }
  const ext = extname(filePath).toLowerCase();
  if (allowedAudioExtensions.has(ext)) {
    return "application/octet-stream";
  }
  throw Error("Elige un archivo de audio válido (MP3, WAV, M4A, OGG o WebM).");
}

/** Valida un número opcional dentro de un rango cerrado para los ajustes de la pista de audio. */
function validateAudioRange(value, min, max, label) {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw Error(`${label} debe ser un número entre ${min} y ${max}.`);
  }
  return value;
}

/** Ambientes musicales integrados 100 % offline admitidos en CLI y MCP (espejo de `ambientAudioPresets`). */
export const localAudioPresets = ["editorial", "tecnologia", "calma", "dinamico", "romantico", "curioso", "rewind"];

/** Modos de micro-sonidos sincronizados 100 % offline admitidos en CLI y MCP (espejo de `motionSfxModes`). */
export const localAudioSfxModes = ["none", "sutil", "pop"];

/**
 * Claves canónicas de las opciones de audio que viajan entre MCP, CLI, `qroma-deck`,
 * `qroma-motion-series` y `qroma-render`. Mantener una lista única evita olvidar campos al reenviar.
 */
export const motionAudioOptionKeys = [
  "audioPath",
  "audioPreset",
  "audioSfx",
  "audioVolume",
  "audioStart",
  "audioFadeIn",
  "audioFadeOut",
  "audioLoop",
];

const motionAudioOptionKeySet = new Set(motionAudioOptionKeys);

/** Mensaje compartido cuando se pasan opciones de audio con un formato que no admite pista sonora. */
export const motionAudioFormatError =
  "Usa audio, audioPreset, audioSfx, volumenAudio, inicioAudio, entradaAudio, desvanecidoAudio y bucleAudio solo al exportar video mp4 o webm.";

/**
 * Extrae las opciones canónicas de audio presentes en `source` en un nuevo objeto.
 * Permite reenviar todas las opciones en bloque sin listarlas una por una en cada llamada.
 * @param {Record<string, unknown>} [source] Objeto de opciones recibido por una función interna.
 */
export function pickMotionAudioOptions(source = {}) {
  const picked = {};
  for (const key of motionAudioOptionKeys) {
    if (source[key] !== undefined) picked[key] = source[key];
  }
  return picked;
}

/**
 * Separa las opciones canónicas de audio del resto de campos de configuración.
 * Devuelve `{ audioOptions, rest }` para que las funciones de serie no filtren campos de audio
 * hacia el renderizador estático ni pierdan opciones al delegar en el exportador de video.
 * @param {Record<string, unknown>} [source] Objeto de opciones completo.
 */
export function splitMotionAudioOptions(source = {}) {
  const audioOptions = {};
  const rest = {};
  for (const [key, value] of Object.entries(source)) {
    if (motionAudioOptionKeySet.has(key)) {
      if (value !== undefined) audioOptions[key] = value;
    } else {
      rest[key] = value;
    }
  }
  return { audioOptions, rest };
}

/**
 * Indica si `source` incluye al menos una opción de audio definida (archivo, preset o ajuste).
 * @param {Record<string, unknown>} [source] Objeto con claves canónicas de audio.
 */
export function hasMotionAudioOptions(source = {}) {
  return motionAudioOptionKeys.some((key) => source[key] !== undefined);
}

/**
 * Arma el objeto `audioSource` que recibe Chromium para mezclar audio en MP4/WebM.
 * Soporta tanto archivos locales servidos por URL interna (`audioUrl`) como presets offline.
 * @param {string | undefined} audioUrl URL interna servida por Playwright para un archivo de audio local.
 * @param {{ options?: Record<string, unknown> } | undefined} resolvedAudio Resultado de `resolveMotionAudioInput`.
 */
export function buildMotionAudioSource(audioUrl, resolvedAudio) {
  if (audioUrl) return { url: audioUrl, ...resolvedAudio?.options };
  if (resolvedAudio?.options?.preset || (resolvedAudio?.options?.sfx && resolvedAudio.options.sfx !== "none")) {
    return { ...resolvedAudio.options };
  }
  return undefined;
}

/**
 * Valida las opciones de audio para CLI/MCP y lee desde disco los bytes acotados del archivo local
 * cuando se indicó `audioPath`. Rechaza combinaciones inválidas (como audio junto a GIF/PDF/PPTX).
 * @param {Record<string, unknown> & { format?: string }} [input] Opciones canónicas de audio y formato de salida.
 */
export async function resolveMotionAudioInput(input = {}) {
  const {
    audioPath,
    audioPreset,
    audioSfx,
    audioVolume,
    audioStart,
    audioFadeIn,
    audioFadeOut,
    audioLoop,
    format,
  } = input;
  if (!hasMotionAudioOptions(input)) return undefined;

  if (format !== "mp4" && format !== "webm") {
    throw Error(motionAudioFormatError);
  }
  if (audioPath && audioPreset) {
    throw Error("Elige o un archivo local en audio o un ambiente integrado en audioPreset, no ambos a la vez.");
  }
  if (audioSfx !== undefined && (typeof audioSfx !== "string" || !localAudioSfxModes.includes(audioSfx))) {
    throw Error(`Modo de micro-sonidos inválido en audioSfx. Usa ${localAudioSfxModes.join(", ")}.`);
  }
  const activeSfx = audioSfx && audioSfx !== "none" ? audioSfx : undefined;

  const volume = validateAudioRange(audioVolume, 0, 1, "volumenAudio");
  const trimStartSeconds = validateAudioRange(audioStart, 0, 600, "inicioAudio");
  const fadeInSeconds = validateAudioRange(audioFadeIn, 0, 10, "entradaAudio");
  const fadeOutSeconds = validateAudioRange(audioFadeOut, 0, 10, "desvanecidoAudio");
  if (audioLoop !== undefined && typeof audioLoop !== "boolean") {
    throw Error("bucleAudio debe ser verdadero o falso (boolean).");
  }

  if (audioPreset !== undefined) {
    if (typeof audioPreset !== "string" || !localAudioPresets.includes(audioPreset)) {
      throw Error(`Ambiente musical inválido en audioPreset. Usa ${localAudioPresets.join(", ")}.`);
    }
    return {
      file: undefined,
      options: {
        preset: audioPreset,
        ...(activeSfx ? { sfx: activeSfx } : {}),
        ...(volume !== undefined ? { volume } : {}),
        ...(fadeInSeconds !== undefined ? { fadeInSeconds } : {}),
        ...(fadeOutSeconds !== undefined ? { fadeOutSeconds } : {}),
      },
    };
  }

  if (!audioPath || typeof audioPath !== "string" || !audioPath.trim()) {
    if (activeSfx) {
      return { file: undefined, options: { sfx: activeSfx } };
    }
    if (audioSfx === "none" && volume === undefined && trimStartSeconds === undefined && fadeInSeconds === undefined && fadeOutSeconds === undefined && audioLoop === undefined) {
      return undefined;
    }
    throw Error("Indica la ruta del archivo en audio, un ambiente en audioPreset o audioSfx para usar ajustes de audio.");
  }
  const trimmed = audioPath.trim();
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(trimmed)) {
    throw Error("Indica una ruta de archivo local para la pista de audio.");
  }

  const resolvedPath = resolve(trimmed);
  const loaded = await inPhase("leer pista de audio", async () => {
    try {
      const bytes = await readBoundedLocalFile(resolvedPath, maxMotionAudioBytes, {
        notFile: "La ruta de audio debe apuntar a un archivo regular.",
        tooLarge: "El archivo de audio supera los 24 MB permitidos.",
        changed: "El archivo de audio cambió durante la lectura. Vuelve a intentarlo.",
      });
      return { bytes, contentType: detectAudioMime(bytes, resolvedPath), name: basename(resolvedPath) };
    } catch (error) {
      if (error?.code === "ENOENT" || error?.code === "ENOTDIR") {
        throw Error("No se encontró el archivo de audio indicado.");
      }
      if (error?.code === "EACCES" || error?.code === "EPERM") {
        throw Error("El MCP no tiene permiso de lectura para el archivo de audio indicado.");
      }
      throw error;
    }
  });

  return {
    file: loaded,
    options: {
      ...(activeSfx ? { sfx: activeSfx } : {}),
      ...(volume !== undefined ? { volume } : {}),
      ...(trimStartSeconds !== undefined ? { trimStartSeconds } : {}),
      ...(fadeInSeconds !== undefined ? { fadeInSeconds } : {}),
      ...(fadeOutSeconds !== undefined ? { fadeOutSeconds } : {}),
      ...(audioLoop !== undefined ? { loop: audioLoop } : {}),
    },
  };
}
