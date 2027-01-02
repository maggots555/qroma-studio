import {
  applyRecipeDocumentMotion,
  clampMotionHoldSeconds,
  motionHoldLimits,
  recipeDocumentMotionSchema,
  resolveDocumentHoldMs,
  type MotionReadingPace,
  type RecipeDocumentMotion,
} from "./documentMotion";
import { summarizeDocumentMotion } from "./layerMotion";
import type { LayerData, TemplateDocument } from "./model";
import { isFrameProgressBar } from "./motionChoreographyRoles";
import { acceptsDataReveal } from "./motionRules";

export { recipeDocumentMotionSchema };

/**
 * Estimador puro de ritmo de lectura en pantalla para láminas animadas.
 *
 * Calcula cuántas palabras visibles y cuántas gráficas/tablas debe asimilar la persona
 * para sugerir una pausa final (`doc.motion.holdSeconds`) cómoda dentro del rango v1 (`0.5..20 s`)
 * —en modo `"normal"` (editorial), `"pausado"` (educativo, hasta `12 s`) o `"presentacion"`
 * (exposición/narrado en MP4, `10..20 s`)— y emitir el aviso informativo `MOTION_HOLD_TIGHT`.
 */

// Contadores breves de página tipo "01 / 12" que no requieren tiempo de lectura.
const pageCounterPattern = /^\d{1,2}\s*\/\s*\d{1,2}$/;

// Estilos de datos densos que exigen un poco más de exploración visual que una gráfica simple.
const denseDataStyles = new Set([
  "table",
  "timeline",
  "multiLine",
  "stackedBar",
  "groupedBar",
  "waffleChart",
  "pictogramChart",
]);

/** Ritmo de lectura visual escaneada en pantalla (palabras/min) usado como base editorial. */
export const screenReadingWordsPerMinute = 240;

/** Resumen calculado de densidad textual/visual y pausa recomendada para una lámina. */
export type SlideReadingPace = {
  /** Palabras visibles reales en textos, distintivos, tablas e hitos de timeline. */
  visibleWords: number;
  /** Cantidad de gráficas, tablas o infografías visibles (excluyendo barras de progreso de marco). */
  dataLayers: number;
  /** Subconjunto de `dataLayers` con alta densidad visual (tablas, timelines, series múltiples). */
  denseDataLayers: number;
  /** Pausa final recomendada en segundos (`1.2..20.0`, redondeada a décimas). */
  recommendedHoldSeconds: number;
};

/** Cuenta palabras reales dentro de un fragmento de texto ignorando espacios repetidos. */
function countWords(text: string | undefined): number {
  if (!text) return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/u).filter(Boolean).length;
}

/** Redondea a décimas de segundo para mostrar valores limpios en el Inspector y en avisos. */
function roundToTenth(seconds: number): number {
  return Math.round(seconds * 10) / 10;
}

/**
 * Cuenta las palabras visibles que el espectador lee en una lámina:
 * textos, distintivos, celdas de `tableData` e hitos de `timelineItems`.
 * Omite capas ocultas, fondos, marcas de agua tenues (`opacity < 0.2`), contadores `01 / 12`
 * y pies legales diminutos (`fontSize < 14`).
 */
export function countVisibleSlideWords(layers: readonly LayerData[]): number {
  let words = 0;
  for (const item of layers) {
    if (item.visible === false || item.kind === "background") continue;
    if ((item.opacity ?? 1) < 0.2) continue;

    if (item.kind === "text" || item.kind === "badge") {
      const trimmed = item.text.trim();
      if (!trimmed || pageCounterPattern.test(trimmed)) continue;
      if (item.kind === "text" && item.fontSize < 14) continue;
      words += countWords(trimmed);
      continue;
    }

    if (item.kind === "graphic" && item.style === "table" && item.design?.tableData) {
      const { headers, rows } = item.design.tableData;
      for (const header of headers) words += countWords(header);
      for (const row of rows) {
        for (const cell of row) words += countWords(cell);
      }
      continue;
    }

    if (item.kind === "graphic" && item.style === "timeline" && item.design?.timelineItems) {
      for (const entry of item.design.timelineItems) {
        words += countWords(entry.date) + countWords(entry.title) + countWords(entry.detail);
      }
    }
  }
  return words;
}

/** Cuenta gráficas, tablas e infografías visibles que aportan carga visual de lectura. */
export function countVisualDataLayers(
  layers: readonly LayerData[],
  canvasWidth = 1080,
): { dataLayers: number; denseDataLayers: number } {
  let dataLayers = 0;
  let denseDataLayers = 0;
  for (const item of layers) {
    if (item.visible === false || !acceptsDataReveal(item)) continue;
    if (isFrameProgressBar(item, canvasWidth)) continue;
    dataLayers += 1;
    if (denseDataStyles.has(item.style)) denseDataLayers += 1;
  }
  return { dataLayers, denseDataLayers };
}

/**
 * Estima la pausa final ideal (`holdSeconds`, de `1.2` a `20.0 s`) a partir de las palabras
 * visibles y gráficas de la lámina, siempre dentro del contrato v1 (`motionHoldLimits`).
 *
 * - `"normal"` (defecto): ritmo editorial ágil para redes y carruseles rápidos.
 * - `"pausado"`: lectura tranquila para carruseles educativos densos (acotado a `12 s`).
 * - `"presentacion"`: exposición o narración en video MP4 (`8.5..20 s`, mínimo `10 s` con contenido).
 */
