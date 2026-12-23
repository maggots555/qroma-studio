import type { z } from "zod";
import type { LayerData } from "./model";

/**
 * Reglas puras y sombreado radial para el viñeteado fotográfico suave (`design.photoVignette`).
 *
 * Oscurece progresivamente las esquinas y los bordes de una fotografía manteniendo intacto
 * el centro de atención, respetando el marco geométrico y el canal alfa de recortes PNG (`source-atop`).
 * Se guarda como factor de `0` (apagado) a `1` (intensidad máxima), igual que `opacity` y `shapeShadow`.
 */

/** Rango permitido por el documento v1 para el viñeteado fotográfico (`0` apagado, `1` máximo). */
export const photoVignetteLimits = { min: 0, max: 1 } as const;

/** Configuración activa del viñeteado fotográfico en una capa `photo`. */
export type PhotoVignetteConfig = {
  /** Intensidad normalizada de 0 a 1 (equivale a `design.photoVignette`). */
  strength: number;
};

/** Indica si una capa acepta viñeteado fotográfico (`kind: "photo"`). */
export function acceptsPhotoVignette(item: Pick<LayerData, "kind">): boolean {
  return item.kind === "photo";
}

/**
 * Devuelve la configuración activa de viñeteado fotográfico de una foto, o `null` si está apagado.
 */
export function photoVignetteProps(
  item: Pick<LayerData, "kind" | "design">,
): PhotoVignetteConfig | null {
  if (!acceptsPhotoVignette(item)) return null;
  const raw = item.design?.photoVignette ?? 0;
  const strength = Math.max(photoVignetteLimits.min, Math.min(photoVignetteLimits.max, raw));
  if (!(strength > 0)) return null;
  return { strength };
}

/**
 * Aplica un viñeteado radial elíptico suave sobre un contexto Canvas 2D que ya contiene la foto
 * recortada en su caja visible `width × height`.
 *
 * Usa `source-atop` para oscurecer únicamente los píxeles visibles de la foto o silueta PNG
 * sin teñir el fondo transparente exterior.
 */
export function applyPhotoVignetteToContext(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  vignette: PhotoVignetteConfig,
) {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const strength = Math.max(0, Math.min(1, vignette.strength));
  if (!(strength > 0)) return;

  // Escala el espacio a un cuadrado virtual para que el gradiente elíptico siga la proporción real de la foto.
  const maxDim = Math.max(w, h);
  const half = maxDim / 2;
  // El radio exterior alcanza las esquinas (`half * sqrt(2)`) para un sombreado fotográfico natural.
  const outerRadius = half * Math.SQRT2;
  // A mayor intensidad el claro central se recoge suavemente (de 50 % a 26 % del radio exterior).
  const innerRadius = outerRadius * (0.5 - strength * 0.24);
  const midAlpha = Number((strength * 0.26).toFixed(3));
  const edgeAlpha = Number((strength * 0.84).toFixed(3));

  ctx.save();
  ctx.globalCompositeOperation = "source-atop";
  ctx.translate(w / 2, h / 2);
  ctx.scale(w / maxDim, h / maxDim);
  const gradient = ctx.createRadialGradient(0, 0, innerRadius, 0, 0, outerRadius);
  gradient.addColorStop(0, "rgba(0,0,0,0)");
  gradient.addColorStop(0.58, `rgba(0,0,0,${midAlpha})`);
  gradient.addColorStop(1, `rgba(0,0,0,${edgeAlpha})`);
  ctx.fillStyle = gradient;
  ctx.fillRect(-half, -half, maxDim, maxDim);
  ctx.restore();
}

/**
 * Valida dentro de `documentSchema` que `photoVignette` solo se guarde en capas de imagen (`photo`).
 */
export function validatePhotoVignette(
  item: LayerData,
  index: number,
  ctx: z.RefinementCtx,
) {
  if (item.design?.photoVignette !== undefined && !acceptsPhotoVignette(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "photoVignette"],
      message: "Usa photoVignette solo en capas de imagen (photo)",
    });
  }
}
