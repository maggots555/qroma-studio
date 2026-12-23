import type { z } from "zod";
import type { LayerData } from "./model";

/**
 * Reglas puras y cálculo de caché para el desenfoque gaussiano (`design.blur`) en formas gráficas.
 *
 * Permite difuminar círculos, manchas orgánicas (`blobSoft`, `blobWave`), rectángulos, diagonales
 * y tramas vectoriales para crear halos ambientales, fondos tipo aurora/mesh o profundidad suave.
 */

/** Rango permitido para el radio de desenfoque en píxeles del anuncio: 0 lo apaga y 120 difumina halos grandes. */
export const shapeBlurLimits = { min: 0, max: 120 } as const;

// Lado máximo en píxeles físicos del lienzo de caché para evitar exceso de memoria en formas enormes con blur alto.
const maxBlurCacheSide = 1600;

/**
 * Indica si la capa admite desenfoque (`design.blur`).
 * Aplica a cualquier forma gráfica dibujada (`kind: "graphic"` sin imagen) distinta de un conector,
 * y también a fotografías (`kind: "photo"`) para crear fondos desenfocados o profundidad de campo.
 */
export function acceptsShapeBlur(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "connector">,
): boolean {
  if (item.kind === "photo") return true;
  return item.kind === "graphic" && !item.assetId && item.style !== "connector" && !item.connector;
}

/**
 * Devuelve el radio de desenfoque activo en píxeles del anuncio, o `0` si está apagado
 * o si la capa no admite desenfoque.
 */
export function shapeBlurRadius(
  item: Pick<LayerData, "kind" | "style" | "assetId" | "connector" | "design">,
): number {
  if (!acceptsShapeBlur(item)) return 0;
  const raw = item.design?.blur ?? 0;
  if (!(raw > 0)) return 0;
  return Math.min(shapeBlurLimits.max, raw);
}

/**
 * Indica si una foto con desenfoque (`design.blur > 0`) debe difuminarse dentro de su lienzo
 * pre-recortado con bordes replicados (`renderFramedPhotoSurface`) en lugar de `BlurredGroup`.
 *
 * Aplica a fotos en modo `cover`, con marco geométrico (`style !== "plain"`), con zoom (`photoZoom > 1`),
 * con reflejo o con desvanecimiento de borde (`photoFadeSide`), para evitar que el desenfoque mezcle
 * transparencia del exterior hacia el interior de una foto a sangre o enmarcada.
 */
export function photoUsesFramedBlur(
  item: Pick<LayerData, "kind" | "style" | "fit" | "photoZoom" | "reflection" | "assetId" | "connector" | "design">,
): boolean {
  if (item.kind !== "photo" || !(shapeBlurRadius(item) > 0)) return false;
  return (
    item.style !== "plain"
    || item.fit === "cover"
    || (item.photoZoom ?? 1) > 1
    || item.reflection
    || Boolean(item.design?.photoFadeSide && item.design.photoFadeSide !== "none")
    || Boolean(item.design?.photoVignette && item.design.photoVignette > 0)
  );
}

/**
 * Calcula los parámetros de caché (`offset` y `pixelRatio`) para `Konva.Group.cache()` con filtro CSS `blur(Xpx)`.
 *
 * Un filtro gaussiano de desviación `sigma = blur` cae por debajo de 0.3 % a una distancia de `3 * blur`,
 * así que reservar `ceil(blur * 3)` píxeles por lado evita que el aura difuminada se corte en un rectángulo.
 * Además acota `pixelRatio` para que el lienzo de caché nunca exceda `maxBlurCacheSide` px por lado.
 */
export function shapeBlurCacheConfig(
  width: number,
  height: number,
  blur: number,
): { offset: number; pixelRatio: number } {
  const safeBlur = Math.max(0, Math.min(shapeBlurLimits.max, blur));
  const offset = Math.max(1, Math.ceil(safeBlur * 3));
  const totalSide = Math.max(1, Math.max(width, height) + offset * 2);
  const pixelRatio = Math.min(1, maxBlurCacheSide / totalSide);
  return { offset, pixelRatio };
}

/**
 * Escala el radio de desenfoque (`design.blur`) proporcionalmente al cambiar el tamaño del lienzo.
 * Devuelve un objeto parcial con `blur` escalado si estaba activo, o un objeto vacío si no aplica.
 */
export function scaledShapeBlurDesign(
  design: LayerData["design"],
  scale: number,
): Partial<NonNullable<LayerData["design"]>> {
  if (!design?.blur || !(design.blur > 0)) return {};
  const rounded = Math.round(design.blur * scale * 10) / 10;
  return {
    blur: Math.min(shapeBlurLimits.max, Math.max(0.1, rounded)),
  };
}

/**
 * Valida dentro de `documentSchema` que `design.blur` solo se guarde en formas gráficas
 * sin imagen (distintas de conectores) o en fotos.
 */
export function validateShapeBlur(
  item: LayerData,
  index: number,
  ctx: z.RefinementCtx,
) {
  if (item.design?.blur !== undefined && !acceptsShapeBlur(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "blur"],
      message: "Usa el desenfoque (blur) solo en formas gráficas sin imagen o fotos",
    });
  }
}
