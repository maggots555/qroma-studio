import { shapeBorderGeometry } from "./badgeBorder";
import { badgeContentBounds, hasBadgeContentBox } from "./badgeLayout";
import { acceptsBubbleTail, bubbleContentBounds } from "./bubbleGeometry";
import { cutoutContentBounds, cutoutContentSpecOf, cutoutContentZones } from "./cutoutContentBox";
import { layerFlipState } from "./layerFlip";
import { localBoxOnLayer, type Bounds } from "./layerLayout";
import type { LayerData } from "./model";
import { decorativePhotoLayout } from "./photoDecorativeFrames";
import { isPlainGraphicRect, rectContentBounds } from "./rectDesign";
import { isTextRing, textRingContentBounds } from "./textRing";

type NormalizedBox = { x: number; y: number; width: number; height: number };

/** Nombres de zonas interiores nombradas que ofrecen las formas compuestas (como cupón o marco polaroid). */
export const contentZoneNames = ["main", "stub", "window", "caption"] as const;
export type ContentZoneName = (typeof contentZoneNames)[number];

/** Etiquetas legibles en español para el selector de zona interior del Inspector. */
export const contentZoneLabels: Record<ContentZoneName, string> = {
  main: "Cuerpo principal",
  stub: "Talón",
  window: "Ventana de foto",
  caption: "Pie inferior",
};

/**
 * Rectángulo seguro principal inscrito en cada forma vectorial contenedor, expresado en fracciones (0 a 1)
 * del espacio interior de la forma una vez descontado su borde cómic (`badgeBorderWidth`).
 * Lo comparten `qroma_medir` (campo `contentBox`), `anchor` (`place: "inside"`) y `AnchorFields`.
 */
const shapeContentFractions = {
  // Elipse inscrita: las 4 esquinas satisfacen (dx/0.5)^2 + (dy/0.5)^2 ≈ 0.95 < 1.
  circle: { x: 0.14, y: 0.17, width: 0.72, height: 0.66 },
  // Sello de 16 puntas: los valles interiores forman un círculo de radio ~0.415; el rectángulo queda holgado dentro.
  seal: { x: 0.2, y: 0.23, width: 0.6, height: 0.54 },
  // Hexágono horizontal: evita los vértices laterales de las diagonales izquierda y derecha.
  hexagon: { x: 0.19, y: 0.16, width: 0.62, height: 0.68 },
  // Rombo: cumple |dx| + |dy| = 0.47 < 0.5 en las 4 esquinas.
  diamond: { x: 0.24, y: 0.29, width: 0.52, height: 0.42 },
  // Estrella de 5 puntas: inscrita en el pentágono central (x 0.36..0.64, y 0.38..0.64).
  star: { x: 0.36, y: 0.38, width: 0.28, height: 0.26 },
  // Corazón: queda debajo de la hendidura superior y por encima del vértice inferior.
  heart: { x: 0.23, y: 0.22, width: 0.54, height: 0.38 },
  // Triángulo: zona amplia de la mitad inferior, lejos del vértice superior.
  triangle: { x: 0.3, y: 0.44, width: 0.4, height: 0.44 },
  // Cinta: evita las muescas laterales en V y la ligera curvatura superior e inferior.
  ribbon: { x: 0.11, y: 0.14, width: 0.78, height: 0.66 },
  // Etiqueta de precio: evita la punta izquierda y el orificio circular (x <= 0.25).
  priceTag: { x: 0.29, y: 0.12, width: 0.65, height: 0.76 },
  // Cupón: área principal entre la muesca izquierda (x <= 0.09) y las perforaciones verticales (x = 0.733..0.75).
  ticket: { x: 0.12, y: 0.1, width: 0.59, height: 0.8 },
  // Cinta adhesiva: evita los bordes dentados en los extremos izquierdo y derecho.
  tapeStrip: { x: 0.08, y: 0.14, width: 0.84, height: 0.72 },
  // Sello de lacre tintable: disco central liso dentro del surco interior.
  waxSeal: { x: 0.27, y: 0.27, width: 0.46, height: 0.46 },
  // Cinta washi ligera: franja segura entre los extremos rasgados.
  washiTape: { x: 0.08, y: 0.16, width: 0.84, height: 0.68 },
  // Marco polaroid: ventana transparente principal (x 8..92, y 8..88 en viewBox 100×116).
  polaroidFrame: { x: 0.08, y: 0.07, width: 0.84, height: 0.69 },
  // Formas orgánicas: rectángulo interior seguro alejado de las hendiduras y esquinas vacías de sus curvas.
  blobSoft: { x: 0.16, y: 0.17, width: 0.68, height: 0.66 },
  blobPebble: { x: 0.17, y: 0.18, width: 0.66, height: 0.64 },
  blobWave: { x: 0.18, y: 0.22, width: 0.64, height: 0.56 },
  // Círculo editorial a mano: zona central libre dentro del óvalo de marcador para encerrar texto o precios.
  handCircle: { x: 0.14, y: 0.22, width: 0.72, height: 0.56 },
  // Arco arquitectónico: área útil recta bajo la cúpula semicircular superior.
  arch: { x: 0.1, y: 0.24, width: 0.8, height: 0.68 },
} as const satisfies Record<string, NormalizedBox>;

