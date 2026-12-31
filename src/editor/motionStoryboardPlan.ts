import { summarizeDocumentMotion, type DocumentMotionSummary } from "./layerMotion";
import { resolveDocumentFeel, type DocumentMotion, type MotionFeel } from "./documentMotion";
import type { GroupMotion } from "./groupMotion";
import type { MotionLayerLike } from "./motionRules";

/**
 * Planificador puro de instantes clave para el storyboard rápido de animación (`vistaAnimacion: true`).
 *
 * No depende del navegador ni de Konva: calcula exactamente qué 4 instantes (en milisegundos)
 * muestran el recorrido completo de una lámina animada (inicio, desarrollo, cierre de entradas
 * y pausa/salida final) para revisarlo en segundos antes de exportar MP4, WebM o GIF.
 */

/** Punto de muestreo determinista dentro de un storyboard de animación. */
export type StoryboardSample = {
  /** Instante exacto en milisegundos que se pasa a `openAnimatedScene.renderAt(timeMs, totalDurationMs)`. */
  timeMs: number;
  /** Fracción normalizada `0..1` respecto a `totalDurationMs`, usada en la barra visual de progreso. */
  fraction: number;
  /** Etiqueta breve legible para la persona y la IA (p. ej. `0.3 s · Inicio`). */
  label: string;
};

/** Formatea un instante en milisegundos como segundos limpios (`0 s`, `0.8 s`, `4.2 s`). */
export function formatStoryboardSecond(timeMs: number): string {
  const sec = Math.max(0, timeMs) / 1000;
  return `${Number(sec.toFixed(1))} s`;
}

/**
 * Calcula la fracción temporal `0..1` dentro de la ventana de salida `exit` donde la curva
 * de aceleración alcanza visualmente ~50 % de salida (`easeExit(p) ≈ 0.5`), para que el 4.º
 * cuadro del storyboard muestre claramente las capas a mitad de salida y no casi intactas.
 */
function exitVisualMidpointProgress(feel: MotionFeel): number {
  // En `"agil"` la salida usa `easeInQuad` (`t^2 = 0.5 -> t ≈ 0.707`); en `"suave"`/`"elastico"` usa `easeInCubic` (`t^3 = 0.5 -> t ≈ 0.794`).
  return feel === "agil" ? Math.SQRT1_2 : Math.cbrt(0.5);
}

/**
 * Calcula los 4 instantes clave representativos de un documento animado a partir de su resumen
 * (`summarizeDocumentMotion`). Devuelve un arreglo vacío cuando el documento es estático.
 * Acepta opcionalmente `feel` para ubicar el cuadro de salida justo al ~50 % visual de su curva.
 */
export function planMotionStoryboardTimes(
  summary: Pick<DocumentMotionSummary, "totalDurationMs" | "entranceEndMs" | "holdMs" | "loopable">,
  feel: MotionFeel = "suave",
): StoryboardSample[] {
  const total = Math.round(summary.totalDurationMs);
  if (!(total > 0)) return [];

  // En clips cíclicos puros (solo `idle` o `ambientBackground`, sin entradas), reparte 4 fases uniformes del ciclo.
  if (summary.entranceEndMs <= 0) {
    const fractions = [0, 0.25, 0.5, 0.75] as const;
    const names = ["Ciclo 0 %", "Ciclo 25 %", "Ciclo 50 %", "Ciclo 75 %"] as const;
    return fractions.map((fraction, idx) => {
      const timeMs = Math.round(total * fraction);
      return {
        timeMs,
        fraction,
        label: `${formatStoryboardSecond(timeMs)} · ${names[idx]}`,
      };
    });
  }

  const entranceEnd = Math.min(total, Math.max(1, Math.round(summary.entranceEndMs)));
  // Detecta si la lámina incluye fase de salida `exit` al final (`total > entranceEnd + holdMs`).
  const exitSpanMs = Math.max(0, total - entranceEnd - Math.round(summary.holdMs));
  const hasExit = exitSpanMs >= 100;

  // 1. Arranque (~16 % de las entradas, mínimo 80 ms para ver capas iniciales en movimiento).
  const t1 = Math.min(entranceEnd, Math.max(80, Math.round(entranceEnd * 0.16)));
  // 2. Desarrollo (~52 % de las entradas: escalonamiento, revelados de texto y gráficas a medio camino).
  const t2 = Math.min(entranceEnd, Math.max(t1 + 40, Math.round(entranceEnd * 0.52)));
  // 3. Cierre de entradas (~92 % o justo al asentarse la coreografía).
  const t3 = Math.min(total, Math.max(t2 + 40, Math.round(entranceEnd * 0.94)));
  // 4. Si hay salida `exit`, muestra la despedida al ~50 % visual de la curva de salida; si no, el cierre real (incluye fin de cámara Ken Burns).
  const exitStart = total - exitSpanMs;
  const exitMidpoint = Math.round(exitStart + exitSpanMs * exitVisualMidpointProgress(feel));
  const t4 = hasExit
    ? Math.min(total - 1, Math.max(t3 + 40, exitMidpoint))
    : total;

  const points: Array<{ timeMs: number; tag: string }> = [
    { timeMs: t1, tag: "Inicio" },
    { timeMs: t2, tag: "Desarrollo" },
    { timeMs: t3, tag: "Asentado" },
    { timeMs: t4, tag: hasExit ? "Salida" : "Final" },
  ];

  return points.map(({ timeMs, tag }) => ({
    timeMs,
    fraction: Math.max(0, Math.min(1, timeMs / total)),
    label: `${formatStoryboardSecond(timeMs)} · ${tag}`,
  }));
}

/** Atajo directo desde un documento completo hacia sus muestras de storyboard y resumen. */
export function planDocumentMotionStoryboard(doc: {
  layers: readonly (MotionLayerLike & { id?: string })[];
  groups?: readonly { layerIds: readonly string[]; motion?: GroupMotion }[];
  motion?: DocumentMotion;
}): { summary: DocumentMotionSummary; samples: StoryboardSample[] } {
  const summary = summarizeDocumentMotion(doc);
  return { summary, samples: planMotionStoryboardTimes(summary, resolveDocumentFeel(doc.motion)) };
}
