import type { LayerData } from "./model";
import type { MotionCamera, MotionCameraIntensity } from "./motionRules";
import { applyPhotoCameraMotion } from "./photoCameraMotion";
import {
  photoKeepZoneLimits,
  projectPhotoKeepZone,
  type MeasuredPhotoKeepZone,
} from "./photoKeepZones";

/**
 * Auditor puro de zonas protegidas (`design.photoKeepZones`) bajo movimiento de cámara Ken Burns
 * (`layer.motion.camera` y `layer.motion.cameraIntensity`).
 *
 * Muestrea la trayectoria temporal de la cámara con la misma matemática exacta de `applyPhotoCameraMotion`
 * y `projectPhotoKeepZone` para avisar antes de exportar el MP4/WebM cuando un acercamiento o paneo
 * recorta un rostro o letrero cercano al borde.
 */

// Instantes normalizados representativos de todo el recorrido de cámara (`0..1`).
const cameraSamplePoints = [0, 0.25, 0.5, 0.75, 1] as const;
// Caída mínima adicional (en puntos porcentuales) para avisar si la zona ya venía parcialmente recortada en reposo.
const minAdditionalCropDeltaPercent = 3;

/** Aviso informativo cuando la cámara Ken Burns recorta una zona protegida de una fotografía. */
export type PhotoCameraKeepZoneWarning = {
  code: "PHOTO_ZONE_CAMERA_CROP";
  severity: "info";
  layer: string;
  index: number;
  zoneIndex: number;
  zoneLabel?: string;
  camera: Exclude<MotionCamera, "none">;
  cameraIntensity: MotionCameraIntensity;
  minVisiblePercent: number;
  worstProgress: number;
  hint: string;
};

/**
 * Evalúa si el recorrido activo de `layer.motion.camera` recorta alguna zona declarada en
 * `design.photoKeepZones` por debajo del umbral seguro (`85 %`).
 */
export function photoCameraKeepZoneWarnings(
  item: LayerData,
  index: number,
  imageSize: { width: number; height: number },
  staticKeepZones?: readonly MeasuredPhotoKeepZone[],
): PhotoCameraKeepZoneWarning[] {
  if (item.kind !== "photo" || !item.visible) return [];
  const zones = item.design?.photoKeepZones;
  const camera = item.motion?.camera;
  if (!zones?.length || !camera || camera === "none") return [];

  const intensity: MotionCameraIntensity = item.motion?.cameraIntensity ?? "normal";
  const warnings: PhotoCameraKeepZoneWarning[] = [];

  for (const [zoneIndex, zone] of zones.entries()) {
    const staticVisible = staticKeepZones?.[zoneIndex]?.visiblePercent
      ?? projectPhotoKeepZone(item, imageSize, zone)?.visiblePercent
      ?? 100;

    let minVisible = 100;
    let worstProgress = 0;
    for (const progress of cameraSamplePoints) {
      const framed = applyPhotoCameraMotion(item, camera, progress, intensity);
      const projected = projectPhotoKeepZone(framed, imageSize, zone);
      if (!projected) continue;
      if (projected.visiblePercent < minVisible) {
        minVisible = projected.visiblePercent;
        worstProgress = progress;
      }
    }

    if (minVisible >= photoKeepZoneLimits.minVisiblePercent) continue;
    // Evita ruido duplicado si la foto ya estaba recortada igual en reposo sin empeorar con la cámara.
    if (staticVisible < photoKeepZoneLimits.minVisiblePercent && staticVisible - minVisible < minAdditionalCropDeltaPercent) {
      continue;
    }

    const labelText = zone.label ? ` «${zone.label}»` : ` #${zoneIndex + 1}`;
    const suggestion = intensity !== "subtle"
      ? "usa cameraIntensity: \"subtle\", ajusta focusX/focusY o cambia el tipo de cámara"
      : "ajusta focusX/focusY, reduce photoZoom o quita el paneo de cámara";

    warnings.push({
      code: "PHOTO_ZONE_CAMERA_CROP",
      severity: "info",
      layer: item.name,
      index,
      zoneIndex,
      ...(zone.label ? { zoneLabel: zone.label } : {}),
      camera,
      cameraIntensity: intensity,
      minVisiblePercent: minVisible,
      worstProgress,
      hint: `Durante la cámara (${camera}, intensidad ${intensity}), la zona protegida${labelText} de «${item.name}» baja a ${minVisible} % visible; ${suggestion}.`,
    });
  }

  return warnings;
}
