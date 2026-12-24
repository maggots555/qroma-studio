import { Group, Shape } from "react-konva";
import { defaultHalftoneAngle, grainUnit, halftoneProgress, type EditorialPatternStyle } from "./editorialPatterns";
import type { LayerData } from "./model";

/**
 * Dibuja tramas vectoriales para carteles, invitaciones y diseño editorial en un solo trazado Konva.
 * Recibe la capa, el estilo de trama, la densidad (número base de repeticiones) y el grosor en píxeles.
 */
export function EditorialTexture({ item, style, count, stroke }: {
  item: LayerData;
  style: EditorialPatternStyle;
  count: number;
  stroke: number;
}) {
  const { width, height, ink, design } = item;
  const weight = (design?.stroke ?? 100) / 100;
  // Calcula filas proporcionales con un tope seguro para que lienzos muy altos sigan siendo ágiles.
  const rows = Math.min(60, Math.max(3, Math.round(count * height / Math.max(1, width))));
  const cellWidth = width / count;
  const cellHeight = height / rows;

  if (style === "patPolka") {
    // Lunares en tresbolillo (filas alternas desplazadas media celda), clásicos en carteles e invitaciones.
    const radius = Math.min(cellWidth, cellHeight) * Math.min(0.42, 0.22 * weight);
    return (
      <Group clipWidth={width} clipHeight={height}>
        <Shape
          width={width}
          height={height}
          fill={ink}
          listening={false}
          sceneFunc={(context, shape) => {
            context.beginPath();
            for (let row = 0; row <= rows; row++) {
              const offset = (row % 2) * cellWidth * 0.5;
              const y = (row + 0.5) * cellHeight;
              for (let col = -1; col <= count; col++) {
                const x = col * cellWidth + offset;
                context.moveTo(x + radius, y);
                context.arc(x, y, radius, 0, Math.PI * 2, false);
              }
            }
            context.fillStrokeShape(shape);
          }}
        />
      </Group>
    );
  }

  if (style === "patHalftone") {
    // Semitono cómic (Ben-Day dots): puntos en tresbolillo que crecen suavemente en la dirección de design.angle.
    const maxRadius = Math.min(cellWidth, cellHeight) * Math.min(0.48, 0.34 * weight);
    const angle = design?.angle ?? defaultHalftoneAngle;
    return (
      <Group clipWidth={width} clipHeight={height}>
        <Shape
          width={width}
          height={height}
          fill={ink}
          listening={false}
          sceneFunc={(context, shape) => {
            context.beginPath();
            for (let row = -1; row <= rows; row++) {
              const offset = (Math.abs(row) % 2) * cellWidth * 0.5;
              const y = (row + 0.5) * cellHeight;
              for (let col = -1; col <= count; col++) {
                const x = col * cellWidth + offset;
                const progress = halftoneProgress(x, y, width, height, angle);
                const radius = maxRadius * Math.pow(progress, 1.15);
                if (radius < 0.35) continue;
                context.moveTo(x + radius, y);
                context.arc(x, y, radius, 0, Math.PI * 2, false);
              }
            }
            context.fillStrokeShape(shape);
          }}
        />
      </Group>
    );
  }

  if (style === "patStripes") {
    // Rayas diagonales a 45° repetidas a lo largo de la diagonal total de la caja.
    const spacing = Math.max(4, (width + height) / Math.max(3, count * 1.4));
    const lineWidth = Math.min(spacing * 0.85, Math.max(1, stroke * 1.4));
    return (
      <Group clipWidth={width} clipHeight={height}>
        <Shape
          width={width}
          height={height}
          stroke={ink}
          strokeWidth={lineWidth}
          listening={false}
          sceneFunc={(context, shape) => {
            context.beginPath();
            for (let offset = -height; offset <= width + height; offset += spacing) {
              context.moveTo(offset, height);
              context.lineTo(offset + height, 0);
            }
            context.fillStrokeShape(shape);
          }}
        />
      </Group>
    );
  }

  if (style === "patNotebook") {
    // Cuadrícula editorial con línea vertical de margen y renglones finos.
    const step = Math.max(6, height / Math.max(3, rows));
    const marginX = Math.min(width * 0.14, step * 2.2);
    return (
      <Group clipWidth={width} clipHeight={height}>
        <Shape
          width={width}
          height={height}
          stroke={ink}
          strokeWidth={Math.max(0.8, stroke * 0.75)}
          listening={false}
          sceneFunc={(context, shape) => {
            context.beginPath();
            for (let y = step; y < height; y += step) {
              context.moveTo(0, y);
              context.lineTo(width, y);
            }
            // Una doble línea vertical evoca una hoja de libreta o programa editorial.
            context.moveTo(marginX, 0);
            context.lineTo(marginX, height);
            context.moveTo(marginX + Math.max(3, stroke * 2.2), 0);
            context.lineTo(marginX + Math.max(3, stroke * 2.2), height);
            context.fillStrokeShape(shape);
          }}
        />
      </Group>
    );
  }

  if (style === "patWaves") {
    // Ondas sinusoidales paralelas suaves. Acota los ciclos para evitar aliasing en banners muy largos y angostos.
    const waveRows = Math.max(3, Math.round(count * 0.7));
    const stepY = height / waveRows;
    const amplitude = Math.min(stepY * 0.34, height * 0.12);
    const cycles = Math.min(16, Math.max(2, Math.round(width / Math.max(24, stepY * 2.2))));
    const samples = cycles * 16;
    return (
      <Group clipWidth={width} clipHeight={height}>
        <Shape
          width={width}
          height={height}
          stroke={ink}
          strokeWidth={Math.max(1, stroke * 1.1)}
          lineJoin="round"
          listening={false}
          sceneFunc={(context, shape) => {
            context.beginPath();
            for (let row = 0; row < waveRows; row++) {
              const baseY = (row + 0.5) * stepY;
              for (let index = 0; index <= samples; index++) {
                const progress = index / samples;
                const x = progress * width;
                const y = baseY + Math.sin(progress * cycles * Math.PI * 2 + row * 0.6) * amplitude;
                if (index === 0) context.moveTo(x, y);
                else context.lineTo(x, y);
              }
            }
            context.fillStrokeShape(shape);
          }}
        />
      </Group>
    );
  }

  if (style === "patGrain") {
    // Textura sutil de grano/papel reciclado con puntos orgánicos deterministas controlados por densidad y grosor.
    const specks = Math.min(2600, Math.max(120, Math.round(count * 38)));
    const baseRadius = Math.max(0.55, Math.min(3.6, (Math.min(width, height) / 680) * 1.15 * weight));
    return (
      <Group clipWidth={width} clipHeight={height}>
        <Shape
          width={width}
          height={height}
          fill={ink}
          listening={false}
          sceneFunc={(context, shape) => {
            context.beginPath();
            for (let i = 0; i < specks; i++) {
              const x = grainUnit(i * 3 + 1) * width;
              const y = grainUnit(i * 3 + 2) * height;
              const radius = baseRadius * (0.45 + grainUnit(i * 3 + 3) * 0.95);
              context.moveTo(x + radius, y);
              context.arc(x, y, radius, 0, Math.PI * 2, false);
            }
            context.fillStrokeShape(shape);
          }}
        />
      </Group>
    );
  }

  if (style === "patPaperFiber") {
    // Fibras orgánicas cortas (curvas cuadráticas) y motas finas de papel algodón, 100 % deterministas.
    const fibers = Math.min(480, Math.max(24, Math.round(count * 8.5)));
    const specks = Math.min(900, Math.max(40, Math.round(count * 16)));
    const baseLen = Math.max(10, Math.min(46, (Math.min(width, height) / 42) * (0.75 + weight * 0.25)));
    return (
      <Group clipWidth={width} clipHeight={height}>
        <Shape
          width={width}
          height={height}
          stroke={ink}
          strokeWidth={Math.max(0.6, Math.min(2.6, stroke * 0.45))}
          lineCap="round"
          listening={false}
          sceneFunc={(context, shape) => {
            context.beginPath();
            for (let i = 0; i < fibers; i++) {
              const x = grainUnit(i * 5 + 11) * width;
              const y = grainUnit(i * 5 + 12) * height;
              const angle = grainUnit(i * 5 + 13) * Math.PI * 2;
              const len = baseLen * (0.45 + grainUnit(i * 5 + 14) * 0.9);
              const bend = (grainUnit(i * 5 + 15) - 0.5) * len * 0.45;
              const ex = x + Math.cos(angle) * len;
              const ey = y + Math.sin(angle) * len;
              const cx = (x + ex) / 2 - Math.sin(angle) * bend;
              const cy = (y + ey) / 2 + Math.cos(angle) * bend;
              context.moveTo(x, y);
              context.quadraticCurveTo(cx, cy, ex, ey);
            }
            context.fillStrokeShape(shape);
          }}
        />
        <Shape
          width={width}
          height={height}
          fill={ink}
          opacity={0.65}
          listening={false}
          sceneFunc={(context, shape) => {
            context.beginPath();
            const baseR = Math.max(0.5, Math.min(2.4, (Math.min(width, height) / 760) * 1.1 * weight));
            for (let i = 0; i < specks; i++) {
              const x = grainUnit(i * 3 + 901) * width;
              const y = grainUnit(i * 3 + 902) * height;
              const r = baseR * (0.5 + grainUnit(i * 3 + 903) * 0.85);
              context.moveTo(x + r, y);
              context.arc(x, y, r, 0, Math.PI * 2, false);
            }
            context.fillStrokeShape(shape);
          }}
        />
      </Group>
    );
  }

  // Trama de cruces minimalistas (+), ideal para carteles modernos y programas de evento.
  const arm = Math.min(cellWidth, cellHeight) * Math.min(0.32, 0.18 * weight);
  return (
    <Group clipWidth={width} clipHeight={height}>
      <Shape
        width={width}
        height={height}
        stroke={ink}
        strokeWidth={Math.max(1, stroke * 0.9)}
        lineCap="round"
        listening={false}
        sceneFunc={(context, shape) => {
          context.beginPath();
          for (let row = 0; row < rows; row++) {
            const y = (row + 0.5) * cellHeight;
            for (let col = 0; col < count; col++) {
              const x = (col + 0.5) * cellWidth;
              context.moveTo(x - arm, y);
              context.lineTo(x + arm, y);
              context.moveTo(x, y - arm);
              context.lineTo(x, y + arm);
            }
          }
          context.fillStrokeShape(shape);
        }}
      />
    </Group>
  );
}
