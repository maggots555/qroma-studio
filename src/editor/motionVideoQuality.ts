/**
 * Perfiles de compresión y calidad de video (`videoQuality` / `calidadVideo`) para MP4 y WebM.
 *
 * Centraliza los factores de tasa de bits de video y audio compartidos entre el diálogo del Editor,
 * el codificador WebCodecs/AAC-WASM, el estimador de peso en MB, el CLI y el MCP, para que elegir
 * `"ligera"` (ideal para WhatsApp o web), `"estandar"` o `"alta"` produzca exactamente el mismo
 * resultado en todas las rutas de exportación.
 */

/** Perfiles de compresión admitidos al exportar video MP4 o WebM. */
export const motionVideoQualities = ["ligera", "estandar", "alta"] as const;
export type MotionVideoQuality = (typeof motionVideoQualities)[number];

/** Parámetros de tasa de bits y etiquetas en español de cada perfil de calidad de video. */
export const motionVideoQualityMeta: Record<MotionVideoQuality, {
  label: string;
  hint: string;
  /** Multiplicador sobre la tasa base de `0.16 bits/px` (WebM) y `0.20 bits/px` (MP4). */
  videoFactor: number;
  /** Tasa de bits de audio en bits por segundo (AAC-LC en MP4 u Opus en WebM). */
  audioBitrate: number;
  minVideoBitrate: number;
  maxWebmBitrate: number;
  maxMp4Bitrate: number;
}> = {
  ligera: {
    label: "Ligero",
    hint: "Reduce el peso ~50 % manteniendo texto limpio; ideal para WhatsApp y web.",
    videoFactor: 0.45,
    audioBitrate: 96_000,
    minVideoBitrate: 550_000,
    maxWebmBitrate: 2_600_000,
    maxMp4Bitrate: 3_200_000,
  },
  estandar: {
    label: "Estándar",
    hint: "Equilibrio entre nitidez tipográfica y peso para redes sociales.",
    videoFactor: 1,
    audioBitrate: 128_000,
    minVideoBitrate: 1_200_000,
    maxWebmBitrate: 8_000_000,
    maxMp4Bitrate: 10_000_000,
  },
  alta: {
    label: "Alta",
    hint: "Mayor tasa de bits para degradados suaves y fotografía detallada.",
    videoFactor: 1.45,
    audioBitrate: 160_000,
    minVideoBitrate: 1_800_000,
    maxWebmBitrate: 11_000_000,
    maxMp4Bitrate: 14_000_000,
  },
};

const qualityAliases: Record<string, MotionVideoQuality> = {
  ligera: "ligera",
  ligero: "ligera",
  whatsapp: "ligera",
  compacta: "ligera",
  compacto: "ligera",
  estandar: "estandar",
  "estándar": "estandar",
  normal: "estandar",
  alta: "alta",
  alto: "alta",
};

/**
 * Normaliza y valida el perfil de calidad de video (`"ligera" | "estandar" | "alta"`).
 * Si `format` se indica y no es `"mp4"` ni `"webm"`, lanza un error descriptivo temprano.
 */
export function resolveMotionVideoQuality(
  value: unknown,
  format?: string,
): MotionVideoQuality | undefined {
  if (value === undefined) return undefined;
  if (format !== undefined && format !== "mp4" && format !== "webm") {
    throw Error("Usa calidadVideo solo al exportar video mp4 o webm.");
  }
  if (typeof value !== "string") {
    throw Error(`calidadVideo inválida. Usa ${motionVideoQualities.join(", ")}.`);
  }
  const key = value.trim().toLowerCase();
  const normalized = qualityAliases[key];
  if (!normalized) {
    throw Error(`calidadVideo inválida (${value}). Usa ${motionVideoQualities.join(", ")}.`);
  }
  return normalized;
}

/**
 * Calcula la tasa de bits de video en bits por segundo para MP4 (H.264) o WebM (VP8/VP9)
 * según resolución, FPS y perfil de calidad (`"ligera"`, `"estandar"` o `"alta"`).
 * En `"estandar"` coincide exactamente con la curva histórica de Qroma (`0.16 bpp` WebM / `×1.25` MP4).
 */
export function recommendedVideoBitrate(
  width: number,
  height: number,
  fps: number,
  format: "mp4" | "webm",
  quality: MotionVideoQuality = "estandar",
): number {
  const meta = motionVideoQualityMeta[quality];
  const pixelsPerSec = Math.max(1, width) * Math.max(1, height) * Math.max(1, fps);
  // Base WebM (~0.16 bpp) escalada por el factor del perfil; H.264 recibe +25 % para bordes vectoriales nítidos.
  const webmTarget = Math.max(
    meta.minVideoBitrate,
    Math.min(meta.maxWebmBitrate, Math.round(pixelsPerSec * 0.16 * meta.videoFactor)),
  );
  if (format === "mp4") {
    return Math.min(meta.maxMp4Bitrate, Math.round(webmTarget * 1.25));
  }
  return webmTarget;
}

/** Devuelve la tasa de bits de audio (bps) recomendada para el perfil de calidad elegido. */
export function recommendedAudioBitrate(quality: MotionVideoQuality = "estandar"): number {
  return motionVideoQualityMeta[quality].audioBitrate;
}
