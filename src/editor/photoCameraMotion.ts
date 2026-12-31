import type { MotionCamera, MotionCameraIntensity } from "./motionRules";
import { aliasKey } from "./recipeValues";

/**
 * Matemática pura para movimiento de cámara fotográfica tipo Ken Burns (`layer.motion.camera`).
 *
 * Modula únicamente `photoZoom`, `focusX` y `focusY` de una copia virtual de la capa `photo`,
 * de modo que `PhotoArtwork` recorta automáticamente la imagen dentro de cualquier marco existente
 * (`photoRounded`, `photoPolaroid`, `photoFilm`, `photoArch`, `photoStamp`, `clipTo`, borde y sombra).
 * Soporta además `cameraIntensity` (`subtle` | `normal` | `strong`) para dosificar el recorrido.
 */

/** Magnitudes editoriales base (intensidad `"normal"`) para el movimiento de cámara fotográfica. */
export const photoCameraAmplitudes = {
  /** Factor de acercamiento/alejamiento relativo (+10 % suave en intensidad normal). */
  zoomRatio: 1.1,
  /** Zoom mínimo garantizado al hacer paneo para no descubrir huecos en los bordes. */
  panMinZoom: 1.12,
  /** Recorrido relativo de `focusX`/`focusY` (±0.14 en coordenadas normalizadas `0..1`) durante paneos. */
  panFocusDelta: 0.14,
  /** Recorrido diagonal sutil en `zoomPan` (horizontal `0.08`, vertical `0.06`). */
  zoomPanDeltaX: 0.08,
  zoomPanDeltaY: 0.06,
  /** Tope superior de `photoZoom` del contrato v1 (`model.ts`). */
  maxPhotoZoom: 8,
} as const;

/** Escalas deterministas de zoom y paneo para cada nivel de `cameraIntensity`. */
export const photoCameraIntensityProfiles: Record<
  MotionCameraIntensity,
  { zoomDeltaScale: number; panScale: number; panMinZoom: number }
> = {
  // Recorrido contenido (+5 % zoom, ±7 % paneo): protege rostros o letreros cerca del borde.
  subtle: { zoomDeltaScale: 0.5, panScale: 0.5, panMinZoom: 1.06 },
  // Recorrido editorial estándar (+10 % zoom, ±14 % paneo): valor por defecto retrocompatible.
  normal: { zoomDeltaScale: 1, panScale: 1, panMinZoom: photoCameraAmplitudes.panMinZoom },
  // Recorrido expresivo (+16 % zoom, ±20.3 % paneo): para fotos holgadas con mucho aire alrededor.
  strong: { zoomDeltaScale: 1.6, panScale: 1.45, panMinZoom: 1.18 },
};

const cameraIntensityAliases: Record<string, MotionCameraIntensity> = {
  subtle: "subtle",
  sutil: "subtle",
  suave: "subtle",
  baja: "subtle",
  bajo: "subtle",
  ligero: "subtle",
  ligera: "subtle",
  low: "subtle",
  normal: "normal",
  medio: "normal",
  media: "normal",
  medium: "normal",
  estandar: "normal",
  default: "normal",
  strong: "strong",
  fuerte: "strong",
  intenso: "strong",
  intensa: "strong",
  expresivo: "strong",
  expresiva: "strong",
  alta: "strong",
  alto: "strong",
  high: "strong",
};

/** Traduce un alias en español o inglés hacia un valor canónico de `cameraIntensity`. */
export function normalizeCameraIntensityValue(value: unknown): unknown {
  if (typeof value !== "string") return value;
  return cameraIntensityAliases[aliasKey(value)] ?? value;
}

/** Campos mínimos de encuadre fotográfico requeridos por el motor de cámara. */
export type CameraPhotoLike = {
  kind: string;
  fit?: string;
  photoZoom?: number;
  focusX: number;
  focusY: number;
};

