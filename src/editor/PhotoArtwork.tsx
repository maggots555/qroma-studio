import { useEffect, useMemo, useRef, useState } from "react";
import { Group, Image as CanvasImage, Rect, Shape, Text } from "react-konva";
import { ContactShadow } from "./ContactShadow";
import { clippedBorderDashPattern, shapeBorderGeometry } from "./badgeBorder";
import { borderGradientAngleOf, borderStrokePaintProps } from "./borderGradient";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { photoCropBox } from "./photoCrop";
import { decorativePhotoLayout, isDecorativePhotoFrame } from "./photoDecorativeFrames";
import { photoDuotoneProps, type PhotoDuotone } from "./photoDuotone";
import { photoFadeProps } from "./photoFade";
import { photoFrameClip } from "./photoFrame";
import { photoFramePaperColor } from "./photoFramePaper";
import { reflectionSettings, renderReflectionSurface } from "./photoReflection";
import { renderFramedPhotoSurface, renderStickerSurface, type Bitmap } from "./photoRender";
import { photoShadowKonvaProps, photoShadowNeedsFrameBuffer, photoShadowProps } from "./photoShadow";
import {
  photoOverlayProps,
  photoStickerInset,
  photoStickerProps,
  photoToneAdjustments,
  type PhotoFilter,
  type PhotoOverlay,
  type PhotoToneAdjustments,
} from "./photoStyle";
import { photoVignetteProps } from "./photoVignette";
import { photoUsesFramedBlur, shapeBlurRadius } from "./shapeBlur";
import { shapeShadowProps } from "./shapeShadow";
import { photoBitmapNodeName } from "./usePhotoCropGesture";

/**
 * Ajusta la foto a su caja y aplica el zoom sobre esa escala base. La posición decide qué zona
 * queda visible. La sombra de apoyo se dibuja detrás del producto, en el mismo marco.
 * El reflejo usa la franja inferior de la caja y se desvanece suavemente hacia transparente.
 * Cuando el borde tipo sticker está activo, rodea la silueta real de PNG recortados o el borde
 * del marco geométrico sin salirse de la caja de la capa.
 */
