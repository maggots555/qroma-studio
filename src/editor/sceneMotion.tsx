import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import Konva from "konva";
import { ensureDocumentFonts } from "./fonts";
import { hasBrandArtwork } from "./designs";
import type { TemplateDocument } from "./model";
import { photoDuotoneProps } from "./photoDuotone";
import { loadImage, renderPhoto, type Bitmap } from "./photoRender";
import { photoOverlayProps, photoToneAdjustments } from "./photoStyle";
import { Scene } from "./Scene";

/** Controlador de un escenario Konva montado una sola vez para capturar uno o varios instantes `t`. */
export type AnimatedSceneHandle = {
  /** Referencia al nodo `Konva.Stage` activo, útil para mediciones o exportación estática. */
  stage: Konva.Stage;
  /**
   * Re-dibuja el mismo escenario en el instante `timeMs` (en milisegundos, o `undefined` para estado final)
   * sin recargar imágenes ni fuentes, y devuelve el canvas rasterizado a `pixelRatio: 1`.
   * Opcionalmente recibe `clipDurationMs` (salidas `exit` y `progressSync: "slide"`) y `seriesProgress` (`0..1`).
   */
  renderAt: (timeMs?: number, clipDurationMs?: number, seriesProgress?: number) => HTMLCanvasElement;
};

/** Escenario Konva persistente con limpieza explícita, usado por el reproductor continuo de series. */
export type OpenAnimatedSceneHandle = AnimatedSceneHandle & {
  /** Desmonta el árbol React/Konva fuera de pantalla y libera su memoria. */
  dispose: () => void;
};

/**
 * Abre un escenario Konva fuera de pantalla cargando una sola vez imágenes, logos QR y fuentes.
 * Quien llama es responsable de invocar `dispose()` al terminar (o usar `withAnimatedScene`).
 */
export async function openAnimatedScene(
  doc: TemplateDocument,
  options: {
    scale?: number;
    renderViewport?: { width: number; height: number };
    initialTimeMs?: number;
    initialDurationMs?: number;
    initialSeriesProgress?: number;
  } = {},
): Promise<OpenAnimatedSceneHandle> {
  const scale = options.scale ?? 1;
  const renderViewport = options.renderViewport;
  const visible = doc.layers.filter((layer) => layer.visible);
  const images = new Map<string, Bitmap>();

  for (const l of visible) {
    // Un logo dibujado con texto y símbolo ya tiene lo necesario para exportarse.
    if ((l.kind === "photo" || l.kind === "logo") && !l.assetId && !hasBrandArtwork(l)) {
      throw Error("Agrega una imagen en «" + l.name + "».");
    }
    if (l.assetId) {
      try {
        images.set(
          l.id,
          await renderPhoto(
            l.assetId,
            l.maskId,
            l.enhanced,
            l.design?.photoFilter,
            photoOverlayProps(l),
            photoDuotoneProps(l),
            photoToneAdjustments(l),
          ),
        );
      } catch {
        throw Error("No se pudo cargar la imagen de «" + l.name + "».");
      }
    } else if (l.kind === "graphic" && l.style === "qrCode" && l.design?.qrLogoAssetId) {
      try {
        images.set(l.id, await loadImage(l.design.qrLogoAssetId));
      } catch {
        throw Error("No se pudo cargar el logo del código QR «" + l.name + "».");
      }
    }
  }

  // Sin esto, Konva mediría el texto con la fuente del sistema.
  await ensureDocumentFonts(doc);
  const root = createRoot(document.createElement("div"));
  const ref = { current: null as Konva.Stage | null };

  /** Monta o actualiza el mismo `Scene` con `Konva.pixelRatio = 1` para obtener píxeles deterministas. */
  const drawFrame = (timeMs?: number, clipDurationMs?: number, seriesProgress?: number): Konva.Stage => {
    const originalRatio = Konva.pixelRatio;
    try {
      // Usa un píxel físico por unidad del lienzo aunque el equipo tenga una pantalla de alta densidad.
      Konva.pixelRatio = 1;
      flushSync(() =>
        root.render(
          <Scene
            doc={doc}
            scale={scale}
            renderViewport={renderViewport}
            images={images}
            stageRef={ref}
            motionTimeMs={timeMs}
            motionDurationMs={clipDurationMs}
            motionSeriesProgress={seriesProgress}
          />,
        ),
      );
      const currentStage = ref.current;
      if (!currentStage) throw Error("No se pudo preparar el lienzo del anuncio.");
      currentStage.batchDraw();
      return currentStage;
    } finally {
      Konva.pixelRatio = originalRatio;
    }
  };

  try {
    const stage = drawFrame(options.initialTimeMs, options.initialDurationMs, options.initialSeriesProgress);
    return {
      stage,
      renderAt: (timeMs?: number, clipDurationMs?: number, seriesProgress?: number) => {
        const currentStage = drawFrame(timeMs, clipDurationMs, seriesProgress);
        return currentStage.toCanvas({ pixelRatio: 1 });
      },
      dispose: () => root.unmount(),
    };
  } catch (error) {
    root.unmount();
    throw error;
  }
}

/**
 * Carga una sola vez todas las imágenes, logos de QR y fuentes del documento y monta Konva
 * para ejecutar operaciones estáticas (`withRenderedScene`) o capturas cuadro a cuadro (MP4/WebM/GIF).
 */
export async function withAnimatedScene<T>(
  doc: TemplateDocument,
  useScene: (handle: AnimatedSceneHandle) => T | Promise<T>,
  options: {
    scale?: number;
    renderViewport?: { width: number; height: number };
    initialTimeMs?: number;
    initialDurationMs?: number;
    initialSeriesProgress?: number;
  } = {},
): Promise<T> {
  const handle = await openAnimatedScene(doc, options);
  try {
    return await useScene(handle);
  } finally {
    handle.dispose();
  }
}
