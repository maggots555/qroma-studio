/**
 * Plan de estado puro para el reproductor de vista previa de animaciones en el lienzo.
 *
 * Se mantiene separado de `layerMotion.ts` (siguiendo la convención de `startupPlan.ts`,
 * `seriesPlan.ts` y `selectionStackPlan.ts`) para conservar módulos pequeños y probables
 * de forma aislada en `tests/unit/planes.test.ts`.
 */

/** Estado del reproductor de vista previa en el lienzo del editor. */
export type MotionPlaybackState = {
  /** `idle` muestra el lienzo editable en reposo (`motionTimeMs = undefined`). */
  status: "idle" | "playing" | "paused";
  /** Posición actual de la cabeza lectora en milisegundos cuando no está en `idle`. */
  timeMs: number;
};

/** Acciones soportadas por el plan de estado del reproductor de animación. */
export type MotionPlaybackAction =
  | { type: "play" }
  | { type: "pause" }
  | { type: "stop" }
  | { type: "seek"; timeMs: number }
  | { type: "tick"; timeMs: number }
  | { type: "documentEdited" }
  | { type: "documentChanged" };

/**
 * Calcula el siguiente estado del reproductor a partir de la acción recibida.
 * Garantiza que cualquier edición o cambio de documento regrese el lienzo al estado
 * estático editable (`idle`), evitando que la persona mueva una capa desplazada por una entrada.
 */
export function planMotionPlayback(
  current: MotionPlaybackState,
  action: MotionPlaybackAction,
  totalDurationMs: number,
): MotionPlaybackState {
  if (totalDurationMs <= 0) return { status: "idle", timeMs: 0 };

  switch (action.type) {
    case "play": {
      // Si estaba en reposo o ya llegó al final del clip, reinicia desde 0 ms.
      const restart = current.status === "idle" || current.timeMs >= totalDurationMs;
      return { status: "playing", timeMs: restart ? 0 : current.timeMs };
    }
    case "pause":
      if (current.status === "idle") return current;
      return { status: "paused", timeMs: Math.max(0, Math.min(totalDurationMs, current.timeMs)) };
    case "stop":
    case "documentEdited":
    case "documentChanged":
      return { status: "idle", timeMs: 0 };
    case "seek": {
      const clamped = Math.max(0, Math.min(totalDurationMs, Math.round(action.timeMs)));
      return { status: "paused", timeMs: clamped };
    }
    case "tick": {
      if (current.status !== "playing") return current;
      if (action.timeMs >= totalDurationMs) {
        return { status: "paused", timeMs: totalDurationMs };
      }
      return { status: "playing", timeMs: Math.max(0, action.timeMs) };
    }
  }
}

/**
 * Devuelve el instante `motionTimeMs` que debe recibir `Scene`:
 * `undefined` en modo `idle` para mantener la edición y las medidas intactas.
 */
export function playbackSceneTimeMs(state: MotionPlaybackState): number | undefined {
  return state.status === "idle" ? undefined : state.timeMs;
}
