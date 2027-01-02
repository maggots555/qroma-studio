import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type Konva from "konva";
import { Group } from "react-konva";
import type { LayerData } from "./model";
import { photoUsesFramedBlur, shapeBlurCacheConfig, shapeBlurRadius } from "./shapeBlur";

/**
 * Envuelve una forma gráfica o recorte fotográfico con desenfoque gaussiano nativo de Konva 10
 * (`filters(['blur(Xpx)'])`).
 *
 * Usa `useLayoutEffect` para que el caché y el filtro queden aplicados de forma síncrona dentro
 * de `flushSync`, garantizando resultados idénticos en el editor interactivo, la medición y `renderPNG`.
 * Cuando `design.blur` es 0, ausente o la foto ya se difuminó en su lienzo enmarcado (`photoUsesFramedBlur`),
 * devuelve los hijos directamente sin crear nodos ni caché extra.
 */
export function BlurredGroup({
  item,
  children,
  renderChildren,
  cacheKey,
  extraBlurPx = 0,
  fontsReady = true,
}: {
  item: LayerData;
  children?: React.ReactNode;
  /** Variante con callback `onReady` para re-cachear cuando una foto asíncrona termina de decodificarse. */
  renderChildren?: (onReady: () => void) => React.ReactNode;
  /** Clave extra (p. ej. progreso de `dataReveal`/`strokeReveal`/`textReveal`) para refrescar el caché durante animación. */
  cacheKey?: string;
  /** Desenfoque temporal adicional en píxeles aportado por `blurIn` / `blurOut` durante animación. */
  extraBlurPx?: number;
  /** Indica si las fuentes del documento terminaron de cargar (evita congelar texto en el caché). */
  fontsReady?: boolean;
}) {
  const staticBlur = photoUsesFramedBlur(item) ? 0 : shapeBlurRadius(item);
  const blur = Math.min(24, staticBlur + (extraBlurPx > 0.05 ? extraBlurPx : 0));
  const groupRef = useRef<Konva.Group>(null);
  const [readyTick, setReadyTick] = useState(0);
  // Solo dispara re-caché cuando realmente hay blur activo en este grupo; si blur === 0 evita re-renders innecesarios.
  const handleReady = useCallback(() => {
    if (blur > 0) setReadyTick((tick) => tick + 1);
  }, [blur]);
  // Clave estable de todas las propiedades visuales (incluyendo texto, estilo por palabra y fuentes) que alteran el caché.
  const visualKey = blur > 0
    ? [
      item.style,
      item.width,
      item.height,
      item.color,
      item.ink,
      item.text,
      item.font,
      item.fontSize,
      item.bold,
      item.italic ?? false,
      item.align,
      item.assetId ?? "",
      item.maskId ?? "",
      item.fit,
      item.photoZoom ?? 1,
      item.focusX,
      item.focusY,
      item.enhanced,
      item.reflection,
      item.shapeShadow ?? 0,
      JSON.stringify(item.wordStyles ?? null),
      JSON.stringify(item.design ?? null),
      fontsReady,
      readyTick,
      cacheKey ?? "",
    ].join("|")
    : "";

  useLayoutEffect(() => {
    const node = groupRef.current;
    if (!node) return;
    if (!(blur > 0)) {
      node.clearCache();
      node.filters([]);
      node.getLayer()?.batchDraw();
      return;
    }
    const { offset, pixelRatio } = shapeBlurCacheConfig(item.width, item.height, blur);
    // Reserva margen extra para sombras, contornos, extrusión, resaltados y puntas de conector al acercarse a blur ~0.
    const shortSide = Math.min(item.width, item.height);
    const shadowPad = (item.shapeShadow ?? 0) > 0 ? Math.ceil(shortSide * 0.12) + 24 : 0;
    const extrudePad = typeof item.design?.textExtrude === "number"
      ? item.design.textExtrude
      : item.design?.textExtrude
        ? 12
        : 0;
    const textOrEffectPad = item.kind === "text" || item.kind === "badge" || item.style === "connector"
      ? Math.max(24, Math.ceil(extrudePad + (item.design?.textOutlineWidth ?? 0) + 18))
      : 0;
    // Un conector tipo corchete o anclado puede sobresalir por `bracketOffset` o puntas; amplía el margen del caché.
    const connectorExtraPad = item.style === "connector"
      ? Math.min(440, Math.ceil(Math.abs(item.connector?.bracketOffset ?? 0) + (item.connector?.thickness ?? 4) * 6 + 48))
      : 0;
    const totalOffset = Math.max(offset, shadowPad, textOrEffectPad, connectorExtraPad);
    node.filters([`blur(${blur}px)`]);
    node.cache({
      x: 0,
      y: 0,
      width: Math.max(1, Math.ceil(item.width)),
      height: Math.max(1, Math.ceil(item.height)),
      offset: totalOffset,
      pixelRatio,
    });
    node.getLayer()?.batchDraw();
    return () => {
      node.clearCache();
      node.filters([]);
    };
  }, [blur, visualKey, item.width, item.height, item.shapeShadow, item.kind, item.style, item.design?.textExtrude, item.design?.textOutlineWidth]);

  const content = renderChildren ? renderChildren(handleReady) : children;
  if (!(blur > 0)) return <>{content}</>;
  // `listening={false}` evita construir un hitCanvas cacheado; la selección sigue usando el Rect de la capa.
  return (
    <Group ref={groupRef} listening={false}>
      {content}
    </Group>
  );
}
