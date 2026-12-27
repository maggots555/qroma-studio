import type { PptxTransition } from "./exportPptx";

/** Sobrescritura opcional de transición y avance automático por lámina dentro del diálogo de exportación PPTX. */
export type SlidePptxTimingOverride = {
  transition?: PptxTransition;
  /** `null` fuerza modo manual incluso si la serie o el diálogo tienen un avance global. */
  autoAdvanceSeconds?: number | null;
};

/**
 * Resuelve la transición y duración efectivas de una lámina al exportar `.pptx`.
 * Prioridad: override explícito en el diálogo > metadato guardado en `doc.series` > valor global del diálogo.
 */
export function resolveEffectiveSlidePptxTiming(
  override: SlidePptxTimingOverride | undefined,
  seriesTiming: { transition?: PptxTransition; autoAdvanceSeconds?: number } | undefined,
  defaults: { transition: PptxTransition; autoAdvanceSeconds?: number },
): { transition: PptxTransition; autoAdvanceSeconds?: number } {
  const transition = override?.transition ?? seriesTiming?.transition ?? defaults.transition;
  const autoAdvanceSeconds = override && "autoAdvanceSeconds" in override
    ? (override.autoAdvanceSeconds ?? undefined)
    : (seriesTiming?.autoAdvanceSeconds ?? defaults.autoAdvanceSeconds);
  return { transition, autoAdvanceSeconds };
}
