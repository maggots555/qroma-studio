import { useMemo } from "react";
import { Shape } from "react-konva";
import type { MotionTextReveal } from "./motionRules";
import type { LayerData } from "./model";
import { projectWordTextCountUp } from "./wordTextCountUp";
import {
  decorationRevealFraction,
  lineRevealState,
  maskUpLineState,
  typewriterCharCount,
  wordRevealState,
} from "./wordTextReveal";
import { defaultTextShadowColor, textEffects, wordShadowCanvasColor } from "./textEffects";
import { paintExtrusionLayer, textEffectsWithoutShadow, textExtrusionPlan } from "./textExtrusion";
import { createCanvasTextGradient, hasTextGradient, textGradientBox } from "./textGradient";
import { textHighlightProps, wordHighlightPills } from "./textHighlight";
import { isTextHollow } from "./textHollow";
import { TextHighlightPills } from "./TextHighlightPills";
import { wavyUnderlinePoints, wordStrikeSegments, wordUnderlineSegments } from "./wordTextDecoration";
import { layoutWordText } from "./wordTextLayout";
import { canvasFontSpec } from "./typography";

// El campo de doble clic y el MCP localizan el texto compuesto con el mismo nodo.
export const wordTextNodeName = "layer-word-text";

/** Configuración activa de tipografía cinética (`textReveal`) entregada por `Scene`. */
export type WordTextRevealProp = {
  mode: MotionTextReveal;
  progress: number;
};

