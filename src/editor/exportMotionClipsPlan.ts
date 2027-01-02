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

/**
 * Planificador puro y nombres de archivo para exportar una serie como «un clip por lámina»
 * (`01-<slug>.mp4` .. `09-<slug>.mp4`), sin depender del DOM, Konva ni del navegador.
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
