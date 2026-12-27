import type Konva from "konva";
import { decorationBehindTextWarnings, type DecorationBehindTextWarning } from "./decorationBehindTextWarning";
import type { Bounds } from "./layerLayout";
import type { LayerData, TemplateDocument } from "./model";
import { photoKeepZoneWarnings, type MeasuredPhotoKeepZone, type PhotoKeepZoneWarning } from "./photoKeepZones";
import { subtleProximityWarnings, type SubtleProximityWarning } from "./proximityWarning";
import { coveredTextWarnings, type TextCoveredWarning } from "./textCoverageWarning";

/**
 * Orquestador puro de avisos espaciales entre capas ya medidas.
 *
 * Reúne en una sola pasada:
 * 1. Palabras tapadas por capas superiores (`TEXT_COVERED`).
 * 2. Roces sutiles recorte-texto y flechas montadas en tarjetas (`CUTOUT_TEXT_PROXIMITY`, `DECORATION_OVERLAP`).
 * 3. Recortes decorativos ruidosos detrás de texto (`DECORATION_BEHIND_TEXT`).
 * 4. Zonas protegidas de fotos recortadas o cubiertas (`PHOTO_ZONE_CROPPED`, `PHOTO_ZONE_COVERED`).
 *
 * Extraído de `agentMeasurement.ts` para mantener ese módulo compacto y por debajo del tope de líneas.
 */

/** Vista mínima de una capa medida que consumen los detectores espaciales. */
export type MeasuredSpatialLayer = {
  index: number;
  name: string;
  kind: LayerData["kind"];
  bounds: Bounds;
  contentBox?: Bounds;
  opaqueBounds?: Bounds;
  clipToIndex?: number;
  decorative?: boolean;
  text?: {
    bounds: Bounds | null;
    words: readonly { index: number; text?: string; x: number; y: number; width: number; height: number }[];
  };
  photo?: {
    keepZones?: MeasuredPhotoKeepZone[];
  };
};

/** Unión de todos los avisos emitidos por el análisis espacial entre capas. */
export type SpatialLayoutWarning =
  | TextCoveredWarning
  | SubtleProximityWarning
  | DecorationBehindTextWarning
  | PhotoKeepZoneWarning;

/**
 * Ejecuta todos los detectores espaciales entre capas en el orden correcto y devuelve sus avisos.
 */
export function spatialLayoutWarnings(
  doc: Pick<TemplateDocument, "width" | "height" | "layers">,
  layers: readonly MeasuredSpatialLayer[],
  connectorNodes: ReadonlyMap<number, Konva.Node>,
  curvedWordGlyphs: ReadonlyMap<string, readonly Bounds[]>,
): SpatialLayoutWarning[] {
  const coveredWarnings = coveredTextWarnings(layers, connectorNodes, curvedWordGlyphs, doc);
  const warnings: SpatialLayoutWarning[] = [
    ...coveredWarnings,
    ...subtleProximityWarnings(doc, layers, coveredWarnings),
    ...decorationBehindTextWarnings(doc, layers),
  ];
  for (const layer of layers) {
    if (layer.photo?.keepZones?.length) {
      warnings.push(...photoKeepZoneWarnings(doc, layer.index, layer.photo.keepZones, layers));
    }
  }
  return warnings;
}
