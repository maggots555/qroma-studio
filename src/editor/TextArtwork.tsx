import { useMemo } from "react";
import Konva from "konva";
import { Text } from "react-konva";
import type { LayerData } from "./model";
import { textEffects } from "./textEffects";
import { PlainTextExtrusion } from "./PlainTextExtrusion";
import { textEffectsWithoutShadow, textExtrusionPlan } from "./textExtrusion";
import { balancePlainTextForKonva, isTextBalanced } from "./textBalance";
import { fitTextSize, textFitSettings } from "./textFit";
import { formatCountUpText } from "./motionCountUp";
import { hasTextGradient, textFillProps, textGradientBox } from "./textGradient";
import { textHighlightProps } from "./textHighlight";
import { isTextHollow } from "./textHollow";
import { TextHighlightPills } from "./TextHighlightPills";
import { konvaLineBoxes } from "./textMeasure";
import { effectiveVerticalAlign, type TextVerticalAlign } from "./textVerticalAlign";
import { CurvedTextArtwork } from "./CurvedTextArtwork";
import { hasCurvedText } from "./textCurve";
import { TextMarqueeArtwork } from "./TextMarqueeArtwork";
import { isTextMarquee } from "./textMarquee";
import { WordTextArtwork, type WordTextRevealProp } from "./WordTextArtwork";
import { hasWordText } from "./wordTextLayout";

// La escena localiza este nodo para colocar el campo sobre la caja real de texto.
export const canvasTextNodeName = "layer-text";

type TextArtworkProps = {
  item: LayerData;
  fontsReady: boolean;
  verticalAlign?: TextVerticalAlign;
  countUp?: number;
  textReveal?: WordTextRevealProp;
  marqueeProgress?: number;
};

/** Dibuja el texto normal y sus efectos con el ajuste de Konva que usan las plantillas existentes. */
function PlainTextArtwork({ item, fontsReady, verticalAlign, countUp = 1 }: TextArtworkProps) {
  const { width, height, fontSize, align, ink } = item;
  const text = fontsReady ? item.text : "";
  const { fontFamily, fontStyle, lineHeight, tracking } = textFitSettings(item);
  const resolvedVerticalAlign = effectiveVerticalAlign(item, verticalAlign);
  const fitted = useMemo(
    () => fitTextSize(text, width, height, fontSize, fontFamily, fontStyle, lineHeight, tracking),
    [text, width, height, fontSize, fontFamily, fontStyle, lineHeight, tracking],
  );
  const balanced = isTextBalanced(item);
  // Cuando textBalance está activo, distribuye los saltos de renglón sin alterar item.text ni sumar líneas.
  const displayText = useMemo(
    () => (balanced && text.trim()
      ? balancePlainTextForKonva(text, width, fitted, fontFamily, fontStyle, tracking)
      : text),
    [balanced, text, width, fitted, fontFamily, fontStyle, tracking],
  );
  const highlight = textHighlightProps(item);
  const hollow = isTextHollow(item);
  const gradientActive = !hollow && hasTextGradient(item);

  // Calcula la caja real de cada renglón con el mismo motor de Konva cuando el resaltado o el degradado está activo.
  const lineBoxes = useMemo(() => {
    if ((!highlight && !gradientActive) || !displayText.trim()) return [];
    const probe = new Konva.Text({
      text: displayText,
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
  }, [highlight, gradientActive, displayText, width, height, fitted, fontFamily, fontStyle, align, resolvedVerticalAlign, lineHeight, tracking]);

  const fillProps = hollow
    ? { fillEnabled: false }
    : gradientActive
      ? textFillProps(item, textGradientBox(lineBoxes, width, height))
      : { fill: ink };

  const effects = textEffects(item.design, fitted, ink);
  const extrusion = textExtrusionPlan(item.design, fitted);
  const frontEffects = extrusion ? textEffectsWithoutShadow(effects) : effects;

  // Solo recorta las pastillas cuando algún renglón real desborda la altura de la caja.
  const clipHighlightPills = lineBoxes.some((line) => line.y < 0 || line.y + line.height > height + 0.5);

  // Solo sustituye cifras al pintar para conservar siempre el tamaño `fitted` y renglones del texto final.
  const renderedText = countUp < 1 ? formatCountUpText(displayText, countUp) : displayText;

  // El contorno y la sombra se aplican después de calcular cómo cabe el contenido en la caja.
  return (
    <>
      {highlight && lineBoxes.length > 0 && (
        <TextHighlightPills
          lines={lineBoxes}
          fontSize={fitted}
          maxWidth={width}
          height={height}
          highlight={highlight}
          clip={clipHighlightPills}
        />
      )}
      {extrusion && renderedText.trim() && (
        <PlainTextExtrusion
          width={width}
          height={height}
          text={renderedText}
          fontSize={fitted}
          fontFamily={fontFamily}
          fontStyle={fontStyle}
          align={align}
          verticalAlign={resolvedVerticalAlign}
          lineHeight={lineHeight}
          letterSpacing={fitted * tracking}
          strokeWidth={effects.strokeWidth ?? 0}
          hollow={hollow}
          extrusion={extrusion}
        />
      )}
      <Text
        {...frontEffects}
        {...fillProps}
        name={canvasTextNodeName}
        width={width}
        height={height}
        text={renderedText}
        fontSize={fitted}
        fontFamily={fontFamily}
        fontStyle={fontStyle}
        align={align}
        verticalAlign={resolvedVerticalAlign}
        lineHeight={lineHeight}
        letterSpacing={fitted * tracking}
      />
    </>
  );
}

/** Elige el dibujo de una capa según si es banda repetida, texto curvo, tipografía cinética o palabras estilizadas. */
export function TextArtwork(props: TextArtworkProps) {
  const countUp = props.countUp ?? 1;
  if (isTextMarquee(props.item)) {
    const item = countUp < 1 ? { ...props.item, text: formatCountUpText(props.item.text, countUp) } : props.item;
    return <TextMarqueeArtwork {...props} item={item} />;
  }
  if (hasCurvedText(props.item)) {
    const item = countUp < 1 ? { ...props.item, text: formatCountUpText(props.item.text, countUp) } : props.item;
    return <CurvedTextArtwork {...props} item={item} />;
  }
  const wantsKinetic = Boolean(props.textReveal && props.textReveal.mode !== "none" && props.textReveal.progress < 1);
  return hasWordText(props.item) || wantsKinetic
    ? <WordTextArtwork {...props} />
    : <PlainTextArtwork {...props} />;
}
