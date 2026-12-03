import { Group, Line, Rect, Shape } from "react-konva";
import type { TechStyle } from "./designs";
import type { LayerData } from "./model";

type TextureStyle = Extract<TechStyle, "techHex" | "techScan" | "techBars" | "techScope">;

/** Dibuja una textura a partir de la densidad y el grosor calculados para la caja de la capa. */
export function TechTexture({ item, style, count, stroke }: {
  item: LayerData;
  style: TextureStyle;
  count: number;
  stroke: number;
}) {
  const { width, height, ink } = item;
  const indices = Array.from({ length: count }, (_, index) => index);
  if (style === "techHex") {
    // Limita el número de filas incluso en banners altos. Las celdas conservan sus ángulos de 60°.
    const radius = Math.max(width / (Math.sqrt(3) * count), height / 90);
    const gapX = Math.sqrt(3) * radius;
    const gapY = 1.5 * radius;
    return <Group clipWidth={width} clipHeight={height}>
      <Shape width={width} height={height} stroke={ink} strokeWidth={stroke} listening={false}
        sceneFunc={(context, shape) => {
          context.beginPath();
          // Un solo dibujo evita crear un nodo de Konva por cada celda del panal.
          for (let row = 0; row <= Math.ceil(height / gapY); row++) {
            for (let column = -1; column <= Math.ceil(width / gapX); column++) {
              const x = (column + (row % 2) / 2) * gapX, y = row * gapY;
              context.moveTo(x, y - radius);
              context.lineTo(x + gapX / 2, y - radius / 2);
              context.lineTo(x + gapX / 2, y + radius / 2);
              context.lineTo(x, y + radius);
              context.lineTo(x - gapX / 2, y + radius / 2);
              context.lineTo(x - gapX / 2, y - radius / 2);
              context.closePath();
            }
          }
          context.fillStrokeShape(shape);
        }} />
    </Group>;
  }
  if (style === "techScan") {
    const step = height / count;
    // El desplazamiento de cada tramo ilumina una zona distinta mientras las líneas recorren la caja.
    return indices.map((index) => {
      const y = (index + 0.5) * step;
      const x = width * (0.08 + 0.56 * (0.5 + Math.sin(index * 1.8) / 2));
      const weight = Math.min(step * 0.45, stroke);
      return <Group key={index}>
        <Line points={[0, y, width, y]} stroke={ink} strokeWidth={weight} opacity={0.28} />
        <Line points={[x, y, x + width * 0.24, y]} stroke={ink} strokeWidth={weight} />
      </Group>;
    });
  }
  if (style === "techBars") {
    const step = width / count;
    const barWidth = Math.min(step * 0.85, Math.max(step * 0.08, stroke * 3));
    // Usa una secuencia fija de alturas para que exportar o cambiar el zoom no cambie los datos del dibujo.
    return indices.map((index) => {
      const barHeight = height * (0.31 + 0.64 * Math.abs(Math.cos(index * 1.19) * Math.sin((index + 2) * 0.91)));
      return <Rect key={index} x={(index + 0.5) * step - barWidth / 2} y={height - barHeight}
        width={barWidth} height={barHeight} fill={ink} cornerRadius={barWidth / 5} opacity={index % 3 === 0 ? 0.56 : 1} />;
    });
  }
  // Tres señales desfasadas cruzan la caja. Cada ciclo tiene suficientes muestras para conservar la curva.
  const cycles = 1 + count / 9;
  const samples = 12 + count * 4;
  return <Group clipWidth={width} clipHeight={height}>
    {[0, 1, 2].map((channel) => {
      const points = Array.from({ length: samples }, (_, index) => {
        const progress = index / (samples - 1);
        return [width * progress, height * (0.5 + Math.sin(progress * cycles * Math.PI * 2 + channel * 0.85) * (0.23 - channel * 0.035))];
      }).flat();
      return <Line key={channel} points={points} stroke={ink} strokeWidth={stroke * 1.6}
        opacity={1 - channel * 0.22} lineJoin="round" />;
    })}
  </Group>;
}
