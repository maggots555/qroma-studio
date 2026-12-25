import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { canvasFontSpec } from "./typography";

let sharedCtx: CanvasRenderingContext2D | null | undefined;

/**
 * Mide el ancho exacto en píxeles de una cadena con la fuente instalada por Qroma y su peso real.
 * Reutiliza un solo lienzo 2D fuera de pantalla para `TableArtwork` (pastillas de estado) y
 * `agentMeasurement` (detección real de recorte o desborde en celdas de tabla).
 */
export function measureQromaTextWidth(spec: {
  text: string;
  font: LayerData["font"];
  bold: boolean;
  fontSize: number;
}): number {
  if (typeof document === "undefined") {
    return spec.text.length * spec.fontSize * (spec.bold ? 0.62 : 0.56);
  }
  if (sharedCtx === undefined) {
    const canvas = document.createElement("canvas");
    sharedCtx = canvas.getContext("2d");
  }
  if (!sharedCtx) {
    return spec.text.length * spec.fontSize * (spec.bold ? 0.62 : 0.56);
  }
  sharedCtx.font = canvasFontSpec(canvasFont(spec.font), spec.bold, spec.fontSize);
  return sharedCtx.measureText(spec.text).width;
}
