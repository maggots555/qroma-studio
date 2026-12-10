import { useMemo } from "react";
import { Text } from "react-konva";
import type { LayerData } from "./model";
import { textEffects } from "./textEffects";
import { fitTextSize, textFitSettings } from "./textFit";
import { effectiveVerticalAlign, type TextVerticalAlign } from "./textVerticalAlign";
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
  const fitted = useMemo(
    () => fitTextSize(text, width, height, fontSize, fontFamily, fontStyle, lineHeight, tracking),
    [text, width, height, fontSize, fontFamily, fontStyle, lineHeight, tracking],
  );
  // El contorno y la sombra se aplican después de calcular cómo cabe el contenido en la caja.
  return (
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
      verticalAlign={effectiveVerticalAlign(item, verticalAlign)}
      lineHeight={lineHeight}
      letterSpacing={fitted * tracking}
    />
  );
}

/** Elige el dibujo de una capa según los estilos guardados en sus palabras. */
export function TextArtwork(props: TextArtworkProps) {
  return hasWordText(props.item) ? <WordTextArtwork {...props} /> : <PlainTextArtwork {...props} />;
}
