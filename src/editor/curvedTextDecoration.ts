import { resolveWordUnderlineColor } from "./wordTextDecoration";
import type { WordUnderlineStyle } from "./wordStyles";

/**
 * Geometría pura para trazar subrayados (`solid`, `wavy`, `marker`) y tachados (`strike`)
 * siguiendo el arco exacto de las capas de texto curvo (`textCurve`) y sello circular (`textRing`).
 *
 * Comparte la misma fusión de palabras contiguas que `wordTextDecoration.ts` para que el trazo
 * sea continuo entre palabras consecutivas con el mismo estilo y color.
 */

/** Datos mínimos de una palabra curva dispuesta por `curvedTextLayout` o `textRingLayout`. */
export type CurvedDecoratedWord = {
  startPhi: number;
  endPhi: number;
  fontSize: number;
  ink: string;
  centerX: number;
  centerY: number;
  baselineRadius: number;
  inverted?: boolean;
  underline?: WordUnderlineStyle;
  underlineColor?: string;
  strike?: boolean;
};

/** Arco continuo de subrayado o tachado listo para dibujarse en `CurvedTextArtwork`. */
export type CurvedDecorationArc = {
  kind: "marker" | "solid" | "wavy" | "strike";
  color: string;
  cx: number;
  cy: number;
  radius: number;
  startPhi: number;
  endPhi: number;
  thickness: number;
  amplitude: number;
  wavelength: number;
};

/** Convierte un ángulo del arco (`phi = 0` al centro) al ángulo estándar de Canvas 2D. */
function arcCanvasAngle(phi: number, upward: boolean): number {
  return upward ? phi - Math.PI / 2 : Math.PI / 2 - phi;
}

/**
 * Calcula el signo radial desde la línea base hacia *abajo* de la letra (subrayado):
 * - Bóveda superior (`upward = true`, no invertida): hacia el centro (`-1`).
 * - Sonrisa (`upward = false`) o mitad inferior derecha de `textRingUprightBottom` (`inverted = true`): hacia afuera (`+1`).
 */
export function curvedUnderlineRadialSign(upward: boolean, inverted = false): -1 | 1 {
  return upward && !inverted ? -1 : 1;
}

/**
 * Calcula los arcos continuos de subrayado (`marker`, `solid`, `wavy`) y tachado (`strike`)
 * para un renglón curvo, fusionando palabras contiguas con el mismo estilo, color y orientación.
 */
export function curvedWordDecorationArcs(
  words: readonly CurvedDecoratedWord[],
  upward: boolean,
): CurvedDecorationArc[] {
  const arcs: CurvedDecorationArc[] = [];

  /** Agrupa corridas consecutivas de un mismo tipo de decoración (`underline` o `strike`). */
  function pushRuns(mode: "underline" | "strike") {
    let active: {
      kind: CurvedDecorationArc["kind"];
      color: string;
      cx: number;
      cy: number;
      startPhi: number;
      endPhi: number;
      baselineRadius: number;
      inverted: boolean;
      fontSize: number;
      count: number;
    } | null = null;

    /** Cierra el tramo activo y calcula el radio y grosor exactos en píxeles de arco. */
    function flush() {
      if (!active) return;
      const spanPhi = active.endPhi - active.startPhi;
      if (spanPhi <= 0) {
        active = null;
        return;
      }
      const size = active.fontSize;
      const baseR = active.baselineRadius / active.count;
      const belowSign = curvedUnderlineRadialSign(upward, active.inverted);
      if (active.kind === "marker") {
        // El marcador se dibuja detrás de las letras cerca de la parte baja de la línea base.
        const thickness = Math.max(4, size * 0.28);
        const radius = Math.max(2, baseR - belowSign * size * 0.14);
        const padPhi = (size * 0.06) / radius;
        arcs.push({
          kind: "marker",
          color: active.color,
          cx: active.cx,
          cy: active.cy,
          radius,
          startPhi: active.startPhi - padPhi,
          endPhi: active.endPhi + padPhi,
          thickness,
          amplitude: 0,
          wavelength: 0,
        });
      } else if (active.kind === "wavy") {
        arcs.push({
          kind: "wavy",
          color: active.color,
          cx: active.cx,
          cy: active.cy,
          radius: Math.max(2, baseR + belowSign * size * 0.19),
          startPhi: active.startPhi,
          endPhi: active.endPhi,
          thickness: Math.max(1.5, size * 0.06),
          amplitude: Math.max(1.6, size * 0.045),
          wavelength: Math.max(9, size * 0.3),
        });
      } else if (active.kind === "solid") {
        arcs.push({
          kind: "solid",
          color: active.color,
          cx: active.cx,
          cy: active.cy,
          radius: Math.max(2, baseR + belowSign * size * 0.17),
          startPhi: active.startPhi,
          endPhi: active.endPhi,
          thickness: Math.max(1.5, size * 0.068),
          amplitude: 0,
          wavelength: 0,
        });
      } else {
        const radius = Math.max(2, baseR - belowSign * size * 0.28);
        const padPhi = (size * 0.03) / radius;
        arcs.push({
          kind: "strike",
          color: active.color,
          cx: active.cx,
          cy: active.cy,
          radius,
          startPhi: active.startPhi - padPhi,
          endPhi: active.endPhi + padPhi,
          thickness: Math.max(1.5, size * 0.068),
          amplitude: 0,
          wavelength: 0,
        });
      }
      active = null;
    }

    for (const word of words) {
      const kind: CurvedDecorationArc["kind"] | null = mode === "underline"
        ? (word.underline ?? null)
        : (word.strike ? "strike" : null);
      if (!kind) {
        flush();
        continue;
      }
      const inverted = Boolean(word.inverted);
      const effectiveColor = mode === "underline"
        ? resolveWordUnderlineColor(kind as WordUnderlineStyle, word.ink, word.underlineColor)
        : word.ink;
      if (
        active
        && active.kind === kind
        && active.inverted === inverted
        && active.color.toLowerCase() === effectiveColor.toLowerCase()
      ) {
        active.endPhi = Math.max(active.endPhi, word.endPhi);
        active.fontSize = Math.max(active.fontSize, word.fontSize);
        active.baselineRadius += word.baselineRadius;
        active.count += 1;
      } else {
        flush();
        active = {
          kind,
          color: effectiveColor,
          cx: word.centerX,
          cy: word.centerY,
          startPhi: word.startPhi,
          endPhi: word.endPhi,
          baselineRadius: word.baselineRadius,
          inverted,
          fontSize: word.fontSize,
          count: 1,
        };
      }
    }
    flush();
  }

  pushRuns("underline");
  pushRuns("strike");
  return arcs;
}

/** Genera los vértices `(x, y)` de una onda sinusoidal curva siguiendo el arco de un subrayado `wavy`. */
export function curvedWavyArcPoints(
  arc: CurvedDecorationArc,
  upward: boolean,
): Array<{ x: number; y: number }> {
  const start = arcCanvasAngle(arc.startPhi, upward);
  const end = arcCanvasAngle(arc.endPhi, upward);
  const sweep = end - start;
  const arcLength = Math.max(1, Math.abs(sweep) * arc.radius);
  const steps = Math.max(12, Math.ceil((arcLength / Math.max(4, arc.wavelength)) * 10));
  const points: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const angle = start + sweep * t;
    const distance = arcLength * t;
    const r = Math.max(1, arc.radius + Math.sin((distance / arc.wavelength) * Math.PI * 2) * arc.amplitude);
    points.push({
      x: arc.cx + Math.cos(angle) * r,
      y: arc.cy + Math.sin(angle) * r,
    });
  }
  return points;
}
