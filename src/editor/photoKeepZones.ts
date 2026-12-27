import { z } from "zod";
import { localBoxOnLayer, type Bounds } from "./layerLayout";
import type { LayerData, TemplateDocument } from "./model";
import { photoCropBox } from "./photoCrop";
import { decorativePhotoLayout, isDecorativePhotoFrame } from "./photoDecorativeFrames";
import { shapeFrameOverlapSize } from "./photoShapeGeometry";
import { photoStickerInset } from "./photoStyle";
import { boxOverlapSize } from "./textCoverageWarning";

/**
 * Zonas protegidas opcionales (`design.photoKeepZones`) dentro de una capa fotográfica.
 *
 * Resuelve un problema frecuente al componer con fotos reales: las cintas, stickers, globos o el
 * propio recorte `cover` pueden tapar o cortar un rostro o un texto que ya estaba pintado en la foto
 * (por ejemplo un letrero en la pared). Al guardar rectángulos normalizados (`0..1` respecto a la
 * imagen original), `qroma_medir`, el editor, las recetas y el chat BYOK proyectan esa zona con la
 * misma geometría que usa `PhotoArtwork` y avisan antes de exportar.
 */

/** Límites compartidos por el esquema Zod, el inspector y la validación de recetas. */
export const photoKeepZoneLimits = {
  maxItems: 6,
  labelMaxLength: 40,
  /** Porcentaje mínimo visible dentro del marco antes de emitir `PHOTO_ZONE_CROPPED`. */
  minVisiblePercent: 85,
  /** Cruce mínimo en px en ambos ejes para emitir `PHOTO_ZONE_COVERED`. */
  minCoverPx: 10,
  /** Porcentaje mínimo del área protegida cubierto antes de avisar `PHOTO_ZONE_COVERED`. */
  minCoverPercent: 12,
} as const;

/** Esquema de una zona protegida normalizada (coordenadas `0..1` sobre la foto original). */
export const photoKeepZoneSchema = z.strictObject({
  label: z.string().trim().min(1).max(photoKeepZoneLimits.labelMaxLength).optional(),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  width: z.number().positive().max(1),
  height: z.number().positive().max(1),
}).superRefine((zone, ctx) => {
  // Permite un margen mínimo (0.001) para no rechazar redondeos decimales hechos en el inspector.
  if (zone.x + zone.width > 1.001) {
    ctx.addIssue({ code: "custom", path: ["width"], message: "x + width debe ser <= 1 dentro de la foto." });
  }
  if (zone.y + zone.height > 1.001) {
    ctx.addIssue({ code: "custom", path: ["height"], message: "y + height debe ser <= 1 dentro de la foto." });
  }
});

/** Esquema del arreglo opcional `design.photoKeepZones`. */
export const photoKeepZonesSchema = z.array(photoKeepZoneSchema)
  .min(1, "Agrega al menos una zona protegida o elimina photoKeepZones.")
  .max(photoKeepZoneLimits.maxItems, `Usa como máximo ${photoKeepZoneLimits.maxItems} zonas protegidas por foto.`);

export type PhotoKeepZone = z.infer<typeof photoKeepZoneSchema>;

/** Zona protegida ya proyectada a píxeles reales del anuncio dentro del informe de `qroma_medir`. */
export type MeasuredPhotoKeepZone = {
  label?: string;
  bounds: Bounds;
  /** Porcentaje del rectángulo protegido que permanece dentro del marco visible (0 a 100). */
  visiblePercent: number;
};

/** Aviso accionable cuando un recorte o una capa superior invade una zona protegida de una foto. */
export type PhotoKeepZoneWarning =
  | {
    code: "PHOTO_ZONE_CROPPED";
    layer: string;
    index: number;
    zoneIndex: number;
    zoneLabel?: string;
    visiblePercent: number;
    hint: string;
  }
  | {
    code: "PHOTO_ZONE_COVERED";
    layer: string;
    index: number;
    zoneIndex: number;
    zoneLabel?: string;
    cover: string;
    coverIndex: number;
    coveredPercent: number;
    overlapPx: { width: number; height: number };
    hint: string;
  };

/** Valida dentro de `documentSchema` que `photoKeepZones` solo viva en capas `photo`. */
export function validatePhotoKeepZones(
  item: LayerData,
  index: number,
  ctx: z.RefinementCtx,
) {
  if (item.design?.photoKeepZones === undefined) return;
  if (item.kind !== "photo") {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "photoKeepZones"],
      message: "Usa photoKeepZones únicamente en capas de tipo photo.",
    });
  }
}

/** Redondea una medida en píxeles a centésimas para evitar ruido de punto flotante. */
function roundTwo(value: number): number {
  return Number(value.toFixed(2));
}

