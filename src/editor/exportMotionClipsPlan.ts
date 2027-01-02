import { applyExportSpeedMultiplier } from "./documentMotion";
import {
  motionExportFileName,
  motionExportFormatMeta,
  planMotionExportTimeline,
  type MotionExportFormat,
  type MotionExportPlan,
  type MotionExportPlanOptions,
} from "./exportMotion";
import type { TemplateDocument } from "./model";
import { resolveSeriesMotionDelivery, type SeriesMotionDeliveryMode } from "./motionDeliveryMode";

export { resolveSeriesMotionDelivery, type SeriesMotionDeliveryMode };

/**
 * Planificador puro y nombres de archivo para exportar una serie como «un clip por lámina»
 * (`01-<slug>.mp4` .. `09-<slug>.mp4`) o en modo dual «video completo y clips» en una sola pasada,
 * sin depender del DOM, Konva ni del navegador.
 */

/** Construye el nombre de archivo ASCII numerado para el clip individual de una lámina. */
export function slideClipFileName(
  slideIndex: number,
  totalSlides: number,
  slideName: string,
  format: MotionExportFormat,
): string {
  const digits = Math.max(2, String(Math.max(1, totalSlides)).length);
  const prefix = String(slideIndex + 1).padStart(digits, "0");
  // Evita duplicar el prefijo numérico si el nombre de la lámina ya comienza con "01 " o "01-".
  const stripped = slideName.trim().replace(/^\d{1,3}[\s._-]+/, "");
  const cleanFile = motionExportFileName(stripped || slideName || `lamina-${prefix}`, format);
  return `${prefix}-${cleanFile}`;
}

/** Construye el nombre del archivo ZIP que agrupa todos los clips individuales en el navegador. */
export function seriesClipsZipFileName(title: string, format: MotionExportFormat): string {
  const ext = motionExportFormatMeta[format].extension;
  const base = motionExportFileName(title || "serie", format).replace(new RegExp(`\\.${ext}$`), "");
  return `${base}-clips-${ext}.zip`;
}

/** Construye el nombre del archivo ZIP que agrupa el video completo junto con los clips individuales. */
export function seriesBothZipFileName(title: string, format: MotionExportFormat): string {
  const ext = motionExportFormatMeta[format].extension;
  const base = motionExportFileName(title || "serie", format).replace(new RegExp(`\\.${ext}$`), "");
  return `${base}-video-y-clips-${ext}.zip`;
}

/**
 * Indica si los cuadros rasterizados en Konva para el video completo (`fullPlan`) pueden reutilizarse
 * 1:1 para el clip individual de esa misma lámina (`clipPlan`) sin un segundo `renderAt`.
 *
 * Devuelve `false` cuando la lámina usa `progressSync: "series"` (donde la barra difiere entre el
 * video completo y el clip aislado), cuando cambia la resolución de salida o cuando el muestreo
 * temporal difiere (por ejemplo un bucle `idle` puro que recorta el último cuadro en modo aislado).
 */
export function canShareRenderedSlideFrames(
  doc: TemplateDocument,
  slideIndex: number,
  fullPlan: MotionExportPlan,
  clipPlan: MotionExportPlan,
): boolean {
  if (fullPlan.width !== clipPlan.width || fullPlan.height !== clipPlan.height) return false;
  // Si alguna barra de progreso visible depende del avance global de la serie, el clip aislado necesita su propio cuadro.
  const usesSeriesProgress = doc.layers.some(
    (layer) => layer.visible && layer.kind === "graphic" && !layer.assetId
      && layer.style === "progressBar" && layer.motion?.progressSync === "series",
  );
  if (usesSeriesProgress) return false;
  const fullSlideFrames = fullPlan.frames.filter((frame) => frame.slideIndex === slideIndex);
  if (fullSlideFrames.length !== clipPlan.frames.length) return false;
  for (let i = 0; i < fullSlideFrames.length; i += 1) {
    if (Math.abs(fullSlideFrames[i].slideTimeMs - clipPlan.frames[i].slideTimeMs) > 0.01) return false;
    if (Math.abs(fullSlideFrames[i].slideDurationMs - clipPlan.frames[i].slideDurationMs) > 0.01) return false;
  }
  return true;
}

