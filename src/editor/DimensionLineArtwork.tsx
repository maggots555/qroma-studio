import { useMemo } from "react";
import Konva from "konva";
import { Group, Line, Text } from "react-konva";
import { dimensionLabelMinFontSize, dimensionLineGeometry } from "./dimensionLineGeometry";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { shapeShadowProps } from "./shapeShadow";

/**
 * Mide el texto real de la cota con Konva y, si no cabe en `maxGap`, reduce la letra de forma proporcional
 * (sin bajar de `dimensionLabelMinFontSize`) para que la medida jamás se corte a media palabra.
 */
function measureFittedDimensionLabel(
  label: string,
  fontFamily: string,
  fontStyle: string,
  baseFontSize: number,
  maxGap: number,
): { fontSize: number; labelGap: number } {
  const probe = new Konva.Text({
    text: label,
    fontFamily,
    fontStyle,
    fontSize: baseFontSize,
    wrap: "none",
  });
  try {
    const pad = (size: number) => Math.max(8, size * 0.65);
    let fontSize = baseFontSize;
    let measuredWidth = probe.measureSize(label).width;
    if (maxGap > 0 && measuredWidth + pad(fontSize) > maxGap) {
      // Calcula el tamaño ajustado restando el respiro lateral y vuelve a medir para evitar ruido de kerning.
      const ratio = Math.max(0.1, (maxGap - pad(dimensionLabelMinFontSize)) / Math.max(1, measuredWidth));
      fontSize = Math.max(dimensionLabelMinFontSize, Math.min(baseFontSize, Math.floor(baseFontSize * ratio * 10) / 10));
      probe.fontSize(fontSize);
      measuredWidth = probe.measureSize(label).width;
      if (measuredWidth + pad(fontSize) > maxGap && fontSize > dimensionLabelMinFontSize) {
        fontSize = Math.max(dimensionLabelMinFontSize, fontSize - 0.5);
        probe.fontSize(fontSize);
        measuredWidth = probe.measureSize(label).width;
      }
    }
    return { fontSize, labelGap: Math.min(maxGap, measuredWidth + pad(fontSize)) };
  } finally {
    probe.destroy();
  }
}

/**
 * Dibuja la línea de cota / medida arquitectónica (`style: "dimensionLine"`) en Konva.
 * Comparte el mismo cálculo geométrico entre pantalla, medición y exportación PNG:
 * topes perpendiculares, doble flecha, trazo partido exacto y etiqueta centrada opcional (`item.text`).
 */
export function DimensionLineArtwork({ item, strokeReveal = 1 }: { item: LayerData; strokeReveal?: number }) {
  const baseGeo = dimensionLineGeometry(item);
  const fontFamily = canvasFont(item.font);
  const fontStyle = item.bold ? "bold" : "normal";
  const fitted = useMemo(
    () => baseGeo.label
      ? measureFittedDimensionLabel(baseGeo.label, fontFamily, fontStyle, baseGeo.fontSize, baseGeo.maxGap)
      : undefined,
    [baseGeo.label, baseGeo.fontSize, baseGeo.maxGap, fontFamily, fontStyle],
  );
  const geo = fitted ? dimensionLineGeometry(item, fitted) : baseGeo;
  const shadow = shapeShadowProps(
    item.shapeShadow ?? 0,
    item.width,
    item.height,
    { x: 1, y: 1 },
    item.design?.shapeShadowColor,
    item.design?.shadowStyle,
  );
  const labelWidth = Math.max(20, geo.maxGap > 0 ? Math.min(geo.maxGap, geo.labelGap + 2) : geo.labelGap);
  const labelHeight = geo.fontSize * 1.35;
  // La medida usa `item.ink` si contrasta; como respaldo hereda el color de trazo.
  const labelFill = item.ink || item.color;

  const safeReveal = Math.max(0, Math.min(1, Number.isFinite(strokeReveal) ? strokeReveal : 1));
  if (safeReveal <= 0.001) return null;
  const horizontal = item.width >= item.height;
  // Durante `drawStroke`, la cota se extiende progresivamente a lo largo de su eje principal.
  const revealClip = safeReveal < 1
    ? (horizontal
        ? { clipX: 0, clipY: 0, clipWidth: item.width * safeReveal, clipHeight: item.height }
        : { clipX: 0, clipY: 0, clipWidth: item.width, clipHeight: item.height * safeReveal })
    : {};

  return (
    <Group {...revealClip}>
      {/* Topes perpendiculares en ambos extremos de la cota. */}
      {geo.ticks.map((points, idx) => (
        <Line
          key={`tick-${idx}`}
          points={points}
          stroke={item.color}
          strokeWidth={geo.strokeWidth}
          lineCap="round"
          {...shadow}
        />
      ))}
      {/* Trazo principal partido en el centro cuando hay una etiqueta de medida. */}
      {geo.shaftSegments.map((points, idx) => (
        <Line
          key={`shaft-${idx}`}
          points={points}
          stroke={item.color}
          strokeWidth={geo.strokeWidth}
          lineCap="round"
          {...shadow}
        />
      ))}
      {/* Puntas de flecha triangulares orientadas hacia los topes exteriores. */}
      {geo.arrows.map((points, idx) => (
        <Line
          key={`arrow-${idx}`}
          points={points}
          closed
          fill={item.color}
          stroke={item.color}
          strokeWidth={Math.max(1, geo.strokeWidth * 0.35)}
          lineJoin="round"
          {...shadow}
        />
      ))}
      {/* Medida centrada opcional (girada -90° en cotas verticales); si ni a tamaño mínimo cabe, trunca con elipsis. */}
      {geo.label && geo.maxGap > 10 && (
        <Text
          x={geo.labelCenter.x}
          y={geo.labelCenter.y}
          offsetX={labelWidth / 2}
          offsetY={labelHeight / 2}
          rotation={geo.labelCenter.rotation}
          width={labelWidth}
          height={labelHeight}
          text={geo.label}
          fontFamily={fontFamily}
          fontSize={geo.fontSize}
          fontStyle={fontStyle}
          fill={labelFill}
          align="center"
          verticalAlign="middle"
          wrap="none"
          ellipsis
          listening={false}
        />
      )}
    </Group>
  );
}