/** Dibuja todas las palabras dentro de una sola capa, con las posiciones que calcula Qroma. */
export function WordTextArtwork({
  item,
  fontsReady,
  countUp = 1,
  textReveal,
}: {
  item: LayerData;
  fontsReady: boolean;
  countUp?: number;
  textReveal?: WordTextRevealProp;
}) {
  // Espera las fuentes de Qroma para evitar que el navegador mida con otra familia.
  const baseLayout = useMemo(() => fontsReady ? layoutWordText(item) : null, [item, fontsReady]);
  const layout = useMemo(
    () => (baseLayout && countUp < 1 ? projectWordTextCountUp(baseLayout, item, countUp) : baseLayout),
    [baseLayout, item, countUp],
  );
  if (!layout) return null;
  const hollow = isTextHollow(item);
  const effects = textEffects(item.design, layout.fontSize, item.ink);
  const extrusion = textExtrusionPlan(item.design, layout.fontSize);
  const frontEffects = extrusion ? textEffectsWithoutShadow(effects) : effects;
  const layerShadowOpacity = extrusion ? 0 : (effects.shadowOpacity ?? 0);
  const layerShadowColor = effects.shadowColor ?? defaultTextShadowColor;
  const highlight = textHighlightProps(item);
  const gradientActive = !hollow && hasTextGradient(item);
  const gradientBox = gradientActive ? textGradientBox(layout.lines, item.width, item.height) : null;
  // Recolecta las pastillas, subrayados y tachados junto a su `lineIndex` para sincronizarlos con `textReveal`.
  const wordPills = layout.lines.flatMap((line, lineIndex) =>
    wordHighlightPills(line, item.width).map((pill) => ({ ...pill, lineIndex })),
  );
  const allUnderlines = layout.lines.flatMap((line, lineIndex) =>
    wordUnderlineSegments(line).map((seg) => ({ ...seg, lineIndex })),
  );
  const markerUnderlines = allUnderlines.filter((seg) => seg.style === "marker");
  const frontUnderlines = allUnderlines.filter((seg) => seg.style !== "marker");
  const strikeSegments = layout.lines.flatMap((line, lineIndex) =>
    wordStrikeSegments(line).map((seg) => ({ ...seg, lineIndex })),
  );

  // Si `textReveal: "highlight"` se activa en una capa sin resaltados ni subrayados, cae limpio a `"words"`.
  const hasDecorations = Boolean(highlight || wordPills.length > 0 || allUnderlines.length > 0 || strikeSegments.length > 0);
  const revealActive = Boolean(textReveal && textReveal.mode !== "none" && textReveal.progress < 1);
  const revealProgress = textReveal?.progress ?? 1;
  const effectiveReveal: MotionTextReveal = !revealActive
    ? "none"
    : textReveal!.mode === "highlight" && !hasDecorations
      ? "words"
      : textReveal!.mode;
  const totalWords = layout.lines.reduce((sum, line) => sum + line.words.length, 0);
  const totalLines = layout.lines.length;
  // Cuenta code points Unicode (`Array.from`) y acumula offsets por renglón para sincronizar decoraciones en `typewriter`.
  const lineCharMeta = layout.lines.reduce<Array<{ start: number; count: number }>>((acc, line) => {
    const start = acc.length ? acc[acc.length - 1]!.start + acc[acc.length - 1]!.count : 0;
    const count = line.words.reduce((wSum, w) => wSum + Array.from(w.text).length, 0);
    acc.push({ start, count });
    return acc;
  }, []);
  const totalChars = lineCharMeta.length
    ? lineCharMeta[lineCharMeta.length - 1]!.start + lineCharMeta[lineCharMeta.length - 1]!.count
    : 0;
  const visibleChars = effectiveReveal === "typewriter" ? typewriterCharCount(totalChars, revealProgress) : totalChars;
  // Solo el modo `highlight` barre pastillas/subrayados de forma independiente; los demás modos siguen a su renglón/palabra.
  const highlightSweepProgress = effectiveReveal === "highlight" ? revealProgress : 1;

  const safeLines = layout.lines;
  const baseFontSize = layout.fontSize;
  /** Calcula fracción visible, opacidad y desfase vertical de una decoración para que nunca se adelante a su texto. */
  function decorationStateFor(
    lineIndex: number,
    indexInList: number,
    listLength: number,
  ): { frac: number; alpha: number; offsetY: number } {
    if (effectiveReveal === "none") return { frac: 1, alpha: 1, offsetY: 0 };
    if (effectiveReveal === "highlight") {
      return { frac: decorationRevealFraction(indexInList, listLength, highlightSweepProgress), alpha: 1, offsetY: 0 };
    }
    if (effectiveReveal === "lines") {
      const state = lineRevealState(lineIndex, totalLines, revealProgress);
      return { frac: state.alpha > 0.01 ? 1 : 0, alpha: state.alpha, offsetY: state.offsetY };
    }
    if (effectiveReveal === "maskUp") {
      const line = safeLines[lineIndex];
      const lineH = Math.max(1, line?.height ?? baseFontSize);
      const state = maskUpLineState(lineIndex, totalLines, revealProgress, lineH);
      const alpha = state.visible ? Math.max(0, Math.min(1, 1 - state.offsetY / lineH)) : 0;
      return { frac: state.visible ? 1 : 0, alpha, offsetY: state.offsetY };
    }
    if (effectiveReveal === "typewriter") {
      const meta = lineCharMeta[lineIndex];
      if (!meta || meta.count <= 0) return { frac: 0, alpha: 0, offsetY: 0 };
      const typedInLine = Math.max(0, Math.min(meta.count, visibleChars - meta.start));
      return { frac: typedInLine / meta.count, alpha: typedInLine > 0 ? 1 : 0, offsetY: 0 };
    }
    // Modo `words`: sincroniza con la aparición del renglón correspondiente en la secuencia de palabras.
    const state = lineRevealState(lineIndex, totalLines, revealProgress);
    return { frac: state.alpha > 0.01 ? 1 : 0, alpha: state.alpha, offsetY: state.offsetY };
  }

  /** Calcula opacidad y micro-desplazamiento de la palabra `(lineIndex, globalWordIndex)` según `effectiveReveal`. */
  function revealForWord(lineIndex: number, globalWordIndex: number): { alpha: number; offsetY: number } {
    if (effectiveReveal === "words") return wordRevealState(globalWordIndex, totalWords, revealProgress);
    if (effectiveReveal === "lines") return lineRevealState(lineIndex, totalLines, revealProgress);
    return { alpha: 1, offsetY: 0 };
  }

  /** Recorta el texto de una palabra por code points Unicode según `visibleChars` en `textReveal: "typewriter"`. */
  function sliceTypewriterWord(wordText: string, charOffset: number): { text: string; length: number } {
    if (effectiveReveal !== "typewriter") return { text: wordText, length: 0 };
    const chars = Array.from(wordText);
    const remaining = visibleChars - charOffset;
    if (remaining <= 0) return { text: "", length: chars.length };
    return {
      text: remaining >= chars.length ? wordText : chars.slice(0, remaining).join(""),
      length: chars.length,
    };
  }

  return (
    <>
      {highlight && (
        <TextHighlightPills
          lines={layout.lines}
          fontSize={layout.fontSize}
          maxWidth={item.width}
          height={item.height}
          highlight={highlight}
          clip={!layout.fits}
          revealProgress={highlightSweepProgress}
          pillStateFor={effectiveReveal !== "none" ? decorationStateFor : undefined}
        />
      )}
      {wordPills.length > 0 && (
        <Shape
          width={item.width}
          height={item.height}
          listening={false}
          sceneFunc={(context) => {
            context.save();
            if (!layout.fits) {
              // Solo recorta a la caja cuando el texto desborda, para no aplanar las pastillas del primer o último renglón.
              context.beginPath();
              context.rect(0, 0, item.width, item.height);
              context.clip();
            }
            // Compone la opacidad heredada del grupo (fade/exit/layer.opacity) con la aparición de cada pastilla.
            const baseAlpha = (context._context as CanvasRenderingContext2D).globalAlpha ?? 1;
            for (let idx = 0; idx < wordPills.length; idx += 1) {
              const pill = wordPills[idx]!;
              const state = decorationStateFor(pill.lineIndex, idx, wordPills.length);
              if (state.frac <= 0.005 || state.alpha <= 0.005) continue;
              const drawnW = pill.width * state.frac;
              context.save();
              context.setAttr("globalAlpha", baseAlpha * state.alpha);
              context.beginPath();
              context.setAttr("fillStyle", pill.color);
              context.roundRect(pill.x, pill.y + state.offsetY, drawnW, pill.height, Math.min(pill.radius, drawnW / 2));
              context.fill();
              context.restore();
            }
            context.restore();
          }}
        />
      )}
      {markerUnderlines.length > 0 && (
        <Shape
          width={item.width}
          height={item.height}
          opacity={0.46}
          listening={false}
          sceneFunc={(context) => {
            context.save();
            if (!layout.fits) {
              // Conserva el mismo criterio de recorte que el texto y los subrayados frontales.
              context.beginPath();
              context.rect(0, 0, item.width, item.height);
              context.clip();
            }
            // Konva compone opacity={0.46} con la opacidad del grupo padre; multiplicamos para no sobrescribirla.
            const baseAlpha = (context._context as CanvasRenderingContext2D).globalAlpha ?? 1;
            context.setAttr("lineCap", "round");
            for (let idx = 0; idx < markerUnderlines.length; idx += 1) {
              const seg = markerUnderlines[idx]!;
              const state = decorationStateFor(seg.lineIndex, idx, markerUnderlines.length);
              if (state.frac <= 0.005 || state.alpha <= 0.005) continue;
              context.save();
              context.setAttr("globalAlpha", baseAlpha * state.alpha);
              context.beginPath();
              context.setAttr("strokeStyle", seg.color);
              context.setAttr("lineWidth", seg.thickness);
              context.moveTo(seg.x, seg.y + state.offsetY);
              context.lineTo(seg.x + seg.width * state.frac, seg.y + state.offsetY);
              context.stroke();
              context.restore();
            }
            context.restore();
          }}
        />
      )}
      <Shape
        {...frontEffects}
        name={wordTextNodeName}
        width={item.width}
        height={item.height}
        listening={false}
        strokeEnabled={false}
        sceneFunc={(context) => {
          context.save();
          if (!layout.fits) {
            // Si una caja extrema no admite el texto, conserva el recorte de la capa.
            context.beginPath();
            context.rect(0, 0, item.width, item.height);
            context.clip();
          }
          if (extrusion) {
            // Dibuja primero el bloque extruido 3D para todas las palabras que no apagaron su sombra.
            const pad = Math.ceil((effects.strokeWidth ?? 0) / 2) + 8;
            paintExtrusionLayer(context, item.width, item.height, extrusion, pad, (ctx, dx, dy) => {
              ctx.textAlign = "left";
              ctx.textBaseline = "alphabetic";
              ctx.lineJoin = "round";
              let wordCursor = 0;
              let charCursor = 0;
              for (let lineIdx = 0; lineIdx < layout.lines.length; lineIdx += 1) {
                const line = layout.lines[lineIdx]!;
                const lineHeightPx = Math.max(layout.fontSize * 1.18, line.height);
                const maskState = effectiveReveal === "maskUp"
                  ? maskUpLineState(lineIdx, totalLines, revealProgress, lineHeightPx)
                  : null;
                if (maskState && !maskState.visible) {
                  wordCursor += line.words.length;
                  charCursor += line.words.reduce((s, w) => s + w.text.length, 0);
                  continue;
                }
                ctx.save();
                if (maskState) {
                  const clipTop = line.baseline - lineHeightPx * 0.85;
                  ctx.beginPath();
                  ctx.rect(-pad, clipTop, item.width + pad * 2, lineHeightPx * 1.15);
                  ctx.clip();
                }
                for (const word of line.words) {
                  const unit = revealForWord(lineIdx, wordCursor);
                  wordCursor += 1;
                  const sliced = sliceTypewriterWord(word.text, charCursor);
                  charCursor += sliced.length;
                  const drawnWord = sliced.text;
                  if (word.shadowColor === "none" || unit.alpha <= 0.005 || !drawnWord) continue;
                  ctx.save();
                  // Multiplica sobre el globalAlpha heredado para respetar opacidad de capa y fade/exit.
                  ctx.globalAlpha *= unit.alpha;
                  const color = word.shadowColor ?? extrusion.color;
                  ctx.font = canvasFontSpec(layout.family, word.bold, word.fontSize, word.italic);
                  (ctx as unknown as { letterSpacing?: string }).letterSpacing = `${word.fontSize * layout.tracking}px`;
                  const x = line.x + word.x + dx;
                  const y = line.baseline + unit.offsetY + (maskState?.offsetY ?? 0) + dy;
                  if (effects.strokeWidth && effects.strokeWidth > 0) {
                    ctx.strokeStyle = color;
                    ctx.lineWidth = effects.strokeWidth;
                    ctx.strokeText(drawnWord, x, y);
                  }
                  if (!hollow) {
                    ctx.fillStyle = color;
                    ctx.fillText(drawnWord, x, y);
                  }
                  ctx.restore();
                }
                ctx.restore();
              }
            });
          }
          context.setAttr("textAlign", "left");
          context.setAttr("textBaseline", "alphabetic");
          // Cuando el degradado está activo, crea un único CanvasGradient sobre el bloque para que fluya continuo entre palabras.
          const textGradient = gradientBox ? createCanvasTextGradient(context, item, gradientBox) : null;
          // Conserva el globalAlpha heredado del grupo (layer.opacity, fade, exit) para componer textReveal sin sobrescribirlo.
          const baseAlpha = context._context.globalAlpha;
          let wordCursor = 0;
          let charCursor = 0;
          let caret: { x: number; baseline: number; fontSize: number; color: string } | null = null;
          for (let lineIdx = 0; lineIdx < layout.lines.length; lineIdx += 1) {
            const line = layout.lines[lineIdx]!;
            const lineHeightPx = Math.max(layout.fontSize * 1.18, line.height);
            const maskState = effectiveReveal === "maskUp"
              ? maskUpLineState(lineIdx, totalLines, revealProgress, lineHeightPx)
              : null;
            if (maskState && !maskState.visible) {
              wordCursor += line.words.length;
              charCursor += line.words.reduce((s, w) => s + w.text.length, 0);
              continue;
            }
            context.save();
            if (maskState) {
              // Cortina editorial por renglón: recorta a la caja vertical del renglón para emerger limpio desde abajo.
              const clipTop = line.baseline - lineHeightPx * 0.85;
              context.beginPath();
              context.rect(0, clipTop, item.width, lineHeightPx * 1.15);
              context.clip();
            }
            for (const word of line.words) {
              const unit = revealForWord(lineIdx, wordCursor);
              wordCursor += 1;
              const sliced = sliceTypewriterWord(word.text, charCursor);
              charCursor += sliced.length;
              const drawnWord = sliced.text;
              if (unit.alpha <= 0.005 || !drawnWord) continue;
              context.save();
              if (unit.alpha < 1) context.setAttr("globalAlpha", baseAlpha * unit.alpha);
              // La medición usa exactamente esta familia, peso y estilo para calcular cada renglón.
              context.setAttr("font", canvasFontSpec(layout.family, word.bold, word.fontSize, word.italic));
              context.setAttr("letterSpacing", word.fontSize * layout.tracking + "px");
              // Las palabras con color propio en style-word conservan su color sólido; el resto hereda el degradado de la capa.
              context.setAttr("fillStyle", word.customInk || !textGradient ? word.ink : textGradient);
              if (layerShadowOpacity > 0) {
                // Ajusta el color de sombra de cada palabra (o la apaga con "none") conservando la opacidad de la capa.
                context.setAttr("shadowColor", wordShadowCanvasColor(word.shadowColor, layerShadowColor, layerShadowOpacity));
              }
              const x = line.x + word.x;
              const y = line.baseline + unit.offsetY + (maskState?.offsetY ?? 0);
              if (hollow) {
                // En modo texto hueco dibuja únicamente el contorno (heredando el color de palabra si no hubo textOutlineColor).
                const strokeColor = item.design?.textOutlineColor ?? word.ink;
                context.setAttr("strokeStyle", strokeColor);
                context.setAttr("lineWidth", effects.strokeWidth);
                context.setAttr("lineJoin", "round");
                context.strokeText(drawnWord, x, y);
              } else if (effects.stroke) {
                // Dibuja primero el contorno y aplica la sombra una sola vez antes del relleno.
                context.setAttr("strokeStyle", effects.stroke);
                context.setAttr("lineWidth", effects.strokeWidth);
                context.setAttr("lineJoin", "round");
                context.strokeText(drawnWord, x, y);
                context.save();
                context.setAttr("shadowColor", "transparent");
                context.fillText(drawnWord, x, y);
                context.restore();
              } else {
                context.fillText(drawnWord, x, y);
              }
              if (effectiveReveal === "typewriter") {
                const measuredW = context._context.measureText(drawnWord).width;
                caret = { x: x + measuredW + Math.max(2, word.fontSize * 0.06), baseline: y, fontSize: word.fontSize, color: word.ink };
              }
              context.restore();
            }
            context.restore();
          }
          // En `typewriter`, dibuja un cursor vertical fino junto al último carácter escrito mientras progresa (< 0.99).
          if (effectiveReveal === "typewriter" && caret && revealProgress < 0.99 && Math.sin(revealProgress * Math.PI * 10) >= -0.25) {
            context.save();
            const caretW = Math.max(2, Math.round(caret.fontSize * 0.065));
            const caretH = Math.round(caret.fontSize * 0.94);
            context.setAttr("fillStyle", caret.color);
            context.fillRect(caret.x, caret.baseline - caretH * 0.82, caretW, caretH);
            context.restore();
          }
          context.restore();
        }}
      />
      {(frontUnderlines.length > 0 || strikeSegments.length > 0) && (
        <Shape
          width={item.width}
          height={item.height}
          listening={false}
          sceneFunc={(context) => {
            context.save();
            if (!layout.fits) {
              context.beginPath();
              context.rect(0, 0, item.width, item.height);
              context.clip();
            }
            // Preserva la opacidad compuesta del grupo (fade/exit/layer.opacity) al modular subrayados y tachados.
            const baseAlpha = (context._context as CanvasRenderingContext2D).globalAlpha ?? 1;
            context.setAttr("lineCap", "round");
            context.setAttr("lineJoin", "round");
            for (let idx = 0; idx < frontUnderlines.length; idx += 1) {
              const seg = frontUnderlines[idx]!;
              const state = decorationStateFor(seg.lineIndex, idx, frontUnderlines.length);
              if (state.frac <= 0.005 || state.alpha <= 0.005) continue;
              context.save();
              context.setAttr("globalAlpha", baseAlpha * state.alpha);
              context.beginPath();
              context.setAttr("strokeStyle", seg.color);
              context.setAttr("lineWidth", seg.thickness);
              if (seg.style === "wavy") {
                const pts = wavyUnderlinePoints(seg);
                const maxPts = Math.max(2, Math.round(pts.length * state.frac));
                pts.slice(0, maxPts).forEach((pt, pIdx) => (
                  pIdx === 0
                    ? context.moveTo(pt.x, pt.y + state.offsetY)
                    : context.lineTo(pt.x, pt.y + state.offsetY)
                ));
              } else {
                context.moveTo(seg.x, seg.y + state.offsetY);
                context.lineTo(seg.x + seg.width * state.frac, seg.y + state.offsetY);
              }
              context.stroke();
              context.restore();
            }
            for (let idx = 0; idx < strikeSegments.length; idx += 1) {
              const seg = strikeSegments[idx]!;
              const state = decorationStateFor(seg.lineIndex, idx, strikeSegments.length);
              if (state.frac <= 0.005 || state.alpha <= 0.005) continue;
              context.save();
              context.setAttr("globalAlpha", baseAlpha * state.alpha);
              context.beginPath();
              context.setAttr("strokeStyle", seg.color);
              context.setAttr("lineWidth", seg.thickness);
              context.moveTo(seg.x, seg.y + state.offsetY);
              context.lineTo(seg.x + seg.width * state.frac, seg.y + state.offsetY);
              context.stroke();
              context.restore();
            }
            context.restore();
          }}
        />
      )}
    </>
  );
}
