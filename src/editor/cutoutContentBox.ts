import { photoVisibleBounds, type NormalizedOpaqueBounds } from "./opaqueBounds";
import type { Bounds } from "./layerLayout";
import type { LayerData } from "./model";

/**
 * Cajas interiores seguras (`contentBox` y `contentZones` opcionales) para recortes transparentes
 * del catálogo que incluyen una superficie escribible (letrero, hoja, nota adhesiva, papel) o
 * una ventana de marco (`studio-marco-instantaneo`).
 *
 * Todas las proporciones están medidas directamente sobre los píxeles reales de los archivos
 * en `public/assets/coleccion/` (con cero píxeles oscuros ni transparentes dentro del área útil).
 * Se comparten entre `qroma_catalogo`, `qroma_medir`, `anchor` (`place: "inside"`) y `AnchorFields`.
 */

/** Zonas nombradas disponibles en recortes compuestos (equivalentes a las de `polaroidFrame`). */
export type CutoutZoneName = "window" | "caption";

/** Ficha geométrica normalizada (0 a 1) de un recorte con superficie escribible o ventana. */
export type CutoutContentSpec = {
  /** Dimensiones reales del archivo bundled para proyectar síncronamente `contain`/`cover` sin esperar decodificación. */
  naturalSize: { width: number; height: number };
  /** Área principal segura en fracciones de 0 a 1 del ancho y alto originales de la imagen. */
  contentBox: NormalizedOpaqueBounds;
  /** Subzonas nombradas opcionales para recortes compuestos como `studio-marco-instantaneo`. */
  contentZones?: Partial<Record<CutoutZoneName, NormalizedOpaqueBounds>>;
};

/**
 * Catálogo único de áreas útiles en recortes nativos de Qroma.
 * Cada valor se comprobó píxel a píxel para evitar trazos negros, manos o bordes transparentes.
 */
export const cutoutContentSpecs: Readonly<Record<string, CutoutContentSpec>> = {
  // Letrero amarillo del personaje Alto (superficie limpia x: 0.311..0.688, y: 0.364..0.591).
  "studio-garabato-alto-letrero": {
    naturalSize: { width: 800, height: 800 },
    contentBox: { left: 0.33, top: 0.382, right: 0.67, bottom: 0.573 },
  },
  // Hoja crema sostenida por los dos moñitos (superficie limpia x: 0.350..0.643, y: 0.486..0.666).
  "studio-garabato-monito-plan": {
    naturalSize: { width: 960, height: 960 },
    contentBox: { left: 0.365, top: 0.502, right: 0.628, bottom: 0.65 },
  },
  // Nota adhesiva amarilla (cuerpo opaco 0.076..0.924, con respiro interior uniforme).
  "studio-nota-adhesiva": {
    naturalSize: { width: 960, height: 960 },
    contentBox: { left: 0.14, top: 0.14, right: 0.86, bottom: 0.86 },
  },
  // Recorte de papel cuadriculado (cuerpo opaco x: 0.041..0.957, y: 0.081..0.917).
  "studio-hoja-papel-cuadriculado": {
    naturalSize: { width: 960, height: 720 },
    contentBox: { left: 0.09, top: 0.13, right: 0.91, bottom: 0.87 },
  },
  // Tira de papel rasgado (cuerpo opaco x: 0.039..0.958, y: 0.228..0.756).
  "studio-papel-rasgado": {
    naturalSize: { width: 960, height: 320 },
    contentBox: { left: 0.08, top: 0.28, right: 0.92, bottom: 0.7 },
  },
  // Sello de lacre rojo (círculo interior plano x: 0.219..0.787, y: 0.217..0.779; cuadrado inscrito sin tocar el borde en relieve).
  "studio-sello-lacre": {
    naturalSize: { width: 960, height: 960 },
    contentBox: { left: 0.31, top: 0.31, right: 0.69, bottom: 0.69 },
  },
  // Marco de foto instantánea con ventana interior transparente y franja inferior para pie de foto.
  "studio-marco-instantaneo": {
    naturalSize: { width: 960, height: 947 },
    contentBox: { left: 0.163, top: 0.108, right: 0.834, bottom: 0.766 },
    contentZones: {
      window: { left: 0.163, top: 0.108, right: 0.834, bottom: 0.766 },
      caption: { left: 0.163, top: 0.79, right: 0.834, bottom: 0.92 },
    },
  },
};

/** Devuelve la ficha de superficie escribible de un `assetId`, o `undefined` si no aplica. */
export function cutoutContentSpecOf(assetId: string | null | undefined): CutoutContentSpec | undefined {
  if (!assetId) return undefined;
  return cutoutContentSpecs[assetId];
}

/** Indica si una capa de foto apunta a un recorte del catálogo con `contentBox` definido. */
export function hasCutoutContentBox(item: Pick<LayerData, "kind" | "assetId">): boolean {
  return item.kind === "photo" && Boolean(cutoutContentSpecOf(item.assetId));
}

/**
 * Proyecta el `contentBox` normalizado de un recorte a píxeles reales del anuncio reutilizando
 * exactamente la misma transformación geométrica que `PhotoArtwork` y `photoVisibleBounds`
 * (`contain`/`cover`, `photoZoom`, `focusX`/`focusY`, `flip`/`flipY`, `rotation` y `clipTo`).
 */
export function cutoutContentBounds(
  item: LayerData,
  imageSize?: { width: number; height: number } | null,
  clipBounds?: Bounds | null,
): Bounds | null {
  if (item.kind !== "photo") return null;
  const spec = cutoutContentSpecOf(item.assetId);
  if (!spec) return null;
  const size = imageSize && imageSize.width > 0 && imageSize.height > 0 ? imageSize : spec.naturalSize;
  return photoVisibleBounds(item, size, spec.contentBox, clipBounds);
}

/**
 * Proyecta las subzonas nombradas (`window`, `caption`) de un recorte compuesto como
 * `studio-marco-instantaneo` a píxeles reales del anuncio, o devuelve `null` si no tiene subzonas.
 */
export function cutoutContentZones(
  item: LayerData,
  imageSize?: { width: number; height: number } | null,
  clipBounds?: Bounds | null,
): Partial<Record<CutoutZoneName, Bounds>> | null {
  if (item.kind !== "photo") return null;
  const spec = cutoutContentSpecOf(item.assetId);
  if (!spec?.contentZones) return null;
  const size = imageSize && imageSize.width > 0 && imageSize.height > 0 ? imageSize : spec.naturalSize;
  const projected: Partial<Record<CutoutZoneName, Bounds>> = {};
  for (const [zone, box] of Object.entries(spec.contentZones) as Array<[CutoutZoneName, NormalizedOpaqueBounds]>) {
    const bounds = photoVisibleBounds(item, size, box, clipBounds);
    if (bounds) projected[zone] = bounds;
  }
  return Object.keys(projected).length ? projected : null;
}