/** Acota un número al rango cerrado `[0, 1]`. */
function clamp01(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/** Curva senoidal suave (`easeInOutSine`) ideal para desplazamientos continuos de cámara. */
export function easeCameraProgress(progress: number): number {
  const t = clamp01(progress);
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

/**
 * Aplica el encuadre temporal de cámara Ken Burns sobre una capa `photo` en el progreso `0..1`.
 * En capas con `fit: "contain"` (p. ej. recortes transparentes con aire alrededor), los paneos caen
 * a un acercamiento limpio (`zoomIn`) para no invertir dirección ni deslizar dentro de márgenes vacíos.
 */
export function applyPhotoCameraMotion<T extends CameraPhotoLike>(
  layer: T,
  mode: MotionCamera,
  progress: number,
  intensity: MotionCameraIntensity = "normal",
): T {
  if (mode === "none" || layer.kind !== "photo") return layer;

  const profile = photoCameraIntensityProfiles[intensity] ?? photoCameraIntensityProfiles.normal;
  const zoomRatio = 1 + (photoCameraAmplitudes.zoomRatio - 1) * profile.zoomDeltaScale;
  const eased = easeCameraProgress(progress);
  const baseZoom = Math.max(1, Math.min(photoCameraAmplitudes.maxPhotoZoom, layer.photoZoom ?? 1));
  const zoomed = Math.min(photoCameraAmplitudes.maxPhotoZoom, baseZoom * zoomRatio);
  const effectiveMode: MotionCamera = layer.fit === "contain" && mode !== "zoomIn" && mode !== "zoomOut"
    ? "zoomIn"
    : mode;

  if (effectiveMode === "zoomIn") {
    const nextZoom = baseZoom + (zoomed - baseZoom) * eased;
    return { ...layer, photoZoom: Math.round(nextZoom * 10000) / 10000 };
  }

  if (effectiveMode === "zoomOut") {
    // Termina exactamente en `baseZoom` para coincidir con el diseño estático al cierre.
    const nextZoom = zoomed + (baseZoom - zoomed) * eased;
    return { ...layer, photoZoom: Math.round(nextZoom * 10000) / 10000 };
  }

  if (effectiveMode === "zoomPan") {
    // Ken Burns documental: acercamiento suave combinado con paneo diagonal contenido.
    const startZoom = Math.min(photoCameraAmplitudes.maxPhotoZoom, Math.max(baseZoom, profile.panMinZoom));
    const endZoom = Math.min(photoCameraAmplitudes.maxPhotoZoom, startZoom * zoomRatio);
    const nextZoom = startZoom + (endZoom - startZoom) * eased;
    const deltaX = photoCameraAmplitudes.zoomPanDeltaX * profile.panScale;
    const deltaY = photoCameraAmplitudes.zoomPanDeltaY * profile.panScale;
    const baseFocusX = clamp01(layer.focusX);
    const baseFocusY = clamp01(layer.focusY);
    const startX = clamp01(baseFocusX - deltaX);
    const endX = clamp01(baseFocusX + deltaX);
    const startY = clamp01(baseFocusY + deltaY);
    const endY = clamp01(baseFocusY - deltaY);
    return {
      ...layer,
      photoZoom: Math.round(nextZoom * 10000) / 10000,
      focusX: Math.round((startX + (endX - startX) * eased) * 10000) / 10000,
      focusY: Math.round((startY + (endY - startY) * eased) * 10000) / 10000,
    };
  }

  // En `panLeft`/`panRight`/`panUp`/`panDown` garantiza margen de zoom suficiente para no descubrir bordes vacíos.
  const panZoom = Math.min(photoCameraAmplitudes.maxPhotoZoom, Math.max(baseZoom, profile.panMinZoom));
  const delta = photoCameraAmplitudes.panFocusDelta * profile.panScale;

  if (effectiveMode === "panUp" || effectiveMode === "panDown") {
    const baseFocusY = clamp01(layer.focusY);
    const startFocusY = effectiveMode === "panUp" ? clamp01(baseFocusY + delta) : clamp01(baseFocusY - delta);
    const endFocusY = effectiveMode === "panUp" ? clamp01(baseFocusY - delta) : clamp01(baseFocusY + delta);
    const nextFocusY = startFocusY + (endFocusY - startFocusY) * eased;
    return {
      ...layer,
      photoZoom: Math.round(panZoom * 10000) / 10000,
      focusY: Math.round(nextFocusY * 10000) / 10000,
    };
  }

  const baseFocusX = clamp01(layer.focusX);
  const startFocusX = effectiveMode === "panLeft" ? clamp01(baseFocusX + delta) : clamp01(baseFocusX - delta);
  const endFocusX = effectiveMode === "panLeft" ? clamp01(baseFocusX - delta) : clamp01(baseFocusX + delta);
  const nextFocusX = startFocusX + (endFocusX - startFocusX) * eased;

  return {
    ...layer,
    photoZoom: Math.round(panZoom * 10000) / 10000,
    focusX: Math.round(nextFocusX * 10000) / 10000,
  };
}
