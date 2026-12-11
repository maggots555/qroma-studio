import { Path, Rect } from "react-konva";
import { arcPath, isArcStyle } from "./arcGeometry";
import { badgeBorderProps, isBorderedGraphicStyle, shapeBorderGeometry } from "./badgeBorder";
import { bubbleBorderInset, bubblePath, isBubbleStyle } from "./bubbleGeometry";
import { framePath, isFrameStrokeStyle } from "./frameGeometry";
import { graphics, type GraphicStyle } from "./graphics";
import { layerFlipState } from "./layerFlip";
import type { LayerData } from "./model";
import { rectBorderGeometry, rectCornerRadius } from "./rectDesign";
import { shapeShadowProps } from "./shapeShadow";
import { speedLinesPath } from "./speedLinesGeometry";

/** Convierte un color hexadecimal #rrggbb y una opacidad de 0 a 1 en una cadena rgba para Konva. */
function hexToRgba(hex: string, alpha: number) {
  const clean = hex.replace("#", "");
  const r = Number.parseInt(clean.slice(0, 2), 16) || 0;
  const g = Number.parseInt(clean.slice(2, 4), 16) || 0;
  const b = Number.parseInt(clean.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Dibuja un halo radial suave que se funde a transparente en los bordes de la caja.
 * Escala un cuadrado base de 100×100 para adaptarse de forma elíptica a cualquier ancho y alto.
 */
function SpotlightArtwork({ item }: { item: LayerData }) {
  const { width, height, color, design } = item;
  // design.balance (10 a 90 %) controla qué tan amplio y suave es el núcleo del foco de luz.
  const softness = (design?.balance ?? 40) / 100;
  const midStop = Math.min(0.82, Math.max(0.12, softness * 0.65));
  const outerStop = Math.min(0.95, Math.max(midStop + 0.08, softness + (1 - softness) * 0.45));
  return <Rect
    width={100}
    height={100}
    scaleX={width / 100}
    scaleY={height / 100}
    fillRadialGradientStartPoint={{ x: 50, y: 50 }}
    fillRadialGradientEndPoint={{ x: 50, y: 50 }}
    fillRadialGradientStartRadius={0}
    fillRadialGradientEndRadius={50}
    fillRadialGradientColorStops={[
      0, hexToRgba(color, 1),
      midStop, hexToRgba(color, 0.55),
      outerStop, hexToRgba(color, 0.16),
      1, hexToRgba(color, 0),
    ]}
  />;
}

/**
 * Dibuja las formas vectoriales del catálogo, los marcos con grosor real y el halo de luz radial.
 * Comparte el mismo renderizado entre el lienzo interactivo, la medición y la exportación PNG.
 */
export function GraphicArtwork({ item }: { item: LayerData & { style: GraphicStyle } }) {
  const { width: w, height: h, style } = item;
  if (style === "plain") {
    // El rectángulo básico admite esquinas redondeadas proporcionales (frameCut), borde opcional y sombra corta.
    const { strokeWidth, inset, stroke } = rectBorderGeometry(item);
    const radius = rectCornerRadius(item);
    return <Rect
      x={inset}
      y={inset}
      width={Math.max(1, w - inset * 2)}
      height={Math.max(1, h - inset * 2)}
      fill={item.color}
      cornerRadius={radius}
      {...(strokeWidth > 0 && { stroke, strokeWidth, lineJoin: "round" as const })}
      {...shapeShadowProps(item.shapeShadow ?? 0, w, h, { x: 1, y: 1 }, item.design?.shapeShadowColor, item.design?.shadowStyle)}
    />;
  }
  if (style === "spotlight") return <SpotlightArtwork item={item} />;
  if (style === "speedLines") {
    // Las líneas de velocidad se trazan en píxeles reales para mantener puntas afiladas en cualquier proporción.
    return <Path data={speedLinesPath(w, h, item.design)} fill={item.color} />;
  }
  if (isFrameStrokeStyle(style)) {
    // Los marcos paramétricos se calculan en píxeles reales para mantener un trazo uniforme sin deformarse.
    return <Path data={framePath(style, w, h, item.design)} fill={item.color}
      {...shapeShadowProps(item.shapeShadow ?? 0, w, h, { x: 1, y: 1 }, item.design?.shapeShadowColor, item.design?.shadowStyle)} />;
  }
  if (isBubbleStyle(style)) {
    // Los globos se calculan en píxeles reales para que la cola, las burbujas y el borde mantengan proporción.
    const rawBorder = badgeBorderProps(item);
    const inset = bubbleBorderInset(w, h, rawBorder.strokeWidth ?? 0);
    const safeStrokeWidth = inset * 2;
    const border = safeStrokeWidth > 0 ? { ...rawBorder, strokeWidth: safeStrokeWidth } : {};
    const path = bubblePath(style, w, h, item.design, inset);
    return <Path data={path} fill={item.color} {...border}
      {...shapeShadowProps(item.shapeShadow ?? 0, w, h, { x: 1, y: 1 }, item.design?.shapeShadowColor, item.design?.shadowStyle)} />;
  }
  const graphic = graphics[style];
  // Los arcos usan sus ajustes guardados. Cada forma escala su trazado a la caja de la capa.
  const path = isArcStyle(style) ? arcPath(style, item.design) : graphic.path;
  // Las formas rellenas compatibles y stickers de reacción admiten borde cómic en píxeles reales sin deformarse al escalar.
  const { strokeWidth: safeStrokeWidth, inset, stroke } = isBorderedGraphicStyle(style)
    ? shapeBorderGeometry(item)
    : { strokeWidth: 0, inset: 0, stroke: undefined };
  const scaleX = Math.max(1, w - inset * 2) / graphic.width;
  const scaleY = Math.max(1, h - inset * 2) / graphic.height;
  // Aplica espejo horizontal y/o vertical alrededor del centro interior de la forma sin desacomodar su borde ni su sombra.
  const { flipX, flipY } = layerFlipState(item);
  const signedScaleX = flipX ? -scaleX : scaleX;
  const signedScaleY = flipY ? -scaleY : scaleY;
  // La forma está ampliada para llenar la capa. La sombra se calcula en píxeles del anuncio y se compensa esa escala.
  return <Path
    data={path}
    x={flipX ? w - inset : inset}
    y={flipY ? h - inset : inset}
    fill={item.color}
    scaleX={signedScaleX}
    scaleY={signedScaleY}
    {...(safeStrokeWidth > 0 && {
      stroke,
      strokeWidth: safeStrokeWidth,
      lineJoin: "round" as const,
      strokeScaleEnabled: false,
    })}
    {...shapeShadowProps(item.shapeShadow ?? 0, w, h, { x: signedScaleX, y: signedScaleY }, item.design?.shapeShadowColor, item.design?.shadowStyle)}
  />;
}
