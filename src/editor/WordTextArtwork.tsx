import { useMemo } from "react";
import { Shape } from "react-konva";
import type { LayerData } from "./model";
import { projectWordTextCountUp } from "./wordTextCountUp";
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

/** Dibuja todas las palabras dentro de una sola capa, con las posiciones que calcula Qroma. */
export function WordTextArtwork({ item, fontsReady, countUp = 1 }: { item: LayerData; fontsReady: boolean; countUp?: number }) {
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
  // Recolecta las pastillas por palabra/frase (fusionando palabras contiguas del mismo color) para que el medidor de contraste las lea.
  const wordPills = layout.lines.flatMap((line) => wordHighlightPills(line, item.width));
  // Separa los subrayados tipo marcador (detrás del texto) de las líneas sólidas, onduladas y tachados (encima).
  const allUnderlines = layout.lines.flatMap((line) => wordUnderlineSegments(line));
  const markerUnderlines = allUnderlines.filter((seg) => seg.style === "marker");
  const frontUnderlines = allUnderlines.filter((seg) => seg.style !== "marker");
  const strikeSegments = layout.lines.flatMap((line) => wordStrikeSegments(line));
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
            for (const pill of wordPills) {
              context.beginPath();
              context.setAttr("fillStyle", pill.color);
              context.roundRect(pill.x, pill.y, pill.width, pill.height, pill.radius);
              context.fill();
            }
            context.restore();
          }}
        />
      )}
      {markerUnderlines.length > 0 && (
        <Shape
          width={item.width}
          height={item.height}
          listening={false}
          sceneFunc={(context) => {
            context.save();
            if (!layout.fits) {
              // Conserva el mismo criterio de recorte que el texto y los subrayados frontales.
              context.beginPath();
              context.rect(0, 0, item.width, item.height);
              context.clip();
            }
            // Pinta el subrayado tipo marcador con opacidad suave detrás de las letras.
            context.setAttr("globalAlpha", 0.46);
            context.setAttr("lineCap", "round");
            for (const seg of markerUnderlines) {
              context.beginPath();
              context.setAttr("strokeStyle", seg.color);
              context.setAttr("lineWidth", seg.thickness);
              context.moveTo(seg.x, seg.y);
              context.lineTo(seg.x + seg.width, seg.y);
              context.stroke();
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
              for (const line of layout.lines) {
                for (const word of line.words) {
                  if (word.shadowColor === "none") continue;
                  const color = word.shadowColor ?? extrusion.color;
                  ctx.font = canvasFontSpec(layout.family, word.bold, word.fontSize, word.italic);
                  (ctx as unknown as { letterSpacing?: string }).letterSpacing = `${word.fontSize * layout.tracking}px`;
                  const x = line.x + word.x + dx;
                  const y = line.baseline + dy;
                  const drawnWord = word.text;
                  if (effects.strokeWidth && effects.strokeWidth > 0) {
                    ctx.strokeStyle = color;
                    ctx.lineWidth = effects.strokeWidth;
                    ctx.strokeText(drawnWord, x, y);
                  }
                  if (!hollow) {
                    ctx.fillStyle = color;
                    ctx.fillText(drawnWord, x, y);
                  }
                }
              }
            });
          }
          context.setAttr("textAlign", "left");
          context.setAttr("textBaseline", "alphabetic");
          // Cuando el degradado está activo, crea un único CanvasGradient sobre el bloque para que fluya continuo entre palabras.
          const textGradient = gradientBox ? createCanvasTextGradient(context, item, gradientBox) : null;
          for (const line of layout.lines) {
            for (const word of line.words) {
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
              const drawnWord = word.text;
              if (hollow) {
                // En modo texto hueco dibuja únicamente el contorno (heredando el color de palabra si no hubo textOutlineColor).
                const strokeColor = item.design?.textOutlineColor ?? word.ink;
                context.setAttr("strokeStyle", strokeColor);
                context.setAttr("lineWidth", effects.strokeWidth);
                context.setAttr("lineJoin", "round");
                context.strokeText(drawnWord, x, line.baseline);
              } else if (effects.stroke) {
                // Dibuja primero el contorno y aplica la sombra una sola vez antes del relleno.
                context.setAttr("strokeStyle", effects.stroke);
                context.setAttr("lineWidth", effects.strokeWidth);
                context.setAttr("lineJoin", "round");
                context.strokeText(drawnWord, x, line.baseline);
                context.save();
                context.setAttr("shadowColor", "transparent");
                context.fillText(drawnWord, x, line.baseline);
                context.restore();
              } else {
                context.fillText(drawnWord, x, line.baseline);
              }
            }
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
            context.setAttr("lineCap", "round");
            context.setAttr("lineJoin", "round");
            for (const seg of frontUnderlines) {
              context.beginPath();
              context.setAttr("strokeStyle", seg.color);
              context.setAttr("lineWidth", seg.thickness);
              if (seg.style === "wavy") {
                const pts = wavyUnderlinePoints(seg);
                pts.forEach((pt, idx) => (idx === 0 ? context.moveTo(pt.x, pt.y) : context.lineTo(pt.x, pt.y)));
              } else {
                context.moveTo(seg.x, seg.y);
                context.lineTo(seg.x + seg.width, seg.y);
              }
              context.stroke();
            }
            for (const seg of strikeSegments) {
              context.beginPath();
              context.setAttr("strokeStyle", seg.color);
              context.setAttr("lineWidth", seg.thickness);
              context.moveTo(seg.x, seg.y);
              context.lineTo(seg.x + seg.width, seg.y);
              context.stroke();
            }
            context.restore();
          }}
        />
      )}
    </>
  );
}
