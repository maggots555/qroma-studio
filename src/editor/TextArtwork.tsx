import { useMemo } from "react";
import Konva from "konva";
import { Text } from "react-konva";
import type { LayerData } from "./model";
import { textEffects } from "./textEffects";
import { fitTextSize, textFitSettings } from "./textFit";
import { textHighlightProps } from "./textHighlight";
import { TextHighlightPills } from "./TextHighlightPills";
import { konvaLineBoxes } from "./textMeasure";
import { effectiveVerticalAlign, type TextVerticalAlign } from "./textVerticalAlign";
import { CurvedTextArtwork } from "./CurvedTextArtwork";
import { hasCurvedText } from "./textCurve";
import { WordTextArtwork } from "./WordTextArtwork";
import { hasWordText } from "./wordTextLayout";

// La escena localiza este nodo para colocar el campo sobre la caja real de texto.
export const canvasTextNodeName = "layer-text";

type TextArtworkProps = {
  item: LayerData;
  fontsReady: boolean;
  verticalAlign?: TextVerticalAlign;
};

/** Dibuja el texto normal y sus efectos con el ajuste de Konva que usan las plantillas existentes. */
function PlainTextArtwork({ item, fontsReady, verticalAlign }: TextArtworkProps) {
  const { width, height, fontSize, align, ink } = item;
  const text = fontsReady ? item.text : "";
  const { fontFamily, fontStyle, lineHeight, tracking } = textFitSettings(item);
  const resolvedVerticalAlign = effectiveVerticalAlign(item, verticalAlign);
  const fitted = useMemo(
    () => fitTextSize(text, width, height, fontSize, fontFamily, fontStyle, lineHeight, tracking),
    [text, width, height, fontSize, fontFamily, fontStyle, lineHeight, tracking],
  );
  const highlight = textHighlightProps(item);

  // Calcula la caja de cada renglón con el mismo motor de Konva solo cuando el resaltado está activo.
  const highlightLines = useMemo(() => {
    if (!highlight || !text.trim()) return [];
    const probe = new Konva.Text({
      text,
      width,
      height,
      fontSize: fitted,
      fontFamily,
      fontStyle,
      align,
      verticalAlign: resolvedVerticalAlign,
      lineHeight,
      letterSpacing: fitted * tracking,
    });
    try {
      return konvaLineBoxes(probe);
    } finally {
      probe.destroy();
    }
  }, [highlight, text, width, height, fitted, fontFamily, fontStyle, align, resolvedVerticalAlign, lineHeight, tracking]);

  // El contorno y la sombra se aplican después de calcular cómo cabe el contenido en la caja.
  return (
    <>
      {highlight && highlightLines.length > 0 && (
        <TextHighlightPills
          lines={highlightLines}
          fontSize={fitted}
          maxWidth={width}
          height={height}
          highlight={highlight}
        />
      )}
      <Text
        {...textEffects(item.design, fitted)}
        name={canvasTextNodeName}
        width={width}
        height={height}
        text={text}
        fontSize={fitted}
        fontFamily={fontFamily}
        fontStyle={fontStyle}
        fill={ink}
        align={align}
        verticalAlign={resolvedVerticalAlign}
        lineHeight={lineHeight}
        letterSpacing={fitted * tracking}
      />
    </>
  );
}

/** Elige el dibujo de una capa según si tiene curvatura o estilos guardados en sus palabras. */
export function TextArtwork(props: TextArtworkProps) {
  if (hasCurvedText(props.item)) return <CurvedTextArtwork {...props} />;
  return hasWordText(props.item) ? <WordTextArtwork {...props} /> : <PlainTextArtwork {...props} />;
}
