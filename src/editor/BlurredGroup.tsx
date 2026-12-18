import { useLayoutEffect, useRef } from "react";
import type Konva from "konva";
import { Group } from "react-konva";
import type { LayerData } from "./model";
import { shapeBlurCacheConfig, shapeBlurRadius } from "./shapeBlur";

/**
 * Envuelve una forma gráfica con desenfoque gaussiano nativo de Konva 10 (`filters(['blur(Xpx)'])`).
 *
 * Usa `useLayoutEffect` para que el caché y el filtro queden aplicados de forma síncrona dentro
 * de `flushSync`, garantizando resultados idénticos en el editor interactivo, la medición y `renderPNG`.
 * Cuando `design.blur` es 0 o ausente, devuelve los hijos directamente sin crear nodos ni caché extra.
 */
export function BlurredGroup({
  item,
  children,
}: {
  item: LayerData;
  children: React.ReactNode;
}) {
  const blur = shapeBlurRadius(item);
  const groupRef = useRef<Konva.Group>(null);
  // Clave estable de todas las propiedades visuales que alteran el contenido cacheado de la forma.
  const visualKey = blur > 0
    ? [
      item.style,
      item.width,
      item.height,
      item.color,
      item.ink,
      item.shapeShadow ?? 0,
      JSON.stringify(item.design ?? null),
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
    // Reserva margen extra si además hay sombra corta para que tampoco se corte al cachear el grupo.
    const shadowPad = (item.shapeShadow ?? 0) > 0 ? Math.ceil(Math.min(item.width, item.height) * 0.12) + 24 : 0;
    const totalOffset = Math.max(offset, shadowPad);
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
  }, [blur, visualKey, item.width, item.height, item.shapeShadow]);

  if (!(blur > 0)) return <>{children}</>;
  // `listening={false}` evita construir un hitCanvas cacheado; la selección sigue usando el Rect de la capa.
  return (
    <Group ref={groupRef} listening={false}>
      {children}
    </Group>
  );
}
