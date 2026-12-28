import type { z } from "zod";
import type { LayerData } from "./model";

/**
 * Geometría pura para dibujar bordes y placas rectangulares con trazo orgánico hecho a mano
 * (`design.handDrawn: true`), determinista por identificador de capa para combinar con garabatos
 * sin parpadear al mover ni al exportar PNG.
 */

/** Indica si una capa admite el acabado de contorno orgánico hecho a mano. */
export function acceptsHandDrawn(item: Pick<LayerData, "kind" | "style" | "assetId">): boolean {
  if (item.assetId) return false;
  if (item.kind === "graphic") return item.style === "plain" || item.style === "table";
  if (item.kind === "badge") return item.style === "plain" || item.style === "badgeSquare";
  return false;
}

/** Valida dentro de `documentSchema` que `handDrawn` solo se guarde en estilos que lo dibujan. */
export function validateHandDrawnDesign(item: LayerData, index: number, ctx: z.RefinementCtx) {
  if (item.design?.handDrawn && !acceptsHandDrawn(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "handDrawn"],
      message: "Usa design.handDrawn solo en rectángulos plain, tablas table y distintivos plain o badgeSquare sin imagen",
    });
  }
}

/** Calcula un entero de 32 bits determinista (FNV-1a) a partir del identificador o nombre de capa. */
export function handDrawnSeed(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Generador pseudoaleatorio determinista en `[-1, 1]` derivado de una semilla entera y un índice. */
function signedNoise(seed: number, step: number): number {
  const x = Math.sin((seed % 9973) * 12.9898 + step * 78.233) * 43758.5453123;
  const unit = x - Math.floor(x);
  return unit * 2 - 1;
}

/**
 * Genera el contorno SVG de un rectángulo redondeado con ligera ondulación orgánica tipo pluma.
 * El desplazamiento se acota al tamaño de la caja para no deformar placas pequeñas ni invadir bordes.
 */
export function handDrawnRectPath(
  width: number,
  height: number,
  cornerRadius: number,
  seedInput: string | number,
  wobbleOverride?: number,
): string {
  const w = Math.max(4, width);
  const h = Math.max(4, height);
  const r = Math.max(0, Math.min(cornerRadius, Math.min(w, h) * 0.42));
  const seed = typeof seedInput === "number" ? seedInput : handDrawnSeed(seedInput);
  const wobble = wobbleOverride ?? Math.min(3.2, Math.max(1.1, Math.min(w, h) * 0.014));

  let step = 1;
  /** Genera un pequeño desfase perpendicular determinista para un punto del contorno. */
  const jitter = (scale = 1) => signedNoise(seed, step++) * wobble * scale;
  const fmt = (n: number) => n.toFixed(2);

  /** Emite segmentos cuadráticos suaves entre dos puntos sobre un lado recto. */
  function wobbleEdge(x1: number, y1: number, x2: number, y2: number, nx: number, ny: number): string {
    const length = Math.hypot(x2 - x1, y2 - y1);
    const segments = Math.max(2, Math.min(8, Math.round(length / 95)));
    let cmds = "";
    for (let i = 0; i < segments; i += 1) {
      const tMid = (i + 0.5) / segments;
      const tEnd = (i + 1) / segments;
      const ctrlAmt = jitter(0.95);
      const endAmt = i === segments - 1 ? 0 : jitter(0.55);
      const cx = x1 + (x2 - x1) * tMid + nx * ctrlAmt;
      const cy = y1 + (y2 - y1) * tMid + ny * ctrlAmt;
      const ex = x1 + (x2 - x1) * tEnd + nx * endAmt;
      const ey = y1 + (y2 - y1) * tEnd + ny * endAmt;
      cmds += ` Q${fmt(cx)} ${fmt(cy)} ${fmt(ex)} ${fmt(ey)}`;
    }
    return cmds;
  }

  const j = () => jitter(0.45);
  const pTopL = { x: r + j(), y: j() };
  const pTopR = { x: w - r + j(), y: j() };
  const pRightT = { x: w + j(), y: r + j() };
  const pRightB = { x: w + j(), y: h - r + j() };
  const pBotR = { x: w - r + j(), y: h + j() };
  const pBotL = { x: r + j(), y: h + j() };
  const pLeftB = { x: j(), y: h - r + j() };
  const pLeftT = { x: j(), y: r + j() };

  // Empieza en la esquina superior izquierda tras el radio y recorre los 4 lados con curvas suaves.
  let d = `M${fmt(pTopL.x)} ${fmt(pTopL.y)}`;
  d += wobbleEdge(pTopL.x, pTopL.y, pTopR.x, pTopR.y, 0, 1);
  d += ` Q${fmt(w + j())} ${fmt(j())} ${fmt(pRightT.x)} ${fmt(pRightT.y)}`;
  d += wobbleEdge(pRightT.x, pRightT.y, pRightB.x, pRightB.y, -1, 0);
  d += ` Q${fmt(w + j())} ${fmt(h + j())} ${fmt(pBotR.x)} ${fmt(pBotR.y)}`;
  d += wobbleEdge(pBotR.x, pBotR.y, pBotL.x, pBotL.y, 0, -1);
  d += ` Q${fmt(j())} ${fmt(h + j())} ${fmt(pLeftB.x)} ${fmt(pLeftB.y)}`;
  d += wobbleEdge(pLeftB.x, pLeftB.y, pLeftT.x, pLeftT.y, 1, 0);
  d += ` Q${fmt(j())} ${fmt(j())} ${fmt(pTopL.x)} ${fmt(pTopL.y)} Z`;
  return d;
}