export function PhotoArtwork({
  item: l,
  image,
  failed = false,
}: {
  item: LayerData;
  image: Bitmap | null;
  failed?: boolean;
}) {
  const clipFunc = photoFrameClip(l);
  const framePaperColor = photoFramePaperColor(l);
  const decorativeFrame = l.kind === "photo" && isDecorativePhotoFrame(l.style) ? l.style : null;
  const box = image ? photoCropBox(l, image) : null;
  // En Polaroid y película 35 mm encuadra la foto sobre su ventana interior para centrar bien el sujeto.
  const windowBox = useMemo(() => {
    if (!image || !box || !decorativeFrame) return null;
    const { window: win } = decorativePhotoLayout(decorativeFrame, l.width, box.height);
    return photoCropBox({ ...l, width: win.width, height: win.height, reflection: false }, image);
  }, [image, box?.height, decorativeFrame, l]);
  // El espejo horizontal y vertical solo aplica a capas de foto, nunca a un logo con imagen.
  const flipped = l.kind === "photo" && Boolean(l.design?.flip);
  const flippedY = l.kind === "photo" && Boolean(l.design?.flipY);
  const sticker = photoStickerProps(l);
  const stickerPad = photoStickerInset(l);
  const usesCutoutSticker = stickerPad > 0;
  const photoShadow = photoShadowProps(l);
  const photoFade = photoFadeProps(l);
  const photoVignette = photoVignetteProps(l);
  const framedBlur = photoUsesFramedBlur(l) ? shapeBlurRadius(l) : 0;
  const cardBorderGeom = useMemo(() => {
    if (!box || l.kind !== "photo") return null;
    const geom = shapeBorderGeometry({ ...l, height: box.height });
    if (!(geom.strokeWidth > 0) || !geom.stroke) return null;
    // En marcos geométricos el trazo se dibuja al doble de grosor dentro del clip: compensa el hueco de guiones/puntos.
    const dash = clipFunc
      ? clippedBorderDashPattern(l.design?.badgeBorderDash, geom.strokeWidth)
      : geom.dash;
    return {
      width: geom.strokeWidth,
      color: geom.stroke,
      endColor: l.design?.badgeBorderEndColor,
      angle: borderGradientAngleOf(l),
      dash,
    };
  }, [box?.height, clipFunc, l.kind, l.style, l.assetId, l.width, l.ink, l.design?.badgeBorderWidth, l.design?.badgeBorderColor, l.design?.badgeBorderEndColor, l.design?.badgeBorderDash, l.design?.angle]);
  const cardShadow = useMemo(() => {
    if (!box || l.kind !== "photo" || !(l.shapeShadow && l.shapeShadow > 0)) return null;
    const props = shapeShadowProps(
      l.shapeShadow,
      l.width,
      box.height,
      { x: 1, y: 1 },
      l.design?.shapeShadowColor,
      l.design?.shadowStyle,
    );
    return Object.keys(props).length ? props : null;
  }, [box?.height, l.kind, l.shapeShadow, l.width, l.design?.shapeShadowColor, l.design?.shadowStyle]);
  const usesFramedShadow = Boolean(photoShadow && photoShadowNeedsFrameBuffer(l));
  // La sombra corta, el desvanecimiento, el viñeteado, el blur enmarcado y los marcos decorativos comparten el mismo lienzo auxiliar.
  const usesFramedBuffer = usesFramedShadow || Boolean(cardShadow) || Boolean(photoFade) || Boolean(photoVignette) || framedBlur > 0 || Boolean(decorativeFrame);

  // En modo contain sin marco geométrico, reserva el grosor del sticker dentro de la caja para no recortarlo.
  const cutoutFrame = useMemo(() => {
    if (!box || !usesCutoutSticker) return null;
    return {
      ...l,
      width: Math.max(1, l.width - stickerPad * 2),
      height: Math.max(1, box.height - stickerPad * 2),
      reflection: false,
    };
  }, [box?.height, usesCutoutSticker, l, stickerPad]);

  const cutoutBox = useMemo(() => {
    if (!image || !cutoutFrame) return null;
    return photoCropBox(cutoutFrame, image);
  }, [image, cutoutFrame]);

  // Memoriza el lienzo auxiliar del sticker para regenerarlo solo si cambian imagen, caja o grosor/color.
  const stickerSurface = useMemo(() => {
    if (!image || !cutoutBox || !sticker || !usesCutoutSticker) return null;
    return renderStickerSurface(
      image,
      cutoutBox.width,
      cutoutBox.imageHeight,
      sticker.width,
      sticker.color,
    );
  }, [image, cutoutBox?.width, cutoutBox?.imageHeight, sticker?.width, sticker?.color, usesCutoutSticker]);

  // Pre-recorta la foto en un lienzo auxiliar cuando lleva sombra enmarcada, desvanecimiento de borde
  // o desenfoque con bordes sellados, asegurando coordenadas exactas del marco visible.
  const framedCanvas = useMemo(() => {
    if (!image || !box || !usesFramedBuffer) return null;
    const source = stickerSurface?.canvas ?? image;
    const activeBox = windowBox ?? cutoutBox ?? box;
    const drawX = activeBox.x;
    const drawY = activeBox.y;
    const drawWidth = !windowBox && cutoutBox && stickerSurface ? cutoutBox.width + stickerSurface.pad * 2 : activeBox.width;
    const drawHeight = !windowBox && cutoutBox && stickerSurface ? cutoutBox.imageHeight + stickerSurface.pad * 2 : activeBox.imageHeight;
    return renderFramedPhotoSurface(source, {
      frameWidth: l.width,
      frameHeight: box.height,
      drawX,
      drawY,
      drawWidth,
      drawHeight,
      flipX: flipped,
      flipY: flippedY,
      clipFunc: clipFunc ? (ctx) => clipFunc(ctx as unknown as Parameters<NonNullable<typeof clipFunc>>[0]) : undefined,
      borderSticker: sticker && (clipFunc || l.fit === "cover")
        ? { width: sticker.width, color: sticker.color, isCoverPlain: !clipFunc && l.fit === "cover" }
        : null,
      cardBorder: cardBorderGeom,
      blur: framedBlur,
      vignette: photoVignette,
      fade: photoFade,
      decorativeFrame,
      framePaperColor,
    });
  }, [
    image, stickerSurface, usesFramedBuffer, decorativeFrame, framePaperColor, l.width, l.fit,
    box?.height, box?.x, box?.y, box?.width, box?.imageHeight,
    windowBox?.x, windowBox?.y, windowBox?.width, windowBox?.imageHeight,
    cutoutBox?.x, cutoutBox?.y, cutoutBox?.width, cutoutBox?.imageHeight,
    flipped, flippedY, clipFunc, sticker?.width, sticker?.color, cardBorderGeom,
    framedBlur, photoVignette?.strength, photoFade?.side, photoFade?.amount,
  ]);

  const reflection = reflectionSettings(l);
  const reflectionHeight = box ? Math.max(0, l.height - box.height) : 0;
  // Memoriza el lienzo auxiliar del reflejo para regenerarlo solo cuando cambia la imagen, el encuadre o sus ajustes.
  const reflectionCanvas = useMemo(() => {
    if (!image || !box || !reflection.enabled || !(reflectionHeight > 0)) return null;
    const source = stickerSurface?.canvas ?? image;
    const drawX = cutoutBox ? cutoutBox.x : box.x;
    const drawY = cutoutBox ? cutoutBox.y : box.y;
    const drawWidth = cutoutBox && stickerSurface ? cutoutBox.width + stickerSurface.pad * 2 : box.width;
    const drawHeight = cutoutBox && stickerSurface ? cutoutBox.imageHeight + stickerSurface.pad * 2 : box.imageHeight;
    return renderReflectionSurface(source, {
      width: l.width,
      height: reflectionHeight,
      x: drawX,
      y: flippedY ? drawY : box.height - drawY,
      imageWidth: drawWidth,
      imageHeight: drawHeight,
      opacity: reflection.opacity,
      flipY: flippedY,
    });
  }, [
    image,
    stickerSurface,
    cutoutBox?.x,
    cutoutBox?.y,
    cutoutBox?.width,
    cutoutBox?.imageHeight,
    box?.x,
    box?.y,
    box?.width,
    box?.imageHeight,
    box?.height,
    l.width,
    reflectionHeight,
    reflection.enabled,
    reflection.opacity,
    flippedY,
  ]);

  // La caja temporal usa grises neutros y texto oscuro para distinguirse de una foto cargada.
  if (!image || !box) {
    return (
      <Group clipFunc={clipFunc}>
        <Rect
          width={l.width}
          height={l.height}
          fill="#e2e8f0"
          dash={[7, 6]}
          stroke="#64748b"
        />
        <Text
          width={l.width}
          height={l.height}
          align="center"
          verticalAlign="middle"
          text={
            failed
              ? "Imagen no disponible"
              : l.assetId
                ? "Cargando imagen…"
                : "Agregar imagen"
          }
          fill="#334155"
          fontFamily={canvasFont("Arial")}
          fontSize={Math.max(12, Math.min(28, l.width / 12))}
        />
      </Group>
    );
  }

  const shadowProps = photoShadowKonvaProps(photoShadow);
  // En recortes plain + contain sin zoom ni reflejo, evita recortar la caja para que el blur de la sombra no se corte.
  const openShadowBounds = Boolean(photoShadow && !usesFramedShadow);

  if (usesFramedBuffer && framedCanvas) {
    // Si la foto activa sombra de tarjeta y sombra de silueta a la vez, dibuja la de tarjeta detrás sin anular ninguna.
    const primaryShadow = photoShadow ? shadowProps : (cardShadow ?? {});
    return (
      <Group>
        <Group clipWidth={l.width} clipHeight={l.height} clipFunc={clipFunc}>
          <Group x={flipped ? l.width : 0} scaleX={flipped ? -1 : 1}>
            <Group clipWidth={l.width} clipHeight={box.height}>
              {cutoutFrame ? (
                <Group x={stickerPad} y={stickerPad}>
                  <ContactShadow item={cutoutFrame} image={image} />
                </Group>
              ) : (
                <ContactShadow item={l} image={image} />
              )}
            </Group>
            {reflectionCanvas && (
              <CanvasImage
                image={reflectionCanvas}
                y={box.height}
                width={l.width}
                height={reflectionHeight}
              />
            )}
          </Group>
        </Group>
        {cardShadow && photoShadow && (
          <CanvasImage
            image={framedCanvas}
            width={l.width}
            height={box.height}
            listening={false}
            {...cardShadow}
          />
        )}
        <CanvasImage
          name={photoBitmapNodeName}
          image={framedCanvas}
          width={l.width}
          height={box.height}
          {...primaryShadow}
        />
      </Group>
    );
  }

  return (
    <Group
      clipWidth={openShadowBounds ? undefined : l.width}
      clipHeight={openShadowBounds ? undefined : l.height}
      clipFunc={clipFunc}
    >
      {/* El espejo horizontal invierte foto, sombra de apoyo, borde troquelado y reflejo juntos dentro del marco. */}
      <Group x={flipped ? l.width : 0} scaleX={flipped ? -1 : 1}>
        <Group
          clipWidth={openShadowBounds ? undefined : l.width}
          clipHeight={openShadowBounds ? undefined : box.height}
        >
          {framePaperColor && (
            // Rellena el marco recortado con color de papel para que la silueta se vea aunque la foto tenga transparencia.
            <Rect
              width={l.width}
              height={box.height}
              fill={framePaperColor}
              listening={false}
            />
          )}
          {cutoutFrame ? (
            // Alinea la sombra de apoyo con el área interior reservada cuando el borde sticker está activo.
            <Group x={stickerPad} y={stickerPad}>
              <ContactShadow item={cutoutFrame} image={image} />
            </Group>
          ) : (
            <ContactShadow item={l} image={image} />
          )}
          {/* El espejo vertical invierte la foto y su borde troquelado dejando la sombra de apoyo y el reflejo abajo. */}
          <Group y={flippedY ? box.height : 0} scaleY={flippedY ? -1 : 1}>
            {stickerSurface && cutoutBox ? (
              <CanvasImage
                name={photoBitmapNodeName}
                image={stickerSurface.canvas}
                x={cutoutBox.x}
                y={cutoutBox.y}
                width={cutoutBox.width + stickerSurface.pad * 2}
                height={cutoutBox.imageHeight + stickerSurface.pad * 2}
                {...shadowProps}
              />
            ) : (
              <CanvasImage
                name={photoBitmapNodeName}
                image={image}
                x={box.x}
                y={box.y}
                width={box.width}
                height={box.imageHeight}
                {...shadowProps}
              />
            )}
          </Group>
        </Group>
        {reflectionCanvas && (
          <CanvasImage
            image={reflectionCanvas}
            y={box.height}
            width={l.width}
            height={reflectionHeight}
          />
        )}
      </Group>
      {sticker && !clipFunc && l.fit === "cover" && (
        // En fotos rectangulares cubiertas, dibuja el borde sticker por dentro de la caja.
        <Rect
          x={sticker.width / 2}
          y={sticker.width / 2}
          width={Math.max(1, l.width - sticker.width)}
          height={Math.max(1, box.height - sticker.width)}
          stroke={sticker.color}
          strokeWidth={sticker.width}
          listening={false}
        />
      )}
      {sticker && clipFunc && (
        // El grupo padre recorta la mitad exterior del trazo, dejando el grosor exacto del sticker hacia adentro.
        <Shape
          width={l.width}
          height={l.height}
          stroke={sticker.color}
          strokeWidth={sticker.width * 2}
          lineJoin="round"
          listening={false}
          sceneFunc={(context, shape) => {
            context.beginPath();
            clipFunc(context);
            context.strokeShape(shape);
          }}
        />
      )}
      {cardBorderGeom && !clipFunc && (
        // Dibuja el borde de tarjeta (sólido o degradado) hacia adentro del marco rectangular respetando el reflejo.
        <Rect
          x={cardBorderGeom.width / 2}
          y={cardBorderGeom.width / 2}
          width={Math.max(1, l.width - cardBorderGeom.width)}
          height={Math.max(1, box.height - cardBorderGeom.width)}
          {...borderStrokePaintProps(l, Math.max(1, l.width - cardBorderGeom.width), Math.max(1, box.height - cardBorderGeom.width), cardBorderGeom.color)}
          strokeWidth={cardBorderGeom.width}
          lineJoin="round"
          dash={cardBorderGeom.dash}
          lineCap={cardBorderGeom.dash ? "round" : undefined}
          listening={false}
        />
      )}
      {cardBorderGeom && clipFunc && (
        // En marcos geométricos el clip recorta la mitad exterior del trazo doble, dejando el grosor exacto adentro.
        <Shape
          width={l.width}
          height={l.height}
          {...borderStrokePaintProps(l, l.width, box.height, cardBorderGeom.color)}
          strokeWidth={cardBorderGeom.width * 2}
          lineJoin="round"
          dash={cardBorderGeom.dash}
          lineCap={cardBorderGeom.dash ? "round" : undefined}
          listening={false}
          sceneFunc={(context, shape) => {
            context.beginPath();
            clipFunc(context);
            context.strokeShape(shape);
          }}
        />
      )}
    </Group>
  );
}

