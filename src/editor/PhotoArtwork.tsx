import { useEffect, useMemo, useState } from "react";
import { Group, Image as CanvasImage, Rect, Text } from "react-konva";
import { ContactShadow } from "./ContactShadow";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { photoCropBox } from "./photoCrop";
import { photoFrameClip } from "./photoFrame";
import { reflectionSettings, renderReflectionSurface } from "./photoReflection";
import { photoOverlayProps, type PhotoFilter } from "./photoStyle";
import { photoBitmapNodeName } from "./usePhotoCropGesture";
import type { Bitmap } from "./Scene";

/**
 * Ajusta la foto a su caja y aplica el zoom sobre esa escala base. La posición decide qué zona
 * queda visible. La sombra de apoyo se dibuja detrás del producto, en el mismo marco.
 * El reflejo usa la franja inferior de la caja y se desvanece suavemente hacia transparente.
 * El marco recorta la caja final, incluido el reflejo, tanto en el lienzo como al exportar.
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
  const box = image ? photoCropBox(l, image) : null;
  const overlay = photoOverlayProps(l);
  const reflection = reflectionSettings(l);
  const reflectionHeight = box ? Math.max(0, l.height - box.height) : 0;
  // Memoriza el lienzo auxiliar del reflejo para regenerarlo solo cuando cambia la imagen, el encuadre o sus ajustes.
  const reflectionCanvas = useMemo(() => {
    if (!image || !box || !reflection.enabled || !(reflectionHeight > 0)) return null;
    return renderReflectionSurface(image, {
      width: l.width,
      height: reflectionHeight,
      x: box.x,
      y: box.height - box.y,
      imageWidth: box.width,
      imageHeight: box.imageHeight,
      opacity: reflection.opacity,
    });
  }, [image, box?.x, box?.y, box?.width, box?.imageHeight, box?.height, l.width, reflectionHeight, reflection.enabled, reflection.opacity]);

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

  return (
    <Group clipWidth={l.width} clipHeight={l.height} clipFunc={clipFunc}>
      <Group clipWidth={l.width} clipHeight={box.height}>
        <ContactShadow item={l} image={image} />
        <CanvasImage
          name={photoBitmapNodeName}
          image={image}
          x={box.x}
          y={box.y}
          width={box.width}
          height={box.imageHeight}
        />
        {overlay && (
          // Se ciñe a la imagen real (box) dentro del grupo recortado para no teñir espacios vacíos en modo contain.
          <Rect
            x={box.x}
            y={box.y}
            width={box.width}
            height={box.imageHeight}
            fill={overlay.fill}
            opacity={overlay.opacity}
            listening={false}
          />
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
  );
}

/** Carga la combinación de foto, máscara y mejora de esta capa y muestra su estado mientras espera. */
export function PhotoLayer({
  item: l,
  load,
}: {
  item: LayerData;
  load: (id: string, mask: string | null, enhance: boolean, filter?: PhotoFilter) => Promise<Bitmap>;
}) {
  const filter = l.design?.photoFilter;
  const key = [l.assetId, l.maskId, l.enhanced, filter ?? "none"].join("|");
  const [loaded, set] = useState<{ key: string; image: Bitmap | null } | null>(
    null,
  );
  useEffect(() => {
    let alive = true;
    if (l.assetId)
      load(l.assetId, l.maskId, l.enhanced, filter)
        .then((image) => {
          if (alive) set({ key, image });
        })
        .catch(() => {
          if (alive) set({ key, image: null });
        });
    return () => {
      alive = false;
    };
  }, [key, l.assetId, l.maskId, l.enhanced, filter, load]);
  const image = loaded?.key === key ? loaded.image : null;
  return (
    <PhotoArtwork
      item={l}
      image={image}
      failed={loaded?.key === key && !image}
    />
  );
}
