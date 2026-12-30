import { useEffect, useState } from "react";
import { pptxAutoAdvanceLimits } from "./deckSourcePlan";
import type { PptxTransition } from "./exportPptx";
import type { SlidePptxTimingOverride } from "./slidePptxTiming";

export { resolveEffectiveSlidePptxTiming, type SlidePptxTimingOverride } from "./slidePptxTiming";

/**
 * Controles compactos por lámina para sobrescribir la transición y el avance automático
 * dentro de `ExportDeckDialog.tsx` cuando el formato elegido es PowerPoint (`.pptx`).
 */
export function ExportDeckSlideTiming({
  slideNumber,
  slideName,
  disabled,
  value,
  seriesTiming,
  onChange,
  maxSeconds = pptxAutoAdvanceLimits.max,
  placeholder = "Manual",
}: {
  slideNumber: number;
  slideName: string;
  disabled: boolean;
  value: SlidePptxTimingOverride | undefined;
  seriesTiming: { transition?: PptxTransition; autoAdvanceSeconds?: number } | undefined;
  onChange: (next: SlidePptxTimingOverride | undefined) => void;
  /** Tope superior de pausa por lámina en segundos (`300` en PPTX, `15` en video/GIF). */
  maxSeconds?: number;
  /** Texto orientativo cuando la lámina no fija pausa propia (`"Manual"` en PPTX, `"Automático"` en video/GIF). */
  placeholder?: string;
}) {
  const effectiveTransition = value?.transition ?? "";
  const hasExplicitSeconds = value !== undefined && "autoAdvanceSeconds" in value;
  const committedSeconds = hasExplicitSeconds
    ? (value.autoAdvanceSeconds === null ? "" : String(value.autoAdvanceSeconds))
    : (seriesTiming?.autoAdvanceSeconds !== undefined ? String(seriesTiming.autoAdvanceSeconds) : "");
  // Borrador local para permitir escribir decimales como "0.5" sin que se bloquee el "0" intermedio.
  const [secondsDraft, setSecondsDraft] = useState(committedSeconds);
  const transitionPlaceholder = seriesTiming?.transition ? `Serie (${seriesTiming.transition})` : "Serie";

  useEffect(() => {
    setSecondsDraft(committedSeconds);
  }, [committedSeconds]);

  return (
    <div className="export-deck-slide-timing">
      <select
        aria-label={`Transición de ${slideName || `lámina ${slideNumber}`}`}
        disabled={disabled}
        value={effectiveTransition}
        onChange={(event) => {
          const raw = event.target.value as "" | PptxTransition;
          const next: SlidePptxTimingOverride = { ...value };
          if (raw) next.transition = raw;
          else delete next.transition;
          onChange(Object.keys(next).length ? next : undefined);
        }}
      >
        <option value="">{transitionPlaceholder}</option>
        <option value="none">Ninguna</option>
        <option value="fade">Fundido</option>
        <option value="push">Empuje</option>
        <option value="wipe">Barrido</option>
        <option value="slideUp">Subir</option>
        <option value="slideDown">Bajar</option>
        <option value="zoom">Zoom</option>
        <option value="zoomOut">Alejar</option>
        <option value="fadeBlack">Fundido a negro</option>
      </select>
      <input
        type="number"
        aria-label={`Avance de ${slideName || `lámina ${slideNumber}`} en segundos`}
        disabled={disabled}
        min={pptxAutoAdvanceLimits.min}
        max={maxSeconds}
        step="0.5"
        placeholder={placeholder}
        value={secondsDraft}
        onChange={(event) => {
          const raw = event.target.value;
          setSecondsDraft(raw);
          const trimmed = raw.trim();
          const next: SlidePptxTimingOverride = { ...value };
          if (!trimmed) {
            next.autoAdvanceSeconds = null;
            onChange(next);
            return;
          }
          const parsed = Number(trimmed);
          if (!Number.isFinite(parsed) || parsed < pptxAutoAdvanceLimits.min || parsed > maxSeconds) {
            return;
          }
          next.autoAdvanceSeconds = parsed;
          onChange(next);
        }}
        onBlur={() => setSecondsDraft(committedSeconds)}
      />
    </div>
  );
}