/**
 * Proyecta una zona protegida normalizada (`0..1` respecto a la foto original) a coordenadas
 * del anuncio usando la misma geometría que `PhotoArtwork` y `measurePhotoMetrics`:
 * `fit`, `photoZoom`, `focusX`/`focusY`, `reflection`, marcos `photoPolaroid`/`photoFilm`,
 * borde `photoStickerWidth`, espejos `flip`/`flipY` y giro `rotation`.
 */
export function projectPhotoKeepZone(
  item: LayerData,
  imageSize: { width: number; height: number },
  zone: PhotoKeepZone,
): MeasuredPhotoKeepZone | null {
  if (item.kind !== "photo" || !(imageSize.width > 0) || !(imageSize.height > 0)) return null;
  const box = photoCropBox(item, imageSize);
  const decorativeFrame = isDecorativePhotoFrame(item.style) ? item.style : null;
  const stickerPad = photoStickerInset(item);

  // Calcula la ventana visible y el rectángulo dibujado de la foto original.
  let frameX = 0;
  let frameY = 0;
  let frameW = item.width;
  let frameH = box.height;
  let drawX = box.x;
  let drawY = box.y;
  let drawWidth = box.width;
  let drawHeight = box.imageHeight;

  if (decorativeFrame) {
    const { window: win } = decorativePhotoLayout(decorativeFrame, item.width, box.height);
    const windowBox = photoCropBox({ ...item, width: win.width, height: win.height, reflection: false }, imageSize);
    frameX = win.x;
    frameY = win.y;
    frameW = win.width;
    frameH = win.height;
    // Replica renderFramedPhotoSurface: en marcos decorativos el espejo ocurre dentro de la ventana interior.
    drawX = windowBox.x;
    drawY = windowBox.y;
    drawWidth = windowBox.width;
    drawHeight = windowBox.imageHeight;
  } else if (stickerPad > 0) {
    const cutoutBox = photoCropBox({
      ...item,
      width: Math.max(1, item.width - stickerPad * 2),
      height: Math.max(1, box.height - stickerPad * 2),
      reflection: false,
    }, imageSize);
    drawX = stickerPad + cutoutBox.x;
    drawY = stickerPad + cutoutBox.y;
    drawWidth = cutoutBox.width;
    drawHeight = cutoutBox.imageHeight;
  }

  // Convierte la zona normalizada [0..1] al espacio local de la ventana antes del espejo y el recorte.
  const rawLeft = drawX + zone.x * drawWidth;
  const rawRight = drawX + (zone.x + zone.width) * drawWidth;
  const rawTop = drawY + zone.y * drawHeight;
  const rawBottom = drawY + (zone.y + zone.height) * drawHeight;
  const zoneArea = Math.max(1e-6, (rawRight - rawLeft) * (rawBottom - rawTop));

  // Refleja respecto a la ventana activa (frameW × frameH), igual que paintPhoto() en photoRender.ts.
  const mirroredLeft = item.design?.flip ? frameW - rawRight : rawLeft;
  const mirroredRight = item.design?.flip ? frameW - rawLeft : rawRight;
  const mirroredTop = item.design?.flipY ? frameH - rawBottom : rawTop;
  const mirroredBottom = item.design?.flipY ? frameH - rawTop : rawBottom;

  const visLeft = Math.max(0, mirroredLeft);
  const visTop = Math.max(0, mirroredTop);
  const visRight = Math.min(frameW, mirroredRight);
  const visBottom = Math.min(frameH, mirroredBottom);
  const visWidth = Math.max(0, visRight - visLeft);
  const visHeight = Math.max(0, visBottom - visTop);
  const visiblePercent = roundTwo(Math.min(100, Math.max(0, ((visWidth * visHeight) / zoneArea) * 100)));

  // Cuando toda la zona quedó recortada, conserva su proyección local sin recortar para depuración.
  const localBox: Bounds = visWidth > 0 && visHeight > 0
    ? { x: frameX + visLeft, y: frameY + visTop, width: visWidth, height: visHeight }
    : {
      x: frameX + mirroredLeft,
      y: frameY + mirroredTop,
      width: Math.max(1, mirroredRight - mirroredLeft),
      height: Math.max(1, mirroredBottom - mirroredTop),
    };
  const docBox = localBoxOnLayer(item, localBox);
  return {
    ...(zone.label ? { label: zone.label } : {}),
    bounds: {
      x: roundTwo(docBox.x),
      y: roundTwo(docBox.y),
      width: roundTwo(docBox.width),
      height: roundTwo(docBox.height),
    },
    visiblePercent,
  };
}