/**
 * Zonas interiores múltiples (en fracciones 0 a 1) para formas compuestas con más de un compartimento útil.
 * Permiten reportar `contentZones` en `qroma_medir` y anclar directamente a una zona concreta con `anchor`.
 */
const shapeContentZones: Partial<Record<ContentBoxGraphicStyle, Partial<Record<ContentZoneName, NormalizedBox>>>> = {
  ticket: {
    // Cuerpo principal izquierdo: evita la muesca izquierda (8.75 %) y la línea perforada (73.3 %).
    main: shapeContentFractions.ticket,
    // Talón derecho: entre las perforaciones (75 %) y la muesca derecha (91.25 %).
    stub: { x: 0.77, y: 0.1, width: 0.12, height: 0.8 },
  },
  polaroidFrame: {
    // Ventana superior para encajar la fotografía.
    window: shapeContentFractions.polaroidFrame,
    // Franja blanca inferior reservada para pie de foto o fecha (y 92..110 en viewBox 100×116).
    caption: { x: 0.08, y: 0.79, width: 0.84, height: 0.16 },
  },
};

export type ContentBoxGraphicStyle = keyof typeof shapeContentFractions;

/** Lista de estilos gráficos contenedor que ofrecen caja segura interior `contentBox`. */
export const contentBoxGraphicStyles = Object.keys(shapeContentFractions) as ContentBoxGraphicStyle[];

/** Indica si una capa es una forma vectorial contenedor (sello, círculo, cupón, blob, etc.) con caja interior. */
export function hasShapeContentBox(item: Pick<LayerData, "kind" | "style" | "assetId">): boolean {
  return item.kind === "graphic" && !item.assetId && Object.hasOwn(shapeContentFractions, item.style);
}

/**
 * Proyecta una caja normalizada (fracciones 0 a 1) al espacio real del anuncio en píxeles,
 * descontando el borde cómic (`badgeBorderWidth`), aplicando espejo (`flip`/`flipY`) y respetando el giro.
 */
function projectNormalizedBox(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "x" | "y" | "width" | "height" | "rotation" | "ink" | "design">,
  frac: NormalizedBox,
): Bounds {
  const { strokeWidth } = shapeBorderGeometry(item);
  // Reserva el borde completo hacia adentro para que el texto o elemento centrado no toque el contorno cómic.
  const margin = Math.min(strokeWidth, Math.min(item.width, item.height) * 0.45);
  const innerW = Math.max(1, item.width - margin * 2);
  const innerH = Math.max(1, item.height - margin * 2);
  const { flipX, flipY } = layerFlipState(item);
  const fx = flipX ? 1 - frac.x - frac.width : frac.x;
  const fy = flipY ? 1 - frac.y - frac.height : frac.y;
  const local: Bounds = {
    x: margin + fx * innerW,
    y: margin + fy * innerH,
    width: Math.max(1, frac.width * innerW),
    height: Math.max(1, frac.height * innerH),
  };
  return localBoxOnLayer(item, local);
}

/**
 * Calcula la zona segura interior principal (en píxeles del anuncio) de una forma vectorial contenedor.
 * Descuenta el borde cómic (`badgeBorderWidth`), refleja la caja si la forma está volteada con `flip`/`flipY`
 * (clave en formas asimétricas como `priceTag`, `ticket` o `triangle`) y proyecta el giro de la capa.
 */
export function shapeContentBounds(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "x" | "y" | "width" | "height" | "rotation" | "ink" | "design">,
): Bounds {
  const frac = shapeContentFractions[item.style as ContentBoxGraphicStyle];
  return projectNormalizedBox(item, frac);
}

