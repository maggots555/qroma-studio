import type { MotionCamera } from "./motionRules";

/**
 * Matemática pura para movimiento de cámara fotográfica tipo Ken Burns (`layer.motion.camera`).
 *
 * Modula únicamente `photoZoom` y `focusX` de una copia virtual de la capa `photo`, de modo que
 * `PhotoArtwork` recorta automáticamente la imagen dentro de cualquier marco existente
 * (`photoRounded`, `photoPolaroid`, `photoFilm`, `photoArch`, `clipTo`, borde y sombra intactos).
 */

/** Magnitudes editoriales sutiles para el movimiento de cámara fotográfica. */
export const photoCameraAmplitudes = {
  /** Factor de acercamiento/alejamiento relativo (+10 % suave). */
  zoomRatio: 1.1,
  /** Zoom mínimo garantizado al hacer paneo horizontal para no descubrir huecos en los bordes. */
  panMinZoom: 1.12,
  /** Recorrido relativo de `focusX`/`focusY` (±0.14 en coordenadas normalizadas `0..1`) durante paneos. */
  panFocusDelta: 0.14,
  /** Recorrido diagonal sutil en `zoomPan` (horizontal `0.08`, vertical `0.06`). */
  zoomPanDeltaX: 0.08,
  zoomPanDeltaY: 0.06,
  /** Tope superior de `photoZoom` del contrato v1 (`model.ts`). */
  maxPhotoZoom: 8,
} as const;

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
): T {
  if (mode === "none" || layer.kind !== "photo") return layer;

  const eased = easeCameraProgress(progress);
  const baseZoom = Math.max(1, Math.min(photoCameraAmplitudes.maxPhotoZoom, layer.photoZoom ?? 1));
  const zoomed = Math.min(photoCameraAmplitudes.maxPhotoZoom, baseZoom * photoCameraAmplitudes.zoomRatio);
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
    // Ken Burns documental clásico: acercamiento suave (+10 %) combinado con paneo diagonal contenido.
    const startZoom = Math.min(photoCameraAmplitudes.maxPhotoZoom, Math.max(baseZoom, photoCameraAmplitudes.panMinZoom));
    const endZoom = Math.min(photoCameraAmplitudes.maxPhotoZoom, startZoom * photoCameraAmplitudes.zoomRatio);
    const nextZoom = startZoom + (endZoom - startZoom) * eased;
    const baseFocusX = clamp01(layer.focusX);
    const baseFocusY = clamp01(layer.focusY);
    const startX = clamp01(baseFocusX - photoCameraAmplitudes.zoomPanDeltaX);
    const endX = clamp01(baseFocusX + photoCameraAmplitudes.zoomPanDeltaX);
    const startY = clamp01(baseFocusY + photoCameraAmplitudes.zoomPanDeltaY);
    const endY = clamp01(baseFocusY - photoCameraAmplitudes.zoomPanDeltaY);
    return {
      ...layer,
      photoZoom: Math.round(nextZoom * 10000) / 10000,
      focusX: Math.round((startX + (endX - startX) * eased) * 10000) / 10000,
      focusY: Math.round((startY + (endY - startY) * eased) * 10000) / 10000,
    };
  }

  // En `panLeft`/`panRight`/`panUp`/`panDown` garantiza margen de zoom suficiente para no descubrir bordes vacíos.
  const panZoom = Math.min(photoCameraAmplitudes.maxPhotoZoom, Math.max(baseZoom, photoCameraAmplitudes.panMinZoom));
  const delta = photoCameraAmplitudes.panFocusDelta;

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
