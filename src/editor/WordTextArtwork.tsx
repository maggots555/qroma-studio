import { useMemo } from "react";
import { Shape } from "react-konva";
import type { LayerData } from "./model";
import { defaultTextShadowColor, textEffects, wordShadowCanvasColor } from "./textEffects";
import { createCanvasTextGradient, hasTextGradient, textGradientBox } from "./textGradient";
import { textHighlightProps, wordHighlightPills } from "./textHighlight";
import { isTextHollow } from "./textHollow";
import { TextHighlightPills } from "./TextHighlightPills";
import { layoutWordText } from "./wordTextLayout";
import { canvasFontSpec } from "./typography";

// El campo de doble clic y el MCP localizan el texto compuesto con el mismo nodo.
export const wordTextNodeName = "layer-word-text";

/** Dibuja todas las palabras dentro de una sola capa, con las posiciones que calcula Qroma. */
export function WordTextArtwork({ item, fontsReady }: { item: LayerData; fontsReady: boolean }) {
  // Espera las fuentes de Qroma para evitar que el navegador mida con otra familia.
  const layout = useMemo(() => fontsReady ? layoutWordText(item) : null, [item, fontsReady]);
  if (!layout) return null;
  const hollow = isTextHollow(item);
  const effects = textEffects(item.design, layout.fontSize, item.ink);
  const layerShadowOpacity = effects.shadowOpacity ?? 0;
  const layerShadowColor = effects.shadowColor ?? defaultTextShadowColor;
  const highlight = textHighlightProps(item);
  const gradientActive = !hollow && hasTextGradient(item);
  const gradientBox = gradientActive ? textGradientBox(layout.lines, item.width, item.height) : null;
  // Recolecta las pastillas por palabra/frase (fusionando palabras contiguas del mismo color) para que el medidor de contraste las lea.
  const wordPills = layout.lines.flatMap((line) => wordHighlightPills(line, item.width));
  return (
    <>
      {highlight && (
        <TextHighlightPills
          lines={layout.lines}
          fontSize={layout.fontSize}
          maxWidth={item.width}
          height={item.height}
          highlight={highlight}
        />
      )}
      {wordPills.length > 0 && (
        <Shape
          width={item.width}
          height={item.height}
          listening={false}
          sceneFunc={(context) => {
            context.save();
            context.beginPath();
            context.rect(0, 0, item.width, item.height);
            context.clip();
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
      <Shape
        {...effects}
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
              if (hollow) {
                // En modo texto hueco dibuja únicamente el contorno (heredando el color de palabra si no hubo textOutlineColor).
                const strokeColor = item.design?.textOutlineColor ?? word.ink;
                context.setAttr("strokeStyle", strokeColor);
                context.setAttr("lineWidth", effects.strokeWidth);
                context.setAttr("lineJoin", "round");
                context.strokeText(word.text, x, line.baseline);
              } else if (effects.stroke) {
                // Dibuja primero el contorno y aplica la sombra una sola vez antes del relleno.
                context.setAttr("strokeStyle", effects.stroke);
                context.setAttr("lineWidth", effects.strokeWidth);
                context.setAttr("lineJoin", "round");
                context.strokeText(word.text, x, line.baseline);
                context.save();
                context.setAttr("shadowColor", "transparent");
                context.fillText(word.text, x, line.baseline);
                context.restore();
              } else {
                context.fillText(word.text, x, line.baseline);
              }
            }
          }
          context.restore();
        }}
      />
    </>
  );
}
