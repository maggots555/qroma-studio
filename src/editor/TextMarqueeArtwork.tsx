import { useMemo } from "react";
import Konva from "konva";
import { Group, Text } from "react-konva";
import type { LayerData } from "./model";
import { PlainTextExtrusion } from "./PlainTextExtrusion";
import { textEffects } from "./textEffects";
import { textEffectsWithoutShadow, textExtrusionPlan } from "./textExtrusion";
import { textFitSettings } from "./textFit";
import { hasTextGradient, textFillProps } from "./textGradient";
import { isTextHollow } from "./textHollow";
import { marqueeRepeatCount, normalizeMarqueeUnit } from "./textMarquee";
import { effectiveVerticalAlign, type TextVerticalAlign } from "./textVerticalAlign";

/** Nombre de nodo Konva usado por el medidor para ubicar la banda tipográfica sin confundirla con texto envuelto. */
export const marqueeTextNodeName = "layer-marquee-text";

/**
 * Dibuja una capa de texto con `style: "textMarquee"` como una cinta continua repetida
 * horizontalmente y recortada limpiamente al rectángulo `item.width × item.height`.
 *
 * Reutiliza el mismo motor de Konva `<Text>` para soportar contorno, texto hueco, degradado lineal,
 * sombra suave/dura, extrusión 3D, tracking y alineación vertical en pantalla, medición y PNG.
 */
export function TextMarqueeArtwork({
  item,
  fontsReady,
  verticalAlign,
  marqueeProgress = 0,
}: {
  item: LayerData;
  fontsReady: boolean;
  verticalAlign?: TextVerticalAlign;
  /** Progreso cíclico `0..1` del desplazamiento continuo (`idle: "marquee"`). */
  marqueeProgress?: number;
}) {
  const { width, height, fontSize, ink } = item;
  const { fontFamily, fontStyle, lineHeight, tracking } = textFitSettings(item);
  const resolvedVerticalAlign = effectiveVerticalAlign(item, verticalAlign);
  const unit = fontsReady ? normalizeMarqueeUnit(item.text) : "";
  const letterSpacing = fontSize * tracking;
  const scrolling = marqueeProgress > 0;

  // Mide una sola repetición con Konva para saber exactamente cuántas copias cubren `width` (+1 extra al rodar).
  const layout = useMemo(() => {
    if (!unit) return { text: "", width, unitWidth: 0 };
    const probe = new Konva.Text({
      text: unit,
      fontSize,
      fontFamily,
      fontStyle,
      lineHeight,
      letterSpacing,
      wrap: "none",
    });
    try {
      const unitWidth = Math.max(1, probe.measureSize(unit).width + letterSpacing);
      const repeats = marqueeRepeatCount(width, unitWidth) + (scrolling ? 1 : 0);
      const repeated = unit.repeat(repeats);
      return { text: repeated, width: Math.max(width, unitWidth * repeats + 4), unitWidth };
    } finally {
      probe.destroy();
    }
  }, [unit, width, fontSize, fontFamily, fontStyle, lineHeight, letterSpacing, scrolling]);

  const scrollX = scrolling && layout.unitWidth > 0 ? -(marqueeProgress * layout.unitWidth) : 0;
  const hollow = isTextHollow(item);
  const gradientActive = !hollow && hasTextGradient(item);
  // Compensa `scrollX` para mantener el degradado anclado a la ventana visible `[0, width]` mientras la cinta corre.
  const fillProps = hollow
    ? { fillEnabled: false }
    : gradientActive
      ? textFillProps(item, { x: -scrollX, y: 0, width, height })
      : { fill: ink };

  const effects = textEffects(item.design, fontSize, ink);
  const extrusion = textExtrusionPlan(item.design, fontSize);
  const frontEffects = extrusion ? textEffectsWithoutShadow(effects) : effects;

  return (
    <Group clipX={0} clipY={0} clipWidth={width} clipHeight={height}>
      <Group x={scrollX} y={0}>
        {extrusion && layout.text && (
          <PlainTextExtrusion
            width={layout.width}
            height={height}
            text={layout.text}
            fontSize={fontSize}
            fontFamily={fontFamily}
            fontStyle={fontStyle}
            align="left"
            verticalAlign={resolvedVerticalAlign}
            lineHeight={lineHeight}
            letterSpacing={letterSpacing}
            strokeWidth={effects.strokeWidth ?? 0}
            hollow={hollow}
            extrusion={extrusion}
          />
        )}
        <Text
          {...frontEffects}
          {...fillProps}
          name={marqueeTextNodeName}
          x={0}
          y={0}
          width={layout.width}
          height={height}
          text={layout.text}
          fontSize={fontSize}
          fontFamily={fontFamily}
          fontStyle={fontStyle}
          align="left"
          verticalAlign={resolvedVerticalAlign}
          lineHeight={lineHeight}
          letterSpacing={letterSpacing}
          wrap="none"
        />
      </Group>
    </Group>
  );
}
