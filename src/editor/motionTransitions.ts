import type { PptxTransition } from "./deckSourcePlan";
import type { MotionFeel } from "./documentMotion";

/**
 * Matemática pura y compositor 2D determinista para transiciones entre láminas de una serie
 * exportada a MP4, WebM o GIF. Reutiliza exactamente las transiciones de `doc.series.transition`
 * (`none`, `fade`, `push`, `wipe`, `slideUp`, `zoom`) sin depender de Konva ni de bibliotecas externas.
 */

/** Transiciones activas entre dos láminas consecutivas (excluye el corte directo `none`). */
export type SlideTransitionKind = Exclude<PptxTransition, "none">;

/** Especificación de transición asignada a un cuadro concreto de la línea de tiempo. */
export type SlideTransitionSpec = {
  kind: SlideTransitionKind;
  /** Progreso normalizado `0..1` dentro de la ventana de transición (0 = lámina anterior, 1 = entrante). */
  progress: number;
  /** Carácter opcional de la lámina entrante (`suave`, `agil` o `elastico`). */
  feel?: MotionFeel;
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
  /** Desplazamiento vertical en píxeles de la lámina saliente (`slideUp`). */
  prevY: number;
  /** Desplazamiento vertical en píxeles de la lámina entrante (`slideUp`). */
  nextY: number;
  /** Factor de escala uniforme de la lámina saliente (`zoom`). */
  prevScale: number;
  /** Factor de escala uniforme de la lámina entrante (`zoom`). */
  nextScale: number;
  /** Opacidad `0..1` aplicada al dibujar la lámina entrante sobre la saliente. */
  nextAlpha: number;
  /** Opacidad `0..1` del velo negro intermedio en `fadeBlack` (`0` en el resto de transiciones). */
  blackOverlayAlpha: number;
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
 * Curva de transición entre láminas adaptada al carácter global (`feel`):
 * - `"suave"` (defecto): `easeInOutCubic`, transición editorial clásica.
 * - `"agil"`: `easeOutQuint`, entrada rápida con asentamiento preciso.
 * - `"elastico"`: aceleración viva con llegada ligeramente más enérgica sin rebasar `[0, 1]`.
 */
export function easeTransitionProgress(progress: number, feel: MotionFeel = "suave"): number {
  const t = clamp01(progress);
  if (feel === "agil") {
    return 1 - (1 - t) ** 5;
  }
  if (feel === "elastico") {
    return t < 0.5 ? 8 * t * t * t * t : 1 - ((-2 * t + 2) ** 4) / 2;
  }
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
  height = width,
  feel: MotionFeel = "suave",
): SlideTransitionGeometry {
  const eased = easeTransitionProgress(progress, feel);
  if (kind === "fade") {
    return {
      eased,
      prevX: 0,
      nextX: 0,
      prevY: 0,
      nextY: 0,
      prevScale: 1,
      nextScale: 1,
      nextAlpha: eased,
      blackOverlayAlpha: 0,
      nextClipWidth: null,
    };
  }
  if (kind === "fadeBlack") {
    // Primera mitad: la lámina saliente funde a negro; segunda mitad: la entrante emerge desde negro respetando `feel`.
    const raw = clamp01(progress);
    const inSecondHalf = raw >= 0.5;
    const blackAlpha = inSecondHalf
      ? 1 - easeTransitionProgress((raw - 0.5) * 2, feel)
      : easeTransitionProgress(raw * 2, feel);
    return {
      eased,
      prevX: 0,
      nextX: 0,
      prevY: 0,
      nextY: 0,
      prevScale: 1,
      nextScale: 1,
      nextAlpha: inSecondHalf ? 1 : 0,
      blackOverlayAlpha: clamp01(blackAlpha),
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
      prevY: 0,
      nextY: 0,
      prevScale: 1,
      nextScale: 1,
      nextAlpha: 1,
      blackOverlayAlpha: 0,
      nextClipWidth: null,
    };
  }
  if (kind === "slideUp") {
    // Desplazamiento vertical estilo Reels/Stories: la lámina actual sube y la siguiente entra desde abajo.
    const shiftY = Math.round(height * eased);
    return {
      eased,
      prevX: 0,
      nextX: 0,
      prevY: -shiftY,
      nextY: height - shiftY,
      prevScale: 1,
      nextScale: 1,
      nextAlpha: 1,
      blackOverlayAlpha: 0,
      nextClipWidth: null,
    };
  }
  if (kind === "slideDown") {
    // Espejo vertical de `slideUp`: la lámina actual baja y la siguiente entra desde arriba.
    const shiftY = Math.round(height * eased);
    return {
      eased,
      prevX: 0,
      nextX: 0,
      prevY: shiftY,
      nextY: shiftY - height,
      prevScale: 1,
      nextScale: 1,
      nextAlpha: 1,
      blackOverlayAlpha: 0,
      nextClipWidth: null,
    };
  }
  if (kind === "zoom") {
    // Empuje cinematográfico suave: la saliente crece ligeramente (+6 %) mientras la entrante asienta desde 0.94 -> 1.0.
    return {
      eased,
      prevX: 0,
      nextX: 0,
      prevY: 0,
      nextY: 0,
      prevScale: 1 + eased * 0.06,
      nextScale: 0.94 + eased * 0.06,
      nextAlpha: eased,
      blackOverlayAlpha: 0,
      nextClipWidth: null,
    };
  }
  if (kind === "zoomOut") {
    // Espejo de `zoom`: la saliente se encoge ligeramente (-6 %) mientras la entrante asienta desde 1.06 -> 1.0.
    return {
      eased,
      prevX: 0,
      nextX: 0,
      prevY: 0,
      nextY: 0,
      prevScale: 1 - eased * 0.06,
      nextScale: 1.06 - eased * 0.06,
      nextAlpha: eased,
      blackOverlayAlpha: 0,
      nextClipWidth: null,
    };
  }
  // `wipe`: revela la lámina entrante con un barrido nítido de izquierda a derecha en orden de lectura.
  return {
    eased,
    prevX: 0,
    nextX: 0,
    prevY: 0,
    nextY: 0,
    prevScale: 1,
    nextScale: 1,
    nextAlpha: 1,
    blackOverlayAlpha: 0,
    nextClipWidth: Math.max(0, Math.min(width, width * eased)),
  };
}

/** Dibuja una imagen escalada respecto al centro del lienzo `width × height`. */
function drawCenteredScaled(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  width: number,
  height: number,
  scale: number,
): void {
  const drawW = width * scale;
  const drawH = height * scale;
  ctx.drawImage(image, (width - drawW) / 2, (height - drawH) / 2, drawW, drawH);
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
  const geo = computeTransitionGeometry(transition.kind, transition.progress, width, height, transition.feel);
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

    if (transition.kind === "fadeBlack") {
      targetCtx.drawImage(geo.nextAlpha >= 0.5 ? nextCanvas : prevCanvas, 0, 0, width, height);
      if (geo.blackOverlayAlpha > 0.001) {
        targetCtx.globalAlpha = geo.blackOverlayAlpha;
        targetCtx.fillStyle = "#000000";
        targetCtx.fillRect(0, 0, width, height);
      }
      return;
    }

    if (transition.kind === "push") {
      targetCtx.drawImage(prevCanvas, geo.prevX, 0, width, height);
      targetCtx.drawImage(nextCanvas, geo.nextX, 0, width, height);
      return;
    }

    if (transition.kind === "slideUp" || transition.kind === "slideDown") {
      targetCtx.drawImage(prevCanvas, 0, geo.prevY, width, height);
      targetCtx.drawImage(nextCanvas, 0, geo.nextY, width, height);
      return;
    }

    if (transition.kind === "zoom") {
      drawCenteredScaled(targetCtx, prevCanvas, width, height, geo.prevScale);
      if (geo.nextAlpha > 0.001) {
        targetCtx.globalAlpha = geo.nextAlpha;
        drawCenteredScaled(targetCtx, nextCanvas, width, height, geo.nextScale);
      }
      return;
    }

    if (transition.kind === "zoomOut") {
      // `nextScale` siempre cubre >= 100 % del lienzo (`1.06 -> 1.0`): pintarla detrás evita bordes blancos en láminas oscuras.
      drawCenteredScaled(targetCtx, nextCanvas, width, height, geo.nextScale);
      const prevAlpha = 1 - geo.nextAlpha;
      if (prevAlpha > 0.001) {
        targetCtx.globalAlpha = prevAlpha;
        drawCenteredScaled(targetCtx, prevCanvas, width, height, geo.prevScale);
      }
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
