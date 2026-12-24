import { Shape } from "react-konva";
import { halftoneShadowDots, halftoneShadowLayout } from "./halftoneShadow";

/**
 * Dibuja una sombra de semitono cómic (trama de puntos en tresbolillo desplazada abajo-derecha)
 * recortada al mismo rectángulo redondeado o contorno orgánico `handDrawn` (`pathData`) de la placa.
 */
export function HalftoneRectShadow({
  x = 0,
  y = 0,
  width,
  height,
  cornerRadius = 0,
  pathData,
  strength,
  color,
}: {
  x?: number;
  y?: number;
  width: number;
  height: number;
  cornerRadius?: number;
  /** Trazo SVG opcional (ej. `handDrawnRectPath`) para que la sombra siga exactamente la forma orgánica. */
  pathData?: string;
  strength: number;
  color?: string;
}) {
  const layout = halftoneShadowLayout(strength, width, height, color);
  if (!layout) return null;
  const safeRadius = Math.max(0, Math.min(cornerRadius, Math.min(width, height) / 2));
  return (
    <Shape
      x={x + layout.offsetX}
      y={y + layout.offsetY}
      width={width}
      height={height}
      opacity={layout.opacity}
      listening={false}
      sceneFunc={(context) => {
        context.save();
        if (pathData && typeof Path2D !== "undefined") {
          // Usa el contexto 2D nativo para recortar con la misma curva SVG Path2D de la tarjeta.
          context._context.clip(new Path2D(pathData));
        } else {
          context.beginPath();
          context.roundRect(0, 0, width, height, safeRadius);
          context.clip();
        }
        context.beginPath();
        for (const dot of halftoneShadowDots(width, height, layout)) {
          context.moveTo(dot.x + layout.dotRadius, dot.y);
          context.arc(dot.x, dot.y, layout.dotRadius, 0, Math.PI * 2, false);
        }
        context.setAttr("fillStyle", layout.color);
        context.fill();
        context.restore();
      }}
    />
  );
}
