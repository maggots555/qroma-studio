import { useCallback, useLayoutEffect, useRef, useState } from "react";
import Konva from "konva";
import { Group } from "react-konva";
import type { LayerData } from "./model";
import { applyTextMaskToImageData, buildTextMaskCanvas } from "./textClipMask";

// Tope en píxeles por lado del lienzo cacheado para evitar consumo alto de memoria en capas gigantes.
const maxMaskCacheSide = 1600;

/** Construye la transformación local-a-anuncio de una capa usando sus coordenadas del documento. */
function layerTransform(layer: Pick<LayerData, "x" | "y" | "rotation">): Konva.Transform {
  const tr = new Konva.Transform();
  tr.translate(layer.x, layer.y);
  if (layer.rotation) tr.rotate((layer.rotation * Math.PI) / 180);
  return tr;
}

/**
 * Envuelve el dibujo de una capa hija cuando su `clipTo` apunta a una capa de texto (`kind: "text"`).
 *
 * Aplica un filtro síncrono de composición alfa (`destination-in`) en `useLayoutEffect` sobre el caché
 * Konva de la hija, recortando cualquier foto, trama, degradado o forma difuminada exactamente a la
 * silueta de las letras (rectas, con `style-word` o curvas) con suavizado subpíxel intacto.
 */
export function TextMaskedGroup({
  item,
  frame,
  fontsReady,
  motionKey,
  renderChildren,
}: {
  item: LayerData;
  frame: LayerData;
  fontsReady: boolean;
  /** Clave de animación en curso para refrescar el caché cuando cambian efectos internos o transformaciones animadas. */
  motionKey?: string;
  /** Recibe un callback `onAssetReady` para re-cachear la máscara cuando una foto async termina de cargar. */
  renderChildren: (onAssetReady: () => void) => React.ReactNode;
}) {
  const groupRef = useRef<Konva.Group>(null);
  const [readyTick, setReadyTick] = useState(0);
  const handleAssetReady = useCallback(() => setReadyTick((tick) => tick + 1), []);
  // Clave estable de las propiedades de la capa hija y del texto máscara que cambian la silueta o el relleno.
  const cacheKey = [
    item.x,
    item.y,
    item.width,
    item.height,
    item.rotation,
    item.style,
    item.color,
    item.ink,
    item.assetId ?? "",
    item.maskId ?? "",
    item.fit,
    item.photoZoom ?? 1,
    item.focusX,
    item.focusY,
    item.enhanced,
    item.reflection,
    item.shapeShadow ?? 0,
    JSON.stringify(item.design ?? null),
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    frame.rotation,
    frame.text,
    frame.font,
    frame.fontSize,
    frame.bold,
    frame.italic ?? false,
    frame.align,
    JSON.stringify(frame.wordStyles ?? null),
    JSON.stringify(frame.design ?? null),
    fontsReady,
    readyTick,
    motionKey ?? "",
  ].join("|");

  useLayoutEffect(() => {
    const node = groupRef.current;
    if (!node) return;
    const width = Math.max(1, Math.ceil(item.width));
    const height = Math.max(1, Math.ceil(item.height));
    const pixelRatio = Math.min(1, maxMaskCacheSide / Math.max(width, height));

    // Usa las transformaciones vivas de los nodos Konva (incluyendo desplazamientos/escala/giro animados) cuando existen.
    const hostNode = node.getParent();
    const itemTr = hostNode ? hostNode.getTransform().copy() : layerTransform(item);
    const frameNode = hostNode?.getParent()?.getChildren().find((child) => child.id() === frame.id);
    const frameTr = frameNode ? frameNode.getTransform().copy() : layerTransform(frame);
    const toFrame = itemTr.invert().multiply(frameTr);
    const matrix = toFrame.getMatrix() as [number, number, number, number, number, number];

    const maskFilter = (imageData: ImageData) => {
      if (!fontsReady) return;
      const mask = buildTextMaskCanvas(frame, imageData.width, imageData.height, matrix, pixelRatio);
      applyTextMaskToImageData(imageData, mask);
    };

    node.filters([maskFilter]);
    node.cache({ x: 0, y: 0, width, height, pixelRatio });
    node.getLayer()?.batchDraw();
    return () => {
      node.clearCache();
      node.filters([]);
    };
  }, [cacheKey, item, frame, fontsReady]);

  // `listening={false}` evita duplicar hitCanvas; la capa padre sigue recibiendo selección y arrastre.
  return (
    <Group ref={groupRef} listening={false}>
      {renderChildren(handleAssetReady)}
    </Group>
  );
}
