import type { z } from "zod";
import type { LayerData } from "./model";

/**
 * Reglas puras y trazado de máscara alfa para el desvanecimiento suave de bordes en fotos
 * (`design.photoFadeSide` y `design.photoFadeAmount`).
 *
 * Permite fundir una fotografía con cualquier fondo (sólido, degradado, aurora o trama)
 * borrando progresivamente su canal alfa hacia transparente en uno de los cuatro lados
 * o en viñeta elíptica radial, sin necesidad de colocar rectángulos opacos encima.
 */

/** Direcciones válidas para el desvanecimiento alfa de una fotografía. */
export const photoFadeSides = ["none", "bottom", "top", "left", "right", "radial"] as const;
export type PhotoFadeSide = (typeof photoFadeSides)[number];

/** Etiquetas legibles en español para el selector del inspector. */
export const photoFadeSideLabels: Record<PhotoFadeSide, string> = {
  none: "Sin desvanecimiento",
  bottom: "Borde inferior",
  top: "Borde superior",
  left: "Borde izquierdo",
  right: "Borde derecho",
  radial: "Viñeta radial",
};

/** Rango permitido para la profundidad del desvanecimiento, en porcentaje del lado (0 a 100 %). */
export const photoFadeLimits = { min: 0, max: 100 } as const;

/** Profundidad inicial sugerida cuando se activa un desvanecimiento por primera vez (45 %). */
export const defaultPhotoFadeAmount = 45;

/** Configuración activa del desvanecimiento alfa de una capa `photo`. */
export type PhotoFadeConfig = {
  side: Exclude<PhotoFadeSide, "none">;
  /** Fracción de 0 a 1 (equivale a `photoFadeAmount / 100`). */
  fraction: number;
  /** Porcentaje original de 0 a 100 tal como se guarda en el documento. */
  amount: number;
};

/** Indica si una capa acepta desvanecimiento suave de bordes (`kind: "photo"`). */
export function acceptsPhotoFade(item: Pick<LayerData, "kind">): boolean {
  return item.kind === "photo";
}

/**
 * Devuelve la configuración activa de desvanecimiento alfa de una foto, o `null` si está apagado.
 * Si se eligió una dirección sin especificar `photoFadeAmount`, usa `defaultPhotoFadeAmount` (45 %).
 */
export function photoFadeProps(
  item: Pick<LayerData, "kind" | "design">,
): PhotoFadeConfig | null {
  if (!acceptsPhotoFade(item)) return null;
  const side = item.design?.photoFadeSide;
  if (!side || side === "none") return null;
  const raw = item.design?.photoFadeAmount ?? defaultPhotoFadeAmount;
  const amount = Math.max(photoFadeLimits.min, Math.min(photoFadeLimits.max, raw));
  if (!(amount > 0)) return null;
  return {
    side,
    amount,
    fraction: amount / 100,
  };
}

/**
 * Aplica la máscara de desvanecimiento alfa sobre un contexto Canvas 2D que ya contiene la foto
 * recortada en su caja visible `width × height`. Usa `destination-in` para multiplicar la opacidad
 * sin modificar los colores RGB ni añadir halos.
 */
export function applyPhotoFadeToContext(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  fade: PhotoFadeConfig,
) {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  // Acota el tramo de transición a [0.02, 1] para evitar paradas degeneradas en el gradiente Canvas.
  const depth = Math.max(0.02, Math.min(1, fade.fraction));
  ctx.save();
  ctx.globalCompositeOperation = "destination-in";

  if (fade.side === "radial") {
    // Escala el espacio para que el gradiente circular siga la proporción real (elipse) de la foto.
    const maxDim = Math.max(w, h);
    const radius = maxDim / 2;
    const innerRadius = Math.max(0, radius * (1 - depth));
    ctx.translate(w / 2, h / 2);
    ctx.scale(w / maxDim, h / maxDim);
    const gradient = ctx.createRadialGradient(0, 0, innerRadius, 0, 0, radius);
    gradient.addColorStop(0, "rgba(0,0,0,1)");
    gradient.addColorStop(0.55, "rgba(0,0,0,0.72)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(-radius, -radius, maxDim, maxDim);
    ctx.restore();
    return;
  }

  let gradient: CanvasGradient;
  if (fade.side === "bottom") {
    gradient = ctx.createLinearGradient(0, h * (1 - depth), 0, h);
    gradient.addColorStop(0, "rgba(0,0,0,1)");
    gradient.addColorStop(0.55, "rgba(0,0,0,0.62)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
  } else if (fade.side === "top") {
    gradient = ctx.createLinearGradient(0, 0, 0, h * depth);
    gradient.addColorStop(0, "rgba(0,0,0,0)");
    gradient.addColorStop(0.45, "rgba(0,0,0,0.62)");
    gradient.addColorStop(1, "rgba(0,0,0,1)");
  } else if (fade.side === "left") {
    gradient = ctx.createLinearGradient(0, 0, w * depth, 0);
    gradient.addColorStop(0, "rgba(0,0,0,0)");
    gradient.addColorStop(0.45, "rgba(0,0,0,0.62)");
    gradient.addColorStop(1, "rgba(0,0,0,1)");
  } else {
    gradient = ctx.createLinearGradient(w * (1 - depth), 0, w, 0);
    gradient.addColorStop(0, "rgba(0,0,0,1)");
    gradient.addColorStop(0.55, "rgba(0,0,0,0.62)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
  }

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

/**
 * Valida dentro de `documentSchema` que `photoFadeSide` y `photoFadeAmount` solo existan en fotos.
 */
export function validatePhotoFade(
  item: LayerData,
  index: number,
  ctx: z.RefinementCtx,
) {
  const design = item.design;
  if (!design) return;
  if (design.photoFadeSide !== undefined && !acceptsPhotoFade(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "photoFadeSide"],
      message: "Usa photoFadeSide solo en capas de imagen (photo)",
    });
  }
  if (design.photoFadeAmount !== undefined && !acceptsPhotoFade(item)) {
    ctx.addIssue({
      code: "custom",
      path: ["layers", index, "design", "photoFadeAmount"],
      message: "Usa photoFadeAmount solo en capas de imagen (photo)",
    });
  }
}
