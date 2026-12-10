import { useMemo } from "react";
import { Shape } from "react-konva";
import type { LayerData } from "./model";
import { textEffects } from "./textEffects";
import { textHighlightProps } from "./textHighlight";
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
  const effects = textEffects(item.design, layout.fontSize);
  const highlight = textHighlightProps(item);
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
          for (const line of layout.lines) {
            for (const word of line.words) {
              // La medición usa exactamente esta familia, peso y estilo para calcular cada renglón.
              context.setAttr("font", canvasFontSpec(layout.family, word.bold, word.fontSize, word.italic));
              context.setAttr("letterSpacing", word.fontSize * layout.tracking + "px");
              context.setAttr("fillStyle", word.ink);
              const x = line.x + word.x;
              if (effects.stroke) {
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