/**
 * Devuelve todas las zonas interiores nombradas (en píxeles del anuncio) de una forma compuesta
 * como `ticket` (`main`, `stub`) o `polaroidFrame` (`window`, `caption`), descontando su borde
 * y respetando espejo (`flip`/`flipY`) y rotación. Devuelve `null` si la forma no tiene subzonas.
 */
export function layerContentZones(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "x" | "y" | "width" | "height" | "rotation" | "ink" | "design">,
): Partial<Record<ContentZoneName, Bounds>> | null {
  if (item.kind === "photo" && item.style === "photoPolaroid") {
    // Proyecta la ventana fotográfica y la barbilla inferior del Polaroid para anclar pies de foto o fechas.
    const layout = decorativePhotoLayout("photoPolaroid", item.width, item.height);
    const { x, y, width, height } = layout.window;
    return {
      window: localBoxOnLayer(item, { x, y, width, height }),
      ...(layout.caption && { caption: localBoxOnLayer(item, layout.caption) }),
    };
  }
  if (item.kind === "photo" && cutoutContentSpecOf(item.assetId)?.contentZones) {
    return cutoutContentZones(item as LayerData);
  }
  if (!hasShapeContentBox(item)) return null;
  const zones = shapeContentZones[item.style as ContentBoxGraphicStyle];
  if (!zones) return null;
  const projected: Partial<Record<ContentZoneName, Bounds>> = {};
  for (const [name, frac] of Object.entries(zones) as Array<[ContentZoneName, NormalizedBox]>) {
    projected[name] = projectNormalizedBox(item, frac);
  }
  return projected;
}

/**
 * Lista las opciones de zonas interiores disponibles para mostrar en el selector del Inspector
 * cuando la capa de referencia es una forma compuesta (como `ticket` o `polaroidFrame`).
 */
export function contentZoneOptionsFor(
  item: Pick<LayerData, "kind" | "style" | "assetId">,
): Array<{ id: ContentZoneName; label: string }> {
  if (item.kind === "photo" && (item.style === "photoPolaroid" || cutoutContentSpecOf(item.assetId)?.contentZones)) {
    return [
      { id: "window", label: contentZoneLabels.window },
      { id: "caption", label: contentZoneLabels.caption },
    ];
  }
  if (!hasShapeContentBox(item)) return [];
  const zones = shapeContentZones[item.style as ContentBoxGraphicStyle];
  if (!zones) return [];
  return (Object.keys(zones) as ContentZoneName[]).map((id) => ({ id, label: contentZoneLabels[id] }));
}

/**
 * Devuelve la zona segura interior (`contentBox`) en píxeles del anuncio para cualquier capa contenedor:
 * globos de cómic, rectángulos gráficos con borde o `padding`, distintivos con relleno o márgenes propios
 * y formas vectoriales contenedor.
 * Si se solicita una `zone` nombrada (ej. `"stub"` en `ticket` o `"caption"` en `polaroidFrame`),
 * valida que la capa ofrezca esa zona y devuelve su caja proyectada.
 */
export function layerContentBounds(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "x" | "y" | "width" | "height" | "rotation" | "ink" | "design"> & { fontSize?: number },
  zone?: ContentZoneName,
): Bounds | null {
  if (zone !== undefined) {
    const zones = layerContentZones(item);
    const matched = zones?.[zone];
    if (!matched) {
      const available = zones ? Object.keys(zones).join(", ") : "";
      throw Error(
        available
          ? `La forma «${item.style}» no tiene la zona «${zone}». Zonas disponibles: ${available}.`
          : `La capa con estilo «${item.style}» no define zonas interiores nombradas.`,
      );
    }
    return matched;
  }
  if (acceptsBubbleTail(item)) return bubbleContentBounds(item);
  if (isPlainGraphicRect(item) && ((item.design?.badgeBorderWidth ?? 0) > 0 || (item.design?.padding ?? 0) > 0)) {
    return rectContentBounds(item);
  }
  if (isTextRing(item)) return textRingContentBounds(item);
  if (hasBadgeContentBox(item)) return badgeContentBounds(item);
  if (hasShapeContentBox(item)) return shapeContentBounds(item);
  if (item.kind === "photo" && cutoutContentSpecOf(item.assetId)) return cutoutContentBounds(item as LayerData);
  return null;
}
