import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

// El contenedor del lienzo reserva este ancho en píxeles para los márgenes laterales.
export const canvasHorizontalSpacing = 38;
// Una pulsación del teclado, un clic o un paso de rueda amplía la escala por este factor.
const zoomStep = 1.25;

/** Convierte el delta de la rueda en un factor de escala y admite eventos en píxeles, líneas o páginas. */
export function wheelZoomFactor(delta: number, mode: number) {
  // Un evento grande aplica como máximo un paso. El panel táctil puede enviar fracciones de un paso.
  const unitsPerStep = mode === WheelEvent.DOM_DELTA_LINE ? 3 : mode === WheelEvent.DOM_DELTA_PAGE ? 1 : 100;
  const steps = Math.max(-1, Math.min(1, -delta / unitsPerStep));
  return zoomStep ** steps;
}

type ZoomAnchor = {
  clientX: number;
  clientY: number;
  x: number;
  y: number;
};

/** Calcula la escala del anuncio según sus dimensiones en píxeles y conecta los controles con el área visible. */
export function useCanvasZoom(width: number, height: number, visible: boolean) {
  const viewport = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(0.45);
  const [zoom, setZoom] = useState<{ scale: number; anchor?: ZoomAnchor } | null>(null);
  // Conserva el límite de tamaño que Konva usa en el editor y evita que Alejar aumente una escala muy pequeña.
  const maxZoom = Math.min(4, 4096 / Math.max(width, height));
  const fittedScale = Math.min(fit, maxZoom);
  const minZoom = Math.min(0.025, fittedScale);
  const scale = Math.min(zoom?.scale ?? fittedScale, maxZoom);

  useLayoutEffect(() => {
    const area = viewport.current;
    if (!visible || !area) return;

    /** Recalcula la escala que permite ver todo el anuncio al cambiar el tamaño del área de trabajo. */
    const measure = () => {
      // Las barras del zoom manual desaparecen al ajustar. Mide el área completa y reserva sus márgenes.
      const areaWidth = area.offsetWidth;
      const areaHeight = area.offsetHeight;
      const horizontalSpacing = areaWidth < 410 ? canvasHorizontalSpacing : 76;
      const horizontal = (areaWidth - horizontalSpacing) / width;
      const vertical = (areaHeight - 70) / height;
      setFit(Math.max(0.015, Math.min(horizontal, vertical, 1.5)));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    return () => observer.disconnect();
  }, [width, height, visible]);

  /** Multiplica la escala actual por el factor recibido y conserva un punto de referencia si viene de la rueda. */
  const changeZoom = useCallback((factor: number, anchor?: ZoomAnchor) => {
    setZoom((previous) => {
      // Parte del último valor solicitado. Así los eventos seguidos de la rueda se acumulan aunque React aún no haya dibujado.
      const current = Math.min(previous?.scale ?? fittedScale, maxZoom);
      const next = Math.max(Math.min(minZoom, current), Math.min(maxZoom, current * factor));
      return next === current ? previous : { scale: next, anchor };
    });
  }, [fittedScale, minZoom, maxZoom]);

  useLayoutEffect(() => {
    const area = viewport.current;
    const box = canvas.current?.getBoundingClientRect();
    const anchor = zoom?.anchor;
    if (!area || !box || !anchor) return;

    // Con la escala ya dibujada, mueve la vista para conservar bajo el mouse el mismo punto del anuncio.
    area.scrollLeft += box.left + box.width * anchor.x - anchor.clientX;
    area.scrollTop += box.top + box.height * anchor.y - anchor.clientY;
  }, [zoom]);

  useEffect(() => {
    const area = viewport.current;
    if (!visible || !area) return;

    /** Convierte el giro vertical de la rueda en zoom alrededor del puntero dentro del área de trabajo. */
    function handleWheel(event: WheelEvent) {
      // Dentro del campo de texto, la rueda recorre el borrador en lugar de cambiar el zoom del anuncio.
      if (event.target instanceof HTMLTextAreaElement) return;
      // Conserva los gestos con modificadores y el desplazamiento horizontal que maneja el navegador.
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      const mode = event.deltaMode;
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      const box = canvas.current?.getBoundingClientRect();
      if (!box?.width || !box.height) return;
      event.preventDefault();

      changeZoom(wheelZoomFactor(event.deltaY, mode), {
        clientX: event.clientX,
        clientY: event.clientY,
        x: (event.clientX - box.left) / box.width,
        y: (event.clientY - box.top) / box.height,
      });
    }

    // La escucha directa permite cancelar el scroll vertical solo cuando la rueda se usa para el zoom.
    area.addEventListener("wheel", handleWheel, { passive: false });
    return () => area.removeEventListener("wheel", handleWheel);
  }, [visible, changeZoom]);

  /** Acerca o aleja un paso con un botón o con el teclado numérico. */
  function stepZoom(direction: 1 | -1) {
    changeZoom(zoomStep ** direction);
  }

  /** Activa el ajuste automático y devuelve el área a su posición inicial para centrar el anuncio. */
  function fitCanvas() {
    // Quita el zoom manual y el desplazamiento acumulado al recorrer el anuncio ampliado.
    setZoom(null);
    viewport.current?.scrollTo(0, 0);
  }

  return { viewport, canvas, scale, fitted: zoom === null, stepZoom, fitCanvas };
}