export function estimateSlideReadingPace(
  doc: Pick<TemplateDocument, "layers"> & { width?: number },
  paceMode: MotionReadingPace = "normal",
): SlideReadingPace {
  const visibleWords = countVisibleSlideWords(doc.layers);
  const { dataLayers, denseDataLayers } = countVisualDataLayers(doc.layers, doc.width ?? 1080);

  if (visibleWords === 0 && dataLayers === 0) {
    const emptyHold = paceMode === "presentacion"
      ? 8.5
      : paceMode === "pausado"
        ? 2.6
        : motionHoldLimits.defaultSeconds;
    return {
      visibleWords: 0,
      dataLayers: 0,
      denseDataLayers: 0,
      recommendedHoldSeconds: emptyHold,
    };
  }

  // Pondera al 20 % el tiempo de lectura pura en modo editorial y amplía progresivamente en pausado/presentación.
  const baseReading = ((visibleWords / screenReadingWordsPerMinute) * 60) * 0.2;
  const baseVisual = denseDataLayers * 0.85 + (dataLayers - denseDataLayers) * 0.5;
  const hasSubstantialContent = visibleWords >= 15 || dataLayers >= 1;

  let rawSeconds: number;
  let modeCeiling: number = motionHoldLimits.max;
  if (paceMode === "presentacion") {
    const minFloor = hasSubstantialContent ? 10.0 : 8.5;
    rawSeconds = Math.max(minFloor, 8.0 + baseReading * 2.1 + baseVisual * 1.8);
  } else if (paceMode === "pausado") {
    const minFloor = hasSubstantialContent ? 3.2 : 2.6;
    rawSeconds = Math.max(minFloor, 1.8 + baseReading * 1.5 + baseVisual * 1.4);
    modeCeiling = 12;
  } else {
    const minFloor = hasSubstantialContent ? 1.8 : 1.5;
    rawSeconds = Math.max(minFloor, 1.2 + baseReading + baseVisual);
  }

  const recommendedHoldSeconds = clampMotionHoldSeconds(
    Math.min(modeCeiling, Math.max(1.2, roundToTenth(rawSeconds))),
  );

  return {
    visibleWords,
    dataLayers,
    denseDataLayers,
    recommendedHoldSeconds,
  };
}

/**
 * Evalúa si una lámina animada tiene una pausa final (`holdSeconds`) demasiado corta para
 * la cantidad de texto o gráficas visibles y devuelve un aviso informativo `MOTION_HOLD_TIGHT`.
 */
export function readingHoldWarning(
  doc: Pick<TemplateDocument, "layers" | "groups" | "motion" | "series"> & { width?: number },
): {
  code: "MOTION_HOLD_TIGHT";
  severity: "info";
  visibleWords: number;
  recommendedHoldSeconds: number;
  message: string;
} | undefined {
  const summary = summarizeDocumentMotion(doc);
  if (summary.animatedLayers === 0 && (summary.animatedGroups ?? 0) === 0) return undefined;

  const pace = estimateSlideReadingPace(doc);
  if (pace.visibleWords < 18 && pace.dataLayers === 0) return undefined;

  const currentHoldSeconds = roundToTenth(resolveDocumentHoldMs(doc.motion) / 1000);
  // Si la lámina fija un avance automático más amplio que la duración recomendada, ya hay margen de lectura.
  const explicitAdvanceMs = doc.series?.autoAdvanceSeconds ? doc.series.autoAdvanceSeconds * 1000 : 0;
  const desiredTotalMs = summary.entranceEndMs + pace.recommendedHoldSeconds * 1000;
  if (explicitAdvanceMs >= desiredTotalMs - 300) return undefined;

  if (pace.recommendedHoldSeconds - currentHoldSeconds < 0.8) return undefined;

  const dataDetail = pace.dataLayers > 0
    ? ` y ${pace.dataLayers} ${pace.dataLayers === 1 ? "gráfica/tabla" : "gráficas/tablas"}`
    : "";
  return {
    code: "MOTION_HOLD_TIGHT",
    severity: "info",
    visibleWords: pace.visibleWords,
    recommendedHoldSeconds: pace.recommendedHoldSeconds,
    message: `Pausa final corta (${currentHoldSeconds} s) para ~${pace.visibleWords} palabras visibles${dataDetail}. Sugerencia: motion.holdSeconds: ${pace.recommendedHoldSeconds} (o autoHold: true).`,
  };
}

/**
 * Aplica el bloque `motion` de una receta o serie al documento final ya compuesto,
 * resolviendo `autoHold: true` o `holdPace` con `estimateSlideReadingPace(doc, pace)`
 * para guardar siempre un número `holdSeconds` limpio en el contrato v1.
 */
export function finalizeRecipeDocumentMotion(
  doc: Pick<TemplateDocument, "layers" | "motion" | "width">,
  motion: RecipeDocumentMotion | null | undefined,
): void {
  applyRecipeDocumentMotion(doc, motion, (pace) => estimateSlideReadingPace(doc, pace).recommendedHoldSeconds);
}
