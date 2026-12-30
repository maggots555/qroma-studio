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
  /** Recorrido relativo de `focusX` (±0.14 en coordenadas normalizadas `0..1`) durante `panLeft`/`panRight`. */
  panFocusDelta: 0.14,
  /** Tope superior de `photoZoom` del contrato v1 (`model.ts`). */
  maxPhotoZoom: 8,
} as const;

/** Campos mínimos de encuadre fotográfico requeridos por el motor de cámara. */
export type CameraPhotoLike = {
  kind: string;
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
 * Si el modo es `"none"` o la capa no es `"photo"`, devuelve la referencia original sin copiar.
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

  if (mode === "zoomIn") {
    const nextZoom = baseZoom + (zoomed - baseZoom) * eased;
    return { ...layer, photoZoom: Math.round(nextZoom * 10000) / 10000 };
  }

  if (mode === "zoomOut") {
    // Termina exactamente en `baseZoom` para coincidir con el diseño estático al cierre.
    const nextZoom = zoomed + (baseZoom - zoomed) * eased;
    return { ...layer, photoZoom: Math.round(nextZoom * 10000) / 10000 };
  }

  // En `panLeft` / `panRight` garantiza margen de zoom suficiente para recorrer el encuadre sin bordes vacíos.
  const panZoom = Math.min(photoCameraAmplitudes.maxPhotoZoom, Math.max(baseZoom, photoCameraAmplitudes.panMinZoom));
  const baseFocusX = clamp01(layer.focusX);
  const delta = photoCameraAmplitudes.panFocusDelta;
  const startFocusX = mode === "panLeft" ? clamp01(baseFocusX + delta) : clamp01(baseFocusX - delta);
  const endFocusX = mode === "panLeft" ? clamp01(baseFocusX - delta) : clamp01(baseFocusX + delta);
  const nextFocusX = startFocusX + (endFocusX - startFocusX) * eased;

  return {
    ...layer,
    photoZoom: Math.round(panZoom * 10000) / 10000,
    focusX: Math.round(nextFocusX * 10000) / 10000,
  };
}