/** Plan combinado cuando se exportan en una sola pasada tanto el video completo como los clips por lámina. */
export type BothMotionSummary = {
  fullPlan: MotionExportPlan;
  perSlideSummary: PerSlideMotionSummary;
};

/**
 * Planifica en una sola llamada el video completo (con transiciones) y todos los clips individuales
 * para validar límites de cuadros y estimar duración/peso en modo `"both"` (`porLamina: "ambos"`).
 */
export function planBothMotionSummary(
  docs: readonly TemplateDocument[],
  options: MotionExportPlanOptions,
): BothMotionSummary {
  const fullPlan = planMotionExportTimeline(docs, options);
  const perSlideSummary = planPerSlideMotionSummary(docs, options);
  return { fullPlan, perSlideSummary };
}

/** Resumen combinado de planificación al exportar una serie en modo «un clip por lámina». */
export type PerSlideMotionSummary = {
  clipPlans: MotionExportPlan[];
  width: number;
  height: number;
  totalDurationMs: number;
  totalFrames: number;
  clipCount: number;
};

/**
 * Planifica de forma pura cada lámina por separado (sin transiciones entre láminas) para mostrar
 * en el diálogo del navegador duración acumulada, cuadros totales y detectar errores por lámina.
 */
export function planPerSlideMotionSummary(
  docs: readonly TemplateDocument[],
  options: Pick<MotionExportPlanOptions, "format" | "fps" | "maxDimension" | "autoAdvanceSeconds" | "slideOverrides" | "speedMultiplier">,
): PerSlideMotionSummary {
  if (!docs.length) throw Error("Elige al menos una lámina para exportar clips individuales.");
  const effectiveDocs = options.speedMultiplier !== undefined
    ? docs.map((doc) => applyExportSpeedMultiplier(doc, options.speedMultiplier))
    : docs;

  const clipPlans = effectiveDocs.map((doc) =>
    planMotionExportTimeline([doc], {
      format: options.format,
      fps: options.fps,
      maxDimension: options.maxDimension,
      transition: "none",
      autoAdvanceSeconds: options.autoAdvanceSeconds,
      slideOverrides: options.slideOverrides,
      // En series de 2+ láminas, permite que una portada o lámina estática también genere su clip con `staticSlideHoldMs`.
      allowStaticSingle: effectiveDocs.length > 1,
    }),
  );

  return {
    clipPlans,
    width: clipPlans[0].width,
    height: clipPlans[0].height,
    totalDurationMs: clipPlans.reduce((sum, plan) => sum + plan.totalDurationMs, 0),
    totalFrames: clipPlans.reduce((sum, plan) => sum + plan.frames.length, 0),
    clipCount: clipPlans.length,
  };
}

/** Construye un plan equivalente con la duración y cuadros acumulados de todos los clips para estimar peso. */
export function combinedPerSlideWeightPlan(
  firstPlan: MotionExportPlan,
  summary: PerSlideMotionSummary,
): MotionExportPlan {
  return {
    ...firstPlan,
    totalDurationMs: summary.totalDurationMs,
    frames: Array.from({ length: summary.totalFrames }, () => firstPlan.frames[0]!),
  };
}

/** Devuelve la etiqueta del botón principal de descarga según el formato y el modo de entrega en serie. */
export function motionDeliveryActionLabel(
  isSeriesScope: boolean,
  delivery: SeriesMotionDeliveryMode,
  formatLabel: string,
  busy: boolean,
): string {
  if (busy) {
    return `Generando ${isSeriesScope && delivery !== "single" ? "ZIP" : formatLabel}…`;
  }
  if (isSeriesScope && delivery === "both") return `Descargar video y clips ${formatLabel} (.zip)`;
  if (isSeriesScope && delivery === "perSlide") return `Descargar clips ${formatLabel} (.zip)`;
  return `Descargar ${formatLabel}`;
}
