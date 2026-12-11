import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import Konva from "konva";
import { photoZoomLimits, type LayerData } from "./model";
import { movePhotoCrop, zoomPhotoCrop, type PhotoCrop } from "./photoCrop";
import { reflectionSettings } from "./photoReflection";
import { photoStickerInset } from "./photoStyle";
import { wheelZoomFactor } from "./useCanvasZoom";

// Scene da este nombre a la imagen principal. El reflejo se dibuja en un nodo aparte.
export const photoBitmapNodeName = "bitmap";

type Point = { x: number; y: number };

/** Reconoce Mayús como gesto de encuadre y deja libres el arrastre y los demás atajos. */
function isCropModifier(event: MouseEvent) {
  return event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey && !event.buttons;
}

/** Comprueba si el puntero está dentro de la caja local de la foto, en píxeles del anuncio. */
function insideFrame({ x, y }: Point, { width, height }: LayerData) {
  return x >= 0 && y >= 0 && x <= width && y <= height;
}

/** Previsualiza el encuadre en el lienzo y confirma zoom y movimiento juntos al terminar el gesto. */
export function usePhotoCropGesture(
  photo: LayerData | undefined,
  content: RefObject<Konva.Group | null>,
  onChange: ((id: string, crop: PhotoCrop) => void) | undefined,
) {
  const [preview, setPreview] = useState<PhotoCrop | null>(null);
  const draft = useRef<PhotoCrop | null>(null);
  const previous = useRef<Point | null>(null);
  // Un guardado puede reconstruir la capa con los mismos datos. Reinicia solo si cambia su encuadre o su origen.
  const scope = photo && [photo.id, photo.assetId, photo.maskId, photo.enhanced, photo.x, photo.y,
    photo.rotation, photo.width, photo.height, photo.fit, photo.reflection, photo.design?.reflectionHeight,
    photo.design?.photoStickerWidth, photo.design?.flip, photo.design?.flipY, photo.style, photo.photoZoom, photo.focusX, photo.focusY].join("/");
  const photoId = photo?.id;

  useLayoutEffect(() => {
    draft.current = null;
    previous.current = null;
    setPreview(null);
  }, [scope]);

  /** Cierra la vista temporal y entrega un solo cambio al historial si el gesto se confirma. */
  const finish = useCallback((commit = true) => {
    const next = draft.current;
    if (!next) return;
    draft.current = null;
    setPreview(null);
    if (commit && photoId) onChange?.(photoId, next);
  }, [photoId, onChange]);

  useEffect(() => {
    if (!scope) return;

    /** Confirma cuando se suelta la última tecla Mayús, incluso si el puntero ya salió de la foto. */
    function release(event: KeyboardEvent) {
      if (event.key === "Shift" && !event.shiftKey) finish();
    }
    /** Descarta el borrador antes de que otro atajo pueda editar el documento. */
    function cancel(event: KeyboardEvent) {
      if (event.key === "Escape" || event.ctrlKey || event.metaKey || event.altKey) finish(false);
    }
    /** Cierra el gesto si la ventana pierde el foco y ya no puede recibir el evento de teclado. */
    function blur() {
      previous.current = null;
      finish();
    }

    window.addEventListener("keyup", release);
    window.addEventListener("keydown", cancel, true);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keyup", release);
      window.removeEventListener("keydown", cancel, true);
      window.removeEventListener("blur", blur);
    };
  }, [scope, finish]);

  /** Obtiene la imagen ya dibujada y traduce el cursor al sistema local, incluido el giro de la capa. */
  function target() {
    if (!photo) return;
    const node = content.current?.getChildren().find((child) => child.id() === photo.id);
    if (!(node instanceof Konva.Group)) return;
    const point = node.getRelativePointerPosition();
    const bitmap = node.findOne<Konva.Image>("." + photoBitmapNodeName)?.image();
    // Si el recurso sigue cargando, espera a que exista un mapa de bits con las dimensiones reales.
    if (!point || !(bitmap instanceof HTMLImageElement || bitmap instanceof HTMLCanvasElement)) return;
    const frame = { ...photo, ...draft.current };
    const pad = photoStickerInset(frame);
    // Si la foto reserva margen interior para el borde sticker, traduce el puntero y la caja a ese espacio interior.
    const cropFrame = pad > 0
      ? { ...frame, width: Math.max(1, frame.width - pad * 2), height: Math.max(1, frame.height - pad * 2) }
      : frame;
    const basePoint = pad > 0 ? { x: point.x - pad, y: point.y - pad } : point;
    const reflection = reflectionSettings(cropFrame);
    // El espejo vertical invierte solo el área de la foto (sin la franja de reflejo inferior).
    const photoAreaHeight = reflection.enabled ? cropFrame.height * (1 - reflection.heightFraction) : cropFrame.height;
    const clampedY = Math.min(basePoint.y, photoAreaHeight);
    // Si la foto está en espejo horizontal o vertical, refleja las coordenadas para que el zoom siga al cursor.
    const cropPoint = {
      x: frame.design?.flip ? cropFrame.width - basePoint.x : basePoint.x,
      y: frame.design?.flipY ? photoAreaHeight - clampedY : basePoint.y,
    };
    return { frame: cropFrame, point: cropPoint, rawPoint: point, rawFrame: frame, bitmap };
  }

  /** Actualiza la vista temporal solo cuando cambia el factor o alguna de las posiciones. */
  function show(frame: PhotoCrop, next: PhotoCrop) {
    if (next.photoZoom === frame.photoZoom && next.focusX === frame.focusX && next.focusY === frame.focusY) return;
    draft.current = next;
    setPreview(next);
  }

  /** Acerca o aleja la foto seleccionada bajo el puntero con el delta que entrega la rueda. */
  function wheel({ evt }: Konva.KonvaEventObject<WheelEvent>) {
    if (!isCropModifier(evt)) return;
    const current = target();
    if (!current || !insideFrame(current.rawPoint, current.rawFrame)) return;
    // Algunos navegadores convierten Mayús + rueda en un delta horizontal.
    const mode = evt.deltaMode;
    const delta = Math.abs(evt.deltaX) > Math.abs(evt.deltaY) ? evt.deltaX : evt.deltaY;
    if (!delta) return;
    evt.preventDefault();
    previous.current = current.rawPoint;
    const zoom = current.frame.photoZoom ?? photoZoomLimits.min;
    const next = Math.max(photoZoomLimits.min, Math.min(photoZoomLimits.max, zoom * wheelZoomFactor(delta, mode)));
    if (next !== zoom) show(current.frame, zoomPhotoCrop(current.frame, current.bitmap, next, current.point));
  }

  /** Desplaza el contenido según el movimiento del mouse desde su última posición local. */
  function move({ evt }: Konva.KonvaEventObject<MouseEvent>) {
    const current = target();
    const from = previous.current;
    previous.current = current?.rawPoint ?? null;
    if (!isCropModifier(evt)) {
      finish();
      return;
    }
    if (!current || !from) return;
    // Empieza dentro de la foto. Una vez activo, sigue el mouse hasta que salga del lienzo o suelte Mayús.
    if (!draft.current && (!insideFrame(from, current.rawFrame) || !insideFrame(current.rawPoint, current.rawFrame))) return;
    if (current.frame.fit === "contain" && (current.frame.photoZoom ?? 1) <= 1) return;
    const dx = current.rawPoint.x - from.x;
    const dy = current.rawPoint.y - from.y;
    // Al arrastrar una foto espejada, invierte el desplazamiento del eje reflejado para seguir el movimiento del mouse.
    show(current.frame, movePhotoCrop(current.frame, current.bitmap, {
      x: current.rawFrame.design?.flip ? -dx : dx,
      y: current.rawFrame.design?.flipY ? -dy : dy,
    }));
  }

  /** Deja libre el clic de selección y evita guardar el desplazamiento accidental previo a Mayús + clic. */
  function mouseDown({ evt }: Konva.KonvaEventObject<MouseEvent>) {
    previous.current = null;
    finish(!evt.shiftKey);
  }

  /** Guarda el encuadre al salir del lienzo y olvida la última posición para que el puntero no salte al volver. */
  function leave() {
    previous.current = null;
    finish();
  }

  return {
    preview,
    wheel: photo ? wheel : undefined,
    move: photo ? move : undefined,
    mouseDown,
    leave: photo ? leave : undefined,
  };
}
