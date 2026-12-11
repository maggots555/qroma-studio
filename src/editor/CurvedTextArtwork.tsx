import { useMemo } from "react";
import { Shape } from "react-konva";
import { layoutCurvedText } from "./curvedTextLayout";
import type { LayerData } from "./model";
import { defaultTextShadowColor, textEffects, wordShadowCanvasColor } from "./textEffects";
import { textHighlightProps } from "./textHighlight";
import { canvasFontSpec } from "./typography";

// La escena y el medidor localizan el texto curvo con este nombre para editar y ocultar letras al leer contraste.
export const curvedTextNodeName = "layer-curved-text";

/** Convierte un ángulo del arco (`phi = 0` al centro) al ángulo estándar de Canvas 2D. */
function toCanvasArcAngle(phi: number, upward: boolean): number {
  return upward ? phi - Math.PI / 2 : Math.PI / 2 - phi;
}

/**
 * Dibuja una capa de texto curvo glifo por glifo sobre arcos concéntricos.
 * Soporta estilos por palabra (`wordStyles`), pastillas curvas de resaltado, contorno,
 * sombra suave/dura y sombra propia por palabra en el mismo motor Konva del editor.
 */
export function CurvedTextArtwork({ item, fontsReady }: { item: LayerData; fontsReady: boolean }) {
  const layout = useMemo(() => (fontsReady ? layoutCurvedText(item) : null), [item, fontsReady]);
  if (!layout) return null;

  const effects = textEffects(item.design, layout.fontSize);
  const layerShadowOpacity = effects.shadowOpacity ?? 0;
  const layerShadowColor = effects.shadowColor ?? defaultTextShadowColor;
  const lineHighlight = textHighlightProps(item);

  /** Ajusta los ángulos de una cinta curva con `lineCap: "round"` para que el margen visible iguale al de las pastillas rectas. */
  const ribbonAngles = (startPhi: number, endPhi: number, radius: number, thickness: number, fontSize: number) => {
    const desiredPad = Math.max(6, fontSize * 0.24);
    // El remate redondo añade `thickness / 2` a cada extremo; restamos el sobrante para no abultar la pastilla.
    const delta = (desiredPad - thickness / 2) / Math.max(1, radius);
    const nextStart = startPhi - delta;
    const nextEnd = endPhi + delta;
    if (nextStart >= nextEnd) {
      // Un arco de longitud cero puede omitirse en Canvas 2D; una milésima de radián asegura el remate redondo.
      const mid = (startPhi + endPhi) / 2;
      return { startPhi: mid - 0.0005, endPhi: mid + 0.0005 };
    }
    return { startPhi: nextStart, endPhi: nextEnd };
  };

  // Pastillas curvas por renglón y por palabra en un nodo hermano previo para que LOW_CONTRAST lea el fondo real.
  const lineRibbons = lineHighlight
    ? layout.lines
      .filter((line) => line.words.length > 0)
      .map((line) => {
        const first = line.words[0];
        const last = line.words[line.words.length - 1];
        const bandHeight = line.words.reduce((h, word) => Math.max(h, word.bandHeight), layout.fontSize);
        const midRadius = line.words.reduce((sum, word) => sum + word.midRadius, 0) / line.words.length;
        const thickness = bandHeight + Math.max(4, layout.fontSize * 0.14);
        const angles = ribbonAngles(first.startPhi, last.endPhi, midRadius, thickness, layout.fontSize);
        return {
          cx: line.centerX,
          cy: line.centerY,
          radius: midRadius,
          ...angles,
          thickness,
          color: lineHighlight.color,
          opacity: lineHighlight.opacity,
        };
      })
    : [];

  const wordRibbons = layout.words
    .filter((word) => Boolean(word.highlight))
    .map((word) => {
      const thickness = word.bandHeight + Math.max(4, word.fontSize * 0.14);
      const angles = ribbonAngles(word.startPhi, word.endPhi, word.midRadius, thickness, word.fontSize);
      return {
        cx: word.centerX,
        cy: word.centerY,
        radius: word.midRadius,
        ...angles,
        thickness,
        color: word.highlight!,
        opacity: 1,
      };
    });

  /** Dibuja un conjunto de cintas curvas dejando que Konva componga su opacidad junto con la de la capa. */
  const renderRibbons = (entries: typeof lineRibbons, opacity: number) => (
    <Shape
      width={item.width}
      height={item.height}
      opacity={opacity}
      listening={false}
      sceneFunc={(context) => {
        context.save();
        if (!layout.fits) {
          context.beginPath();
          context.rect(0, 0, item.width, item.height);
          context.clip();
        }
        context.setAttr("lineCap", "round");
        for (const ribbon of entries) {
          context.setAttr("strokeStyle", ribbon.color);
          context.setAttr("lineWidth", ribbon.thickness);
          context.beginPath();
          context.arc(
            ribbon.cx,
            ribbon.cy,
            ribbon.radius,
            toCanvasArcAngle(ribbon.startPhi, layout.upward),
            toCanvasArcAngle(ribbon.endPhi, layout.upward),
            !layout.upward,
          );
          context.stroke();
        }
        context.restore();
      }}
    />
  );

  return (
    <>
      {lineHighlight && lineRibbons.length > 0 && renderRibbons(lineRibbons, lineHighlight.opacity)}
      {wordRibbons.length > 0 && renderRibbons(wordRibbons, 1)}
      <Shape
        {...effects}
        name={curvedTextNodeName}
        width={item.width}
        height={item.height}
        listening={false}
        strokeEnabled={false}
        sceneFunc={(context) => {
          context.save();
          if (!layout.fits) {
            context.beginPath();
            context.rect(0, 0, item.width, item.height);
            context.clip();
          }
          context.setAttr("textAlign", "center");
          context.setAttr("textBaseline", "alphabetic");
          context.setAttr("letterSpacing", "0px");
          const glyphs = layout.lines.flatMap((line) => line.glyphs);
          if (effects.stroke) {
            // Dos pasadas: todos los contornos detrás y todos los rellenos encima para que ninguna letra muerda a la vecina.
            context.setAttr("strokeStyle", effects.stroke);
            context.setAttr("lineWidth", effects.strokeWidth);
            context.setAttr("lineJoin", "round");
            for (const glyph of glyphs) {
              context.save();
              context.translate(glyph.x, glyph.y);
              context.rotate(glyph.rotation);
              context.setAttr("font", canvasFontSpec(layout.family, glyph.bold, glyph.fontSize, glyph.italic));
              if (layerShadowOpacity > 0) {
                context.setAttr(
                  "shadowColor",
                  wordShadowCanvasColor(glyph.shadowColor, layerShadowColor, layerShadowOpacity),
                );
              }
              context.strokeText(glyph.char, 0, 0);
              context.restore();
            }
            context.setAttr("shadowColor", "transparent");
            for (const glyph of glyphs) {
              context.save();
              context.translate(glyph.x, glyph.y);
              context.rotate(glyph.rotation);
              context.setAttr("font", canvasFontSpec(layout.family, glyph.bold, glyph.fontSize, glyph.italic));
              context.setAttr("fillStyle", glyph.ink);
              context.fillText(glyph.char, 0, 0);
              context.restore();
            }
          } else {
            for (const glyph of glyphs) {
              context.save();
              context.translate(glyph.x, glyph.y);
              context.rotate(glyph.rotation);
              context.setAttr("font", canvasFontSpec(layout.family, glyph.bold, glyph.fontSize, glyph.italic));
              context.setAttr("fillStyle", glyph.ink);
              if (layerShadowOpacity > 0) {
                context.setAttr(
                  "shadowColor",
                  wordShadowCanvasColor(glyph.shadowColor, layerShadowColor, layerShadowOpacity),
                );
              }
              context.fillText(glyph.char, 0, 0);
              context.restore();
            }
          }
          context.restore();
        }}
      />
    </>
  );
}