/** Proyecta todas las zonas protegidas declaradas en una capa `photo`. */
export function projectPhotoKeepZones(
  item: LayerData,
  imageSize: { width: number; height: number },
): MeasuredPhotoKeepZone[] {
  const zones = item.design?.photoKeepZones;
  if (!zones?.length) return [];
  return zones
    .map((zone) => projectPhotoKeepZone(item, imageSize, zone))
    .filter((entry): entry is MeasuredPhotoKeepZone => entry !== null);
}

/** Vista mínima de una capa medida usada para detectar si una capa superior tapa una zona protegida. */
type MeasuredCoverCandidate = {
  index: number;
  name: string;
  bounds: Bounds;
  opaqueBounds?: Bounds;
  clipToIndex?: number;
};

/** Texturas atmosféricas transparentes a página completa que no tapan realmente una cara o texto. */
const ambientTextureStyles = new Set(["patGrain", "patPaperFiber", "patPolka", "patNotebook", "patStripes", "patCrosses", "patWaves", "patHalftone"]);

/**
 * Revisa todas las zonas protegidas proyectadas de una foto y emite avisos accionables cuando:
 * - El encuadre (`cover`, `photoZoom` o `focusX`/`focusY`) recorta la zona (`PHOTO_ZONE_CROPPED`).
 * - Una capa visible dibujada encima (cinta, sello, texto, globo o sticker) tapa la zona (`PHOTO_ZONE_COVERED`).
 */
export function photoKeepZoneWarnings(
  doc: Pick<TemplateDocument, "layers">,
  photoIndex: number,
  keepZones: readonly MeasuredPhotoKeepZone[],
  measuredLayers: readonly MeasuredCoverCandidate[],
): PhotoKeepZoneWarning[] {
  const photoLayer = doc.layers[photoIndex];
  if (!photoLayer || !keepZones.length) return [];
  const warnings: PhotoKeepZoneWarning[] = [];

  for (const [zoneIndex, zone] of keepZones.entries()) {
    const labelText = zone.label ? ` «${zone.label}»` : ` #${zoneIndex + 1}`;
    if (zone.visiblePercent < photoKeepZoneLimits.minVisiblePercent) {
      warnings.push({
        code: "PHOTO_ZONE_CROPPED",
        layer: photoLayer.name,
        index: photoIndex,
        zoneIndex,
        ...(zone.label ? { zoneLabel: zone.label } : {}),
        visiblePercent: zone.visiblePercent,
        hint: `La zona protegida${labelText} de «${photoLayer.name}» solo se ve al ${zone.visiblePercent} %; ajusta focusX/focusY, reduce photoZoom o acerca la proporción del marco.`,
      });
    }
    if (zone.visiblePercent <= 0) continue;

    const zoneArea = Math.max(1, zone.bounds.width * zone.bounds.height);
    for (const cover of measuredLayers) {
      if (cover.index <= photoIndex) continue;
      if (cover.clipToIndex === photoIndex) continue;
      const rawCover = doc.layers[cover.index];
      if (!rawLayerBlocksZone(rawCover)) continue;

      const coverBox = cover.opaqueBounds ?? cover.bounds;
      const overlap = rawCover && !cover.opaqueBounds
        ? shapeFrameOverlapSize(rawCover, coverBox, zone.bounds)
        : boxOverlapSize(zone.bounds, coverBox);
      if (overlap.width < photoKeepZoneLimits.minCoverPx || overlap.height < photoKeepZoneLimits.minCoverPx) continue;
      const coveredPercent = roundTwo(((overlap.width * overlap.height) / zoneArea) * 100);
      if (coveredPercent < photoKeepZoneLimits.minCoverPercent) continue;

      warnings.push({
        code: "PHOTO_ZONE_COVERED",
        layer: photoLayer.name,
        index: photoIndex,
        zoneIndex,
        ...(zone.label ? { zoneLabel: zone.label } : {}),
        cover: cover.name,
        coverIndex: cover.index,
        coveredPercent,
        overlapPx: { width: roundTwo(overlap.width), height: roundTwo(overlap.height) },
        hint: `La capa «${cover.name}» tapa el ${coveredPercent} % de la zona protegida${labelText} en «${photoLayer.name}». Muévela a una esquina libre para conservar esa parte visible.`,
      });
    }
  }
  return warnings;
}

/** Determina si una capa superior realmente bloquea una zona protegida de la foto. */
function rawLayerBlocksZone(layer: LayerData | undefined): boolean {
  if (!layer || !layer.visible || layer.opacity <= 0.08) return false;
  if (layer.kind === "graphic" && ambientTextureStyles.has(layer.style)) return false;
  return true;
}
