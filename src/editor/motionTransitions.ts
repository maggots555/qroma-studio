import type { PptxTransition } from "./deckSourcePlan";

/**
 * Matemática pura y compositor 2D determinista para transiciones entre láminas de una serie
 * exportada a WebM o GIF. Reutiliza exactamente las transiciones de `doc.series.transition`
 * (`none`, `fade`, `push`, `wipe`) sin depender de Konva ni de bibliotecas externas.
 */

/** Transiciones activas entre dos láminas consecutivas (excluye el corte directo `none`). */
export type SlideTransitionKind = Exclude<PptxTransition, "none">;

/** Especificación de transición asignada a un cuadro concreto de la línea de tiempo. */
export type SlideTransitionSpec = {
  kind: SlideTransitionKind;
  /** Progreso normalizado `0..1` dentro de la ventana de transición (0 = lámina anterior, 1 = entrante). */
  progress: number;
};

/** Duración editorial por defecto en milisegundos de cada transición entre láminas. */
export const motionTransitionDurationMs = 495;

/** Parámetros geométricos puros calculados para mezclar dos cuadros en un lienzo 2D. */
export type SlideTransitionGeometry = {
  /** Fracción suavizada `0..1` tras aplicar `easeInOutCubic`. */
  eased: number;
  /** Desplazamiento horizontal en píxeles de la lámina saliente. */
  prevX: number;
  /** Desplazamiento horizontal en píxeles de la lámina entrante. */
  nextX: number;
  /** Opacidad `0..1` aplicada al dibujar la lámina entrante sobre la saliente. */
  nextAlpha: number;
  /** Ancho del recorte izquierdo → derecho para `wipe`, o `null` cuando no requiere recorte. */
  nextClipWidth: number | null;
};

/** Acota un número al rango cerrado `[0, 1]`. */
function clamp01(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/**
 * Curva suave de entrada y salida cúbica (`easeInOutCubic`) para transiciones entre láminas.
 * Arranca sin golpe, acelera en el centro y asienta con precisión sobre la lámina entrante.
 */
export function easeTransitionProgress(progress: number): number {
  const t = clamp01(progress);
  return t < 0.5
    ? 4 * t * t * t
    : 1 - ((-2 * t + 2) ** 3) / 2;
}

/**
 * Calcula las coordenadas, opacidad y recorte exactos de una transición entre láminas.
 * Al ser una función pura sin DOM, puede verificarse directamente en pruebas unitarias de Node.
 */
export function computeTransitionGeometry(
  kind: SlideTransitionKind,
  progress: number,
  width: number,
): SlideTransitionGeometry {
  const eased = easeTransitionProgress(progress);
  if (kind === "fade") {
    return {
      eased,
      prevX: 0,
      nextX: 0,
      nextAlpha: eased,
      nextClipWidth: null,
    };
  }
  if (kind === "push") {
    // Desplazamiento tipo carrusel: la lámina actual sale por la izquierda y la siguiente entra desde la derecha.
    const shift = Math.round(width * eased);
    return {
      eased,
      prevX: -shift,
      nextX: width - shift,
      nextAlpha: 1,
      nextClipWidth: null,
    };
  }
  // `wipe`: revela la lámina entrante con un barrido nítido de izquierda a derecha en orden de lectura.
  return {
    eased,
    prevX: 0,
    nextX: 0,
    nextAlpha: 1,
    nextClipWidth: Math.max(0, Math.min(width, width * eased)),
  };
}

/**
 * Compone sobre `targetCtx` la transición entre la instantánea final de la lámina anterior
 * (`prevCanvas`) y el cuadro actual de la lámina entrante (`nextCanvas`), dejando el estado
 * del contexto 2D exactamente restaurado tras dibujar.
 */
export function compositeSlideTransition(
  targetCtx: CanvasRenderingContext2D,
  prevCanvas: CanvasImageSource,
  nextCanvas: CanvasImageSource,
  transition: SlideTransitionSpec,
  width: number,
  height: number,
): void {
  const geo = computeTransitionGeometry(transition.kind, transition.progress, width);
  targetCtx.save();
  try {
    // Relleno base opaco con alfa en 1 para evitar halos si el contexto traía transparencia previa.
    targetCtx.globalAlpha = 1;
    targetCtx.fillStyle = "#ffffff";
    targetCtx.fillRect(0, 0, width, height);

    if (transition.kind === "fade") {
      targetCtx.drawImage(prevCanvas, 0, 0, width, height);
      if (geo.nextAlpha > 0.001) {
        targetCtx.globalAlpha = geo.nextAlpha;
        targetCtx.drawImage(nextCanvas, 0, 0, width, height);
      }
      return;
    }

    if (transition.kind === "push") {
      targetCtx.drawImage(prevCanvas, geo.prevX, 0, width, height);
      targetCtx.drawImage(nextCanvas, geo.nextX, 0, width, height);
      return;
    }

    // `wipe`: pinta primero la lámina saliente completa y encima la entrante recortada al ancho revelado.
    targetCtx.drawImage(prevCanvas, 0, 0, width, height);
    if (geo.nextClipWidth !== null && geo.nextClipWidth > 0.5) {
      targetCtx.beginPath();
      targetCtx.rect(0, 0, geo.nextClipWidth, height);
      targetCtx.clip();
      targetCtx.drawImage(nextCanvas, 0, 0, width, height);
    }
  } finally {
    targetCtx.restore();
  }
}
