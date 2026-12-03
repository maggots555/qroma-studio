import type { PointerEvent as ReactPointerEvent } from "react";
import { z } from "zod";

// El borde del chat y el tirador del campo usan estos topes y el mismo paso de teclado, en píxeles.
export const chatWidthLimits = { min: 260, max: 480, start: 280 };
export const composerHeightLimits = { min: 88, max: 220, start: 110 };
export const chatSizeStep = 16;

/** Mantiene una medida en píxeles dentro del mínimo y el máximo de su tirador. */
export function clampSize(value: number, limits: { min: number; max: number }) {
  return Math.min(limits.max, Math.max(limits.min, value));
}

/**
 * Alto del cuadro, en píxeles, para que se vea lo ya escrito.
 * `content` es el alto del texto. `chrome` es el borde, el relleno, el hueco y la Q.
 * Si el texto es corto, se respeta el alto que la persona dejó con el tirador.
 */
export function fittedComposerHeight(content: number, chrome: number, floor: number) {
  // El texto pide espacio de más. Un píxel extra evita que el último renglón quede cortado.
  // El tirador impide que un encargo corto encoja el cuadro.
  return clampSize(Math.max(floor, Math.ceil(content + chrome) + 1), composerHeightLimits);
}

/**
 * Sigue el arrastre del tirador desde su medida inicial en píxeles.
 * El eje indica qué coordenada leer y el signo permite agrandar hacia arriba o hacia la izquierda.
 */
export function trackSize(
  event: ReactPointerEvent<HTMLElement>,
  axis: "x" | "y",
  start: number,
  sign: number,
  limits: { min: number; max: number },
  apply: (next: number) => void,
) {
  const origin = axis === "x" ? event.clientX : event.clientY;
  const handle = event.currentTarget;
  // Captura el puntero para seguir ajustando aunque salga del tirador.
  handle.setPointerCapture(event.pointerId);
  /** Traduce el movimiento del puntero al tamaño nuevo y lo recorta a los límites. */
  function move(next: PointerEvent) {
    const delta = (axis === "x" ? next.clientX : next.clientY) - origin;
    apply(clampSize(start + sign * delta, limits));
  }
  /** Limpia los escuchadores al terminar o cancelar el arrastre. */
  function end() {
    handle.removeEventListener("pointermove", move);
    handle.removeEventListener("pointerup", end);
    handle.removeEventListener("pointercancel", end);
  }
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
}

const key = "qroma-chat-layout";
const layoutSchema = z.object({
  width: z.number(),
  height: z.number(),
});

export type ChatLayout = { width: number; height: number };

/** Recorta un tamaño a su rango. Si el número no sirve, devuelve el valor de inicio. */
function clampToLimits(value: number, limits: { min: number; max: number; start: number }) {
  // Una preferencia inválida vuelve al tamaño inicial. Las válidas se ajustan a los topes actuales.
  return Number.isFinite(value) ? clampSize(value, limits) : limits.start;
}

/** Tamaño de inicio, usado cuando el navegador no tiene una preferencia válida. */
function defaultLayout(): ChatLayout {
  return { width: chatWidthLimits.start, height: composerHeightLimits.start };
}

/** Recupera el ancho del chat y el alto del campo guardados en este navegador. */
export function readChatLayout(): ChatLayout {
  try {
    const saved = layoutSchema.safeParse(JSON.parse(localStorage.getItem(key) ?? "null"));
    if (!saved.success) return defaultLayout();
    return {
      width: clampToLimits(saved.data.width, chatWidthLimits),
      height: clampToLimits(saved.data.height, composerHeightLimits),
    };
  } catch {
    return defaultLayout();
  }
}

/** Guarda el tamaño elegido y devuelve si el navegador dejó escribirlo. */
export function saveChatLayout(layout: ChatLayout) {
  try {
    localStorage.setItem(key, JSON.stringify({
      width: clampToLimits(layout.width, chatWidthLimits),
      height: clampToLimits(layout.height, composerHeightLimits),
    }));
    return true;
  } catch {
    return false;
  }
}
