import { Group, Path } from "react-konva";
import { borderStrokePaintProps } from "./borderGradient";
import { shapeFillProps } from "./gradientFill";
import type { LayerData } from "./model";
import { ratingStarsGeometry, ratingStarUnitPath } from "./ratingStarsGeometry";
import { shapeShadowProps } from "./shapeShadow";

/**
 * Dibuja la fila paramétrica de estrellas de calificación (`style: "ratingStars"`) en Konva.
 *
 * Soporta estrellas vacías (`design.trackColor`), llenas (`color` o degradado), medias estrellas
 * exactas mediante recorte horizontal (`clipWidth`), sombra corta y borde sólido/degradado/discontinuo.
 */
export function RatingStarsArtwork({ item, reveal = 1 }: { item: LayerData; reveal?: number }) {
  const geo = ratingStarsGeometry(item, reveal);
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
      {geo.stars.map((star) => {
        const scale = star.size / 100;
        const fillProps = shapeFillProps(item, 100, 100);
        const strokeProps = geo.strokeWidth > 0
          ? {
            ...borderStrokePaintProps(item, 100, 100, geo.stroke),
            strokeWidth: geo.strokeWidth,
            lineJoin: "round" as const,
            strokeScaleEnabled: false,
            ...(geo.dash ? { dash: geo.dash, lineCap: "round" as const } : {}),
          }
          : null;

        return (
          <Group key={star.index} x={star.x} y={star.y}>
            {/* Estrella base en color vacío (visible en estrellas vacías o en la mitad derecha de una media estrella). */}
            {star.fraction < 1 && (
              <Path
                data={ratingStarUnitPath}
                scaleX={scale}
                scaleY={scale}
                fill={geo.trackColor}
                {...shadow}
              />
            )}
            {/* Estrella llena completa o recortada exactamente al porcentaje `star.fraction` (p. ej. 0.5). */}
            {star.fraction >= 1 ? (
              <Path
                data={ratingStarUnitPath}
                scaleX={scale}
                scaleY={scale}
                {...fillProps}
                {...shadow}
              />
            ) : star.fraction > 0 ? (
              <Group clipX={0} clipY={0} clipWidth={star.size * star.fraction} clipHeight={star.size}>
                <Path
                  data={ratingStarUnitPath}
                  scaleX={scale}
                  scaleY={scale}
                  {...fillProps}
                />
              </Group>
            ) : null}
            {/* Contorno opcional encima de pista y relleno para que nunca se corte en medias estrellas. */}
            {strokeProps && (
              <Path
                data={ratingStarUnitPath}
                scaleX={scale}
                scaleY={scale}
                {...strokeProps}
              />
            )}
          </Group>
        );
      })}
    </Group>
  );
}
