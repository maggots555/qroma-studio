import { useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { Hand, Minus, Plus } from "lucide-react";

export type BrushPoint = { x: number; y: number };
export type BrushMode = "erase" | "restore";
export type RetouchTool = BrushMode | "pan";
type Gesture = {
  pointer: number;
  last: BrushPoint;
  mode: BrushMode;
} | {
  pointer: number;
  origin: BrushPoint;
  scroll: BrushPoint;
  mode: "pan";
};

type Props = {
  display: RefObject<HTMLCanvasElement | null>;
  dimensions: { width: number; height: number } | null;
  brushSize: number;
  mode: RetouchTool;
  comparing: boolean;
  blocked: boolean;
  onPan: () => void;
  onStrokeStart: () => void;
  onStroke: (mode: BrushMode, point: BrushPoint, last?: BrushPoint) => void;
};

/** Muestra la foto a escala, guía el pincel y convierte cada gesto en coordenadas de la máscara. */
export function RetouchCanvas({
  display, dimensions, brushSize, mode, comparing, blocked, onPan, onStrokeStart, onStroke,
}: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const brush = useRef<HTMLSpanElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const zoomCenter = useRef<BrushPoint | null>(null);
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [dragging, setDragging] = useState(false);
  // Ajusta al espacio visible sin ampliar una foto pequeña hasta que la persona pida zoom.
  const fit = dimensions ? Math.min(1, frame.width / dimensions.width, frame.height / dimensions.height) : 0;
  const scale = zoom * fit;
  const tool = blocked || !scale || (comparing && mode !== "pan") ? "idle" : mode;

  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    /** Mide el espacio visible para que el ajuste también funcione al cambiar el tamaño de la ventana. */
    function measure() {
      setFrame({ width: element!.clientWidth, height: element!.clientHeight });
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const element = viewport.current;
    const image = display.current?.getBoundingClientRect();
    const focus = zoomCenter.current;
    if (!element || !image || !focus) return;
    // Mantén visible el mismo punto de la foto al acercar o alejar.
    const frame = element.getBoundingClientRect();
    element.scrollLeft += image.left + image.width * focus.x - frame.left - element.clientWidth / 2;
    element.scrollTop += image.top + image.height * focus.y - frame.top - element.clientHeight / 2;
    zoomCenter.current = null;
  }, [display, zoom]);

  /** Centra el zoom nuevo en el punto de la foto que la persona está viendo. */
  function changeZoom(next: number) {
    const element = viewport.current;
    const image = display.current?.getBoundingClientRect();
    if (!element || !image?.width || !image.height || next === zoom) return;
    const frame = element.getBoundingClientRect();
    zoomCenter.current = {
      x: (frame.left + element.clientWidth / 2 - image.left) / image.width,
      y: (frame.top + element.clientHeight / 2 - image.top) / image.height,
    };
    setZoom(next);
  }

  /** Devuelve la posición en píxeles de la máscara y coloca el contorno bajo el puntero. */
  function locateBrush(event: PointerEvent<HTMLCanvasElement>): BrushPoint {
    const canvas = event.currentTarget;
    const box = canvas.getBoundingClientRect();
    // La caja visible cambia con el zoom. El tamaño real de la máscara se toma del lienzo.
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    if (brush.current) {
      brush.current.hidden = x < 0 || y < 0 || x > 1 || y > 1;
      brush.current.style.left = x * 100 + "%";
      brush.current.style.top = y * 100 + "%";
    }
    return { x: x * canvas.width, y: y * canvas.height };
  }

  /** Oculta el contorno al salir de la foto o cuando el desplazamiento mueve la imagen bajo el puntero. */
  function hideBrush() {
    if (brush.current) brush.current.hidden = true;
  }

  /** Inicia un desplazamiento o un trazo y captura el puntero para que el gesto continúe hasta soltarlo. */
  function start(event: PointerEvent<HTMLCanvasElement>) {
    const element = viewport.current;
    if (tool === "idle" || event.button !== 0 || gesture.current || !element) return;
    const pointer = event.pointerId;
    event.currentTarget.setPointerCapture(pointer);
    if (tool === "pan") {
      gesture.current = {
        pointer,
        mode: "pan",
        origin: { x: event.clientX, y: event.clientY },
        scroll: { x: element.scrollLeft, y: element.scrollTop },
      };
      setDragging(true);
    } else {
      const point = locateBrush(event);
      gesture.current = { pointer, last: point, mode: tool };
      onStrokeStart();
      onStroke(tool, point);
    }
  }

  /** Actualiza el contorno, enlaza dos puntos de un trazo o desplaza el área con la mano. */
  function move(event: PointerEvent<HTMLCanvasElement>) {
    const active = gesture.current;
    if (active && active.pointer !== event.pointerId) return;
    if (active?.mode === "pan" && viewport.current) {
      viewport.current.scrollLeft = active.scroll.x + active.origin.x - event.clientX;
      viewport.current.scrollTop = active.scroll.y + active.origin.y - event.clientY;
    } else if (tool === "erase" || tool === "restore") {
      const point = locateBrush(event);
      if (active && active.mode !== "pan") {
        onStroke(active.mode, point, active.last);
        active.last = point;
      }
    }
  }

  /** Termina el gesto correspondiente y oculta el contorno si ya no hay puntero visible. */
  function finish(event: PointerEvent<HTMLCanvasElement>) {
    if (gesture.current?.pointer !== event.pointerId) return;
    if (gesture.current.mode === "pan") setDragging(false);
    gesture.current = null;
    if (event.pointerType === "touch" || event.type === "pointercancel") hideBrush();
  }

  return (
    <>
      <div className="retouch-view-tools" role="group" aria-label="Vista de la foto">
        <button type="button" title="Alejar foto" aria-label="Alejar foto" disabled={zoom <= 1} onClick={() => changeZoom(zoom / 2)}>
          <Minus />
        </button>
        <button type="button" title="Ajustar foto a la vista" aria-label="Ajustar foto a la vista" disabled={!scale} onClick={() => changeZoom(1)}>
          {zoom === 1 ? "Ajustar" : zoom + "×"}
        </button>
        <button type="button" title="Acercar foto" aria-label="Acercar foto" disabled={!scale || zoom >= 8} onClick={() => changeZoom(zoom * 2)}>
          <Plus />
        </button>
        <button
          type="button"
          className={mode === "pan" ? "active" : ""}
          aria-pressed={mode === "pan"}
          disabled={!scale || blocked}
          onClick={onPan}
        >
          <Hand /> Desplazar
        </button>
      </div>
      <div className="retouch-area" ref={viewport} onScroll={hideBrush}>
        <div className="retouch-stage">
          <div
            className="retouch-image"
            data-tool={tool}
            data-dragging={dragging}
            style={{ width: scale * (dimensions?.width ?? 0), height: scale * (dimensions?.height ?? 0) }}
          >
            <canvas
              ref={display}
              aria-label="Vista del retoque de la foto"
              onPointerEnter={move}
              onPointerDown={start}
              onPointerMove={move}
              onPointerUp={finish}
              onPointerCancel={finish}
              onLostPointerCapture={finish}
              onPointerLeave={hideBrush}
            />
            <span
              ref={brush}
              className="retouch-brush"
              aria-hidden="true"
              hidden
              style={{
                width: dimensions ? brushSize * 100 / dimensions.width + "%" : undefined,
                height: dimensions ? brushSize * 100 / dimensions.height + "%" : undefined,
              }}
            />
          </div>
        </div>
      </div>
    </>
  );
}
