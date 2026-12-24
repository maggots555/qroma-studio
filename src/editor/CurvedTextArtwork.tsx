import { useMemo } from "react";
import { Shape } from "react-konva";
import { curvedWavyArcPoints, curvedWordDecorationArcs } from "./curvedTextDecoration";
import { layoutCurvedText } from "./curvedTextLayout";
import { gradientAngleOf } from "./designs";
import type { LayerData } from "./model";
import { defaultTextShadowColor, textEffects, wordShadowCanvasColor } from "./textEffects";
import { paintExtrusionLayer, textEffectsWithoutShadow, textExtrusionPlan } from "./textExtrusion";
import {
  createLocalGlyphGradient,
  hasTextGradient,
  textGradientBox,
  textGradientColors,
  textGradientEndpoints,
} from "./textGradient";
import { balanceWordHighlightPads, groupHighlightRuns, textHighlightProps } from "./textHighlight";
import { isTextHollow } from "./textHollow";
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

  const hollow = isTextHollow(item);
  const effects = textEffects(item.design, layout.fontSize, item.ink);
  const extrusion = textExtrusionPlan(item.design, layout.fontSize);
  const frontEffects = extrusion ? textEffectsWithoutShadow(effects) : effects;
  const layerShadowOpacity = extrusion ? 0 : (effects.shadowOpacity ?? 0);
  const layerShadowColor = effects.shadowColor ?? defaultTextShadowColor;
  const lineHighlight = textHighlightProps(item);
  const gradientActive = !hollow && hasTextGradient(item);
  const gradientEndpoints = gradientActive
    ? textGradientEndpoints(
      textGradientBox(layout.lines.map((line) => line.bounds), item.width, item.height),
      gradientAngleOf(item),
    )
    : null;
  const gradientColors = gradientActive ? textGradientColors(item) : null;

  /** Ajusta los ángulos de una cinta curva con `lineCap: "round"` respetando márgenes izquierdo y derecho en píxeles de arco. */
  const ribbonAngles = (
    startPhi: number,
    endPhi: number,
    radius: number,
    thickness: number,
    padLeft: number,
    padRight = padLeft,
  ) => {
    const safeRadius = Math.max(1, radius);
    // El remate redondo añade `thickness / 2` a cada extremo; restamos el sobrante para no abultar la pastilla.
    const nextStart = startPhi - (padLeft - thickness / 2) / safeRadius;
    const nextEnd = endPhi + (padRight - thickness / 2) / safeRadius;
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
        const linePad = Math.max(6, layout.fontSize * 0.24);
        const angles = ribbonAngles(first.startPhi, last.endPhi, midRadius, thickness, linePad);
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

  // Fusiona palabras consecutivas del mismo color en una sola cinta curva y acota los extremos hacia palabras vecinas.
  const wordRibbons = layout.lines.flatMap((line) =>
    groupHighlightRuns(line.words).map((run) => {
      const first = run.words[0];
      const last = run.words[run.words.length - 1];
      const prev = run.startIndex > 0 ? line.words[run.startIndex - 1] : undefined;
      const next = run.endIndex < line.words.length - 1 ? line.words[run.endIndex + 1] : undefined;
      const midRadius = run.words.reduce((sum, word) => sum + word.midRadius, 0) / run.words.length;
      const maxFontSize = run.words.reduce((maxSize, word) => Math.max(maxSize, word.fontSize), 0);
      const bandHeight = run.words.reduce((maxHeight, word) => Math.max(maxHeight, word.bandHeight), maxFontSize);
      // Convierte los espacios angulares contiguos a píxeles de arco para aplicar el mismo equilibrio que en texto recto.
      const gapLeft = prev ? Math.max(0, (first.startPhi - prev.endPhi) * midRadius) : undefined;
      const gapRight = next ? Math.max(0, (next.startPhi - last.endPhi) * midRadius) : undefined;
      const pads = balanceWordHighlightPads(
        maxFontSize,
        { gap: gapLeft, neighborHighlighted: Boolean(prev?.highlight) },
        { gap: gapRight, neighborHighlighted: Boolean(next?.highlight) },
      );
      const thickness = bandHeight + Math.max(4, maxFontSize * 0.14);
      const angles = ribbonAngles(first.startPhi, last.endPhi, midRadius, thickness, pads.left, pads.right);
      return {
        cx: line.centerX,
        cy: line.centerY,
        radius: midRadius,
        ...angles,
        thickness,
        color: run.color,
        opacity: 1,
      };
    }),
  );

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

  // Arcos de subrayado y tachado por palabra (marcador detrás; sólido, onda y tachado encima).
  const decorationArcs = layout.lines.flatMap((line) => curvedWordDecorationArcs(line.words, layout.upward));
  const markerArcs = decorationArcs.filter((arc) => arc.kind === "marker");
  const frontDecorationArcs = decorationArcs.filter((arc) => arc.kind !== "marker");

  /** Dibuja subrayados o tachados siguiendo el arco exacto de cada corrida de palabras. */
  const renderDecorations = (entries: typeof decorationArcs, opacity: number) => (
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
        context.setAttr("lineJoin", "round");
        for (const arc of entries) {
          context.setAttr("strokeStyle", arc.color);
          context.setAttr("lineWidth", arc.thickness);
          context.beginPath();
          if (arc.kind === "wavy") {
            const pts = curvedWavyArcPoints(arc, layout.upward);
            pts.forEach((pt, idx) => (idx === 0 ? context.moveTo(pt.x, pt.y) : context.lineTo(pt.x, pt.y)));
          } else {
            context.arc(
              arc.cx,
              arc.cy,
              arc.radius,
              toCanvasArcAngle(arc.startPhi, layout.upward),
              toCanvasArcAngle(arc.endPhi, layout.upward),
              !layout.upward,
            );
          }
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
      {markerArcs.length > 0 && renderDecorations(markerArcs, 0.36)}
      <Shape
        {...frontEffects}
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
          const glyphs = layout.lines.flatMap((line) => line.glyphs);
          if (extrusion) {
            // Proyecta la extrusión 3D en una misma dirección global (dx, dy) antes de rotar cada glifo en arco o anillo.
            const pad = Math.ceil((effects.strokeWidth ?? 0) / 2) + Math.ceil(layout.fontSize);
            paintExtrusionLayer(context, item.width, item.height, extrusion, pad, (ctx, dx, dy) => {
              ctx.textAlign = "center";
              ctx.textBaseline = "alphabetic";
              ctx.lineJoin = "round";
              (ctx as unknown as { letterSpacing?: string }).letterSpacing = "0px";
              for (const glyph of glyphs) {
                if (glyph.shadowColor === "none") continue;
                const color = glyph.shadowColor ?? extrusion.color;
                ctx.save();
                ctx.translate(glyph.x + dx, glyph.y + dy);
                ctx.rotate(glyph.rotation);
                ctx.font = canvasFontSpec(layout.family, glyph.bold, glyph.fontSize, glyph.italic);
                if (effects.strokeWidth && effects.strokeWidth > 0) {
                  ctx.strokeStyle = color;
                  ctx.lineWidth = effects.strokeWidth;
                  ctx.strokeText(glyph.char, 0, 0);
                }
                if (!hollow) {
                  ctx.fillStyle = color;
                  ctx.fillText(glyph.char, 0, 0);
                }
                ctx.restore();
              }
            });
          }
          context.setAttr("textAlign", "center");
          context.setAttr("textBaseline", "alphabetic");
          context.setAttr("letterSpacing", "0px");
          if (hollow) {
            // En modo texto hueco traza solo el contorno de cada glifo en arco, sin rellenar su interior.
            context.setAttr("lineWidth", effects.strokeWidth);
            context.setAttr("lineJoin", "round");
            for (const glyph of glyphs) {
              context.save();
              context.translate(glyph.x, glyph.y);
              context.rotate(glyph.rotation);
              context.setAttr("font", canvasFontSpec(layout.family, glyph.bold, glyph.fontSize, glyph.italic));
              context.setAttr("strokeStyle", item.design?.textOutlineColor ?? glyph.ink);
              if (layerShadowOpacity > 0) {
                context.setAttr(
                  "shadowColor",
                  wordShadowCanvasColor(glyph.shadowColor, layerShadowColor, layerShadowOpacity),
                );
              }
              context.strokeText(glyph.char, 0, 0);
              context.restore();
            }
          } else if (effects.stroke) {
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
              const fillStyle = !glyph.customInk && gradientEndpoints && gradientColors
                ? createLocalGlyphGradient(
                  context,
                  gradientEndpoints,
                  gradientColors.startColor,
                  gradientColors.endColor,
                  glyph.x,
                  glyph.y,
                  glyph.rotation,
                )
                : glyph.ink;
              context.setAttr("fillStyle", fillStyle);
              context.fillText(glyph.char, 0, 0);
              context.restore();
            }
          } else {
            for (const glyph of glyphs) {
              context.save();
              context.translate(glyph.x, glyph.y);
              context.rotate(glyph.rotation);
              context.setAttr("font", canvasFontSpec(layout.family, glyph.bold, glyph.fontSize, glyph.italic));
              const fillStyle = !glyph.customInk && gradientEndpoints && gradientColors
                ? createLocalGlyphGradient(
                  context,
                  gradientEndpoints,
                  gradientColors.startColor,
                  gradientColors.endColor,
                  glyph.x,
                  glyph.y,
                  glyph.rotation,
                )
                : glyph.ink;
              context.setAttr("fillStyle", fillStyle);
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
      {frontDecorationArcs.length > 0 && renderDecorations(frontDecorationArcs, 1)}
    </>
  );
}