/** Carga la combinación de foto, máscara, mejora, acabado, tono básico y velo de esta capa mientras espera. */
export function PhotoLayer({
  item: l,
  load,
  onReady,
}: {
  item: LayerData;
  load: (
    id: string,
    mask: string | null,
    enhance: boolean,
    filter?: PhotoFilter,
    overlay?: PhotoOverlay | null,
    duotone?: PhotoDuotone | null,
    tone?: Partial<PhotoToneAdjustments> | null,
  ) => Promise<Bitmap>;
  /** Aviso opcional al terminar de decodificar la imagen (usado por máscaras tipográficas `TextMaskedGroup` y `BlurredGroup`). */
  onReady?: () => void;
}) {
  const filter = l.design?.photoFilter;
  const overlay = photoOverlayProps(l);
  const duotone = photoDuotoneProps(l);
  const tone = photoToneAdjustments(l);
  const key = [
    l.assetId,
    l.maskId,
    l.enhanced,
    filter ?? "none",
    `${tone.filterIntensity}:${tone.brightness}:${tone.contrast}:${tone.saturation}`,
    overlay ? `${overlay.fill}@${overlay.opacity}` : "no-overlay",
    duotone ? `${duotone.dark}->${duotone.light}@${duotone.intensity ?? 1}` : "no-duotone",
  ].join("|");
  const [loaded, set] = useState<{ key: string; image: Bitmap | null } | null>(
    null,
  );
  // Conserva la última referencia de onReady sin re-disparar la carga de imagen cuando el padre se vuelve a pintar.
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  useEffect(() => {
    let alive = true;
    if (l.assetId)
      load(l.assetId, l.maskId, l.enhanced, filter, overlay, duotone, tone)
        .then((image) => {
          if (alive) {
            set({ key, image });
            onReadyRef.current?.();
          }
        })
        .catch(() => {
          if (alive) set({ key, image: null });
        });
    return () => {
      alive = false;
    };
  }, [
    key,
    l.assetId,
    l.maskId,
    l.enhanced,
    filter,
    tone.filterIntensity,
    tone.brightness,
    tone.contrast,
    tone.saturation,
    overlay?.fill,
    overlay?.opacity,
    duotone?.dark,
    duotone?.light,
    duotone?.intensity,
    load,
  ]);
  const image = loaded?.key === key ? loaded.image : null;
  return (
    <PhotoArtwork
      item={l}
      image={image}
      failed={loaded?.key === key && !image}
    />
  );
}
