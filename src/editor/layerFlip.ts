import type { z } from "zod";
import { isArcStyle } from "./arcGeometry";
import { isBubbleStyle } from "./bubbleGeometry";
import { diagonalBandStyles } from "./diagonals";
import { isFrameStrokeStyle } from "./frameGeometry";
import { isGraphicStyle } from "./graphics";
import type { LayerData } from "./model";

// Estilos gráficos simétricos o con orientación propia que no necesitan espejo horizontal/vertical.
// El código QR tampoco admite espejo porque invertir la matriz impediría escanearlo.
const nonFlippableGraphicStyles = new Set<LayerData["style"]>([
  "plain",
  "connector",
  "spotlight",
  "speedLines",
  "ruleLine",
  "qrCode",
]);

/**
 * Indica si una capa admite espejo horizontal (`design.flip`) y vertical (`design.flipY`).
 * Aplica a capas de foto (no a logos con imagen), diagonales dibujadas y formas vectoriales
 * sin imagen salvo rectángulos lisos, conectores, globos, marcos paramétricos, arcos y halos.
 */
export function acceptsLayerFlip(item: Pick<LayerData, "kind" | "style" | "assetId">): boolean {
  if (item.kind === "photo") return true;
  if (item.kind !== "graphic" || item.assetId) return false;
  if ((diagonalBandStyles as readonly string[]).includes(item.style)) return true;
  if (!isGraphicStyle(item.style)) return false;
  if (nonFlippableGraphicStyles.has(item.style)) return false;
  if (isBubbleStyle(item.style) || isFrameStrokeStyle(item.style) || isArcStyle(item.style)) return false;
  return true;
}

/**
 * Devuelve el estado de espejo activo de una capa.
 * Si el tipo o estilo no admite espejo, ambos ejes se reportan en `false`.
 */
export function layerFlipState(item: Pick<LayerData, "kind" | "style" | "assetId" | "design">): {
  flipX: boolean;
  flipY: boolean;
} {
  if (!acceptsLayerFlip(item)) return { flipX: false, flipY: false };
  return {
    flipX: Boolean(item.design?.flip),
    flipY: Boolean(item.design?.flipY),
  };
}

/**
 * Valida dentro de `documentSchema` que `design.flip` y `design.flipY` solo se activen en capas
 * que soportan espejo (fotos, diagonales dibujadas y formas vectoriales compatibles sin imagen).
 */
export function validateLayerFlip(item: LayerData, index: number, ctx: z.RefinementCtx) {
  if (!item.design?.flip && !item.design?.flipY) return;
  if (acceptsLayerFlip(item)) return;
  const field = item.design.flip ? "flip" : "flipY";
  ctx.addIssue({
    code: "custom",
    path: ["layers", index, "design", field],
    message: "Usa flip y flipY solo en fotos, diagonales dibujadas o formas vectoriales compatibles sin imagen",
  });
}
