import { useEffect, useMemo, useState } from "react";
import { Group, Image as CanvasImage, Rect, Shape } from "react-konva";
import { borderStrokePaintProps } from "./borderGradient";
import type { LayerData } from "./model";
import { loadImage, type Bitmap } from "./photoRender";
import { drawQrMatrix } from "./qrCodeDraw";
import { qrCodeGeometry } from "./qrCodeGeometry";
import { shapeShadowProps } from "./shapeShadow";

/**
 * Calcula la caja `contain` para centrar la imagen del logo dentro de un cuadrado de `boxSize × boxSize`
 * sin deformar su relación de aspecto original.
 */
function logoContainBox(
  image: Bitmap,
  boxX: number,
  boxY: number,
  boxSize: number,
) {
  const natW = image instanceof HTMLImageElement ? image.naturalWidth : image.width;
  const natH = image instanceof HTMLImageElement ? image.naturalHeight : image.height;
  if (!(natW > 0) || !(natH > 0)) return { x: boxX, y: boxY, width: boxSize, height: boxSize };
  const scale = Math.min(boxSize / natW, boxSize / natH);
  const width = natW * scale;
  const height = natH * scale;
  return {
    x: boxX + (boxSize - width) / 2,
    y: boxY + (boxSize - height) / 2,
    width,
    height,
  };
}

/**
 * Dibuja un código QR vectorial real (`kind: "graphic"`, `style: "qrCode"`) en Konva.
 *
 * Pinta la tarjeta de fondo con su zona de silencio (sombra y borde opcionales), todos los módulos
 * de la matriz ISO/IEC 18004 (cuadrados, redondeados o puntos circulares) dentro de un único `<Shape>`
 * Canvas 2D y, si `design.qrLogoAssetId` está activo, la ventana limpia central con el logo encajado.
 */
export function QrCodeArtwork({
  item,
  logoImage: providedLogo,
}: {
  item: LayerData;
  /** Bitmap precargado por `withRenderedScene` en exportaciones PNG y mediciones MCP. */
  logoImage?: Bitmap | null;
}) {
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
      item.design?.qrDotStyle,
      item.design?.qrLogoAssetId,
      item.design?.qrLogoSize,
      item.design?.qrLogoShape,
      item.design?.badgeBorderWidth,
      item.design?.badgeBorderColor,
      item.design?.badgeBorderEndColor,
      item.design?.badgeBorderDash,
      item.design?.angle,
    ],
  );
  const logoAssetId = geom.logo?.assetId ?? null;
  const [loadedLogo, setLoadedLogo] = useState<{ id: string; image: Bitmap | null } | null>(null);

  useEffect(() => {
    if (providedLogo || !logoAssetId) return;
    let alive = true;
    loadImage(logoAssetId)
      .then((image) => {
        if (alive) setLoadedLogo({ id: logoAssetId, image });
      })
      .catch(() => {
        if (alive) setLoadedLogo({ id: logoAssetId, image: null });
      });
    return () => {
      alive = false;
    };
  }, [logoAssetId, providedLogo]);

  const activeLogo = providedLogo ?? (loadedLogo?.id === logoAssetId ? loadedLogo.image : null);
  const shadow = shapeShadowProps(
    item.shapeShadow ?? 0,
    item.width,
    item.height,
    { x: 1, y: 1 },
    item.design?.shapeShadowColor,
    item.design?.shadowStyle,
  );
  const logoBox = geom.logo && activeLogo
    ? logoContainBox(activeLogo, geom.logo.logoX, geom.logo.logoY, geom.logo.logoSize)
    : null;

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
      {/* Matriz QR dibujada en un único `<Shape>` ligero para todos los estilos de módulo. */}
      <Shape
        width={item.width}
        height={item.height}
        listening={false}
        sceneFunc={(context) => drawQrMatrix(context, geom)}
      />
      {/* Ventana limpia central y logo encajado con recorte circular o redondeado. */}
      {geom.logo && (
        <Group listening={false}>
          <Rect
            x={geom.logo.holeX}
            y={geom.logo.holeY}
            width={geom.logo.holeSize}
            height={geom.logo.holeSize}
            fill={geom.background}
            cornerRadius={geom.logo.holeRadius}
          />
          {activeLogo && logoBox && (
            <Group
              clipFunc={(ctx) => {
                ctx.beginPath();
                ctx.roundRect(
                  geom.logo!.holeX,
                  geom.logo!.holeY,
                  geom.logo!.holeSize,
                  geom.logo!.holeSize,
                  geom.logo!.holeRadius,
                );
                ctx.closePath();
              }}
            >
              <CanvasImage
                image={activeLogo}
                x={logoBox.x}
                y={logoBox.y}
                width={logoBox.width}
                height={logoBox.height}
              />
            </Group>
          )}
        </Group>
      )}
    </Group>
  );
}
