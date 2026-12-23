import { Group, Rect } from "react-konva";
import { auroraBackgroundGeometry, auroraRgba } from "./auroraBackground";
import { linearGradientProps } from "./gradientFill";
import type { LayerData } from "./model";

/**
 * Dibuja un fondo orgánico multicolor tipo aurora / malla de luz (`style: "backgroundAurora"`).
 *
 * Combina una base degradada suave con 4 halos elípticos radiales posicionados por `design.angle`
 * y escalados por `design.balance` dentro de un grupo recortado a la caja de la capa.
 * Es 100 % determinista, rápido en tiempo real y compatible con `backdropBlur` encima.
 */
export function AuroraBackground({ item }: { item: LayerData }) {
  const { width, height } = item;
  const geo = auroraBackgroundGeometry(item);

  return (
    <Group clipWidth={width} clipHeight={height}>
      {/* Base degradada suave que da profundidad a las esquinas antes de sumar los halos de luz. */}
      <Rect
        width={width}
        height={height}
        {...linearGradientProps(width, height, geo.angle, [0, geo.baseColor, 1, geo.baseEndColor])}
      />
      {/* Cuatro halos radiales elípticos con desvanecimiento suave que componen la malla multicolor. */}
      {geo.halos.map((halo, index) => (
        <Rect
          key={index}
          x={halo.x - halo.radiusX}
          y={halo.y - halo.radiusY}
          width={100}
          height={100}
          scaleX={(halo.radiusX * 2) / 100}
          scaleY={(halo.radiusY * 2) / 100}
          fillRadialGradientStartPoint={{ x: 50, y: 50 }}
          fillRadialGradientEndPoint={{ x: 50, y: 50 }}
          fillRadialGradientStartRadius={0}
          fillRadialGradientEndRadius={50}
          fillRadialGradientColorStops={[
            0, auroraRgba(halo.color, halo.opacity),
            0.38, auroraRgba(halo.color, halo.opacity * 0.56),
            0.72, auroraRgba(halo.color, halo.opacity * 0.16),
            1, auroraRgba(halo.color, 0),
          ]}
        />
      ))}
    </Group>
  );
}
