import { useMemo } from "react";
import { Group, Rect, Shape } from "react-konva";
import { borderStrokePaintProps } from "./borderGradient";
import type { LayerData } from "./model";
import { qrCodeGeometry } from "./qrCodeGeometry";
import { shapeShadowProps } from "./shapeShadow";

/**
 * Dibuja un código QR vectorial real (`kind: "graphic"`, `style: "qrCode"`) en Konva.
 *
 * Pinta la tarjeta de fondo con su zona de silencio (sombra y borde opcionales) y todos los módulos
 * de la matriz ISO/IEC 18004 dentro de un único `<Shape>` Canvas 2D para mantener excelente rendimiento
 * incluso en códigos densos de versión 10 (57×57 módulos).
 */
export function QrCodeArtwork({ item }: { item: LayerData }) {
  const geom = useMemo(
    () => qrCodeGeometry(item),
    [
      item.width,
      item.height,
      item.color,
      item.ink,
      item.text,
      item.design?.trackColor,
      item.design?.frameCut,
      item.design?.badgeBorderWidth,
      item.design?.badgeBorderColor,
      item.design?.badgeBorderEndColor,
      item.design?.badgeBorderDash,
      item.design?.angle,
    ],
  );
  const shadow = shapeShadowProps(
    item.shapeShadow ?? 0,
    item.width,
    item.height,
    { x: 1, y: 1 },
    item.design?.shapeShadowColor,
    item.design?.shadowStyle,
  );

  return (
    <Group>
      {/* Tarjeta exterior con zona de silencio que asegura lectura sobre cualquier fotografía o fondo. */}
      <Rect
        x={geom.cardX}
        y={geom.cardY}
        width={geom.cardWidth}
        height={geom.cardHeight}
        fill={geom.background}
        cornerRadius={geom.cardRadius}
        {...(geom.strokeWidth > 0 && {
          ...borderStrokePaintProps(item, geom.cardWidth, geom.cardHeight, geom.stroke),
          strokeWidth: geom.strokeWidth,
          lineJoin: "round" as const,
          ...(geom.dash ? { dash: geom.dash, lineCap: "round" as const } : {}),
        })}
        {...shadow}
      />
      {/* Matriz QR trazada en un único camino Canvas 2D con micro-solape antialias para eliminar costuras entre celdas. */}
      <Shape
        width={item.width}
        height={item.height}
        listening={false}
        sceneFunc={(context) => {
          const { matrix, originX, originY, modulePx, foreground } = geom;
          // Un solape mínimo de 0.35 px (o 6 % del módulo) sella las uniones subpíxel en miniaturas y escalados.
          const overlap = Math.min(0.6, Math.max(0.35, modulePx * 0.06));
          context.save();
          context.beginPath();
          for (let row = 0; row < matrix.size; row += 1) {
            const y = originY + row * modulePx;
            const line = matrix.modules[row];
            for (let col = 0; col < matrix.size; col += 1) {
              if (!line[col]) continue;
              // Solo extiende el borde hacia módulos vecinos oscuros para conservar el ancho exacto frente a celdas claras.
              const extendRight = col + 1 < matrix.size && line[col + 1] ? overlap : 0;
              const extendBottom = row + 1 < matrix.size && matrix.modules[row + 1][col] ? overlap : 0;
              context.rect(originX + col * modulePx, y, modulePx + extendRight, modulePx + extendBottom);
            }
          }
          context.setAttr("fillStyle", foreground);
          context.fill();
          context.restore();
        }}
      />
    </Group>
  );
}
