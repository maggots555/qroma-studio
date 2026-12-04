import { useLayoutEffect, useRef } from "react";
import type Konva from "konva";
import { Layer, Line, Rect } from "react-konva";
import type { SafeArea } from "./safeArea";

export type GuidePositions = { x: number | null; y: number | null };

// Konva dibuja el borde sin escalar, por lo que los tramos de 6 y 4 mantienen su tamaño en pantalla.
const safeAreaDash = [6, 4];

/** Dibuja los márgenes de seguridad y las guías de arrastre en una capa visual sobre el anuncio. */
export function CanvasGuides({ positions, safeArea, width, height }: {
  positions?: GuidePositions;
  safeArea?: SafeArea;
  width: number;
  height: number;
}) {
  const layerRef = useRef<Konva.Layer>(null);
  useLayoutEffect(() => {
    // El canvas auxiliar de las guías nunca debe interceptar clics ni dobles clics dirigidos al lienzo principal.
    const canvas = layerRef.current?.getCanvas()._canvas;
    if (canvas) canvas.style.pointerEvents = "none";
  }, []);
  // Los extremos llevan cada guía de lado a lado del anuncio, incluso si la capa es pequeña.
  const x = positions?.x;
  const y = positions?.y;
  const lines = [
    { axis: "x", points: x == null ? null : [x, 0, x, height] },
    { axis: "y", points: y == null ? null : [0, y, width, y] },
  ];
  return (
    <Layer ref={layerRef} listening={false}>
      {safeArea && (
        <>
          {/* Dos trazos superpuestos mantienen el recuadro visible sobre fondos claros y oscuros. */}
          <Rect {...safeArea} stroke="#0f172a" strokeWidth={4} strokeScaleEnabled={false} dash={safeAreaDash} />
          <Rect {...safeArea} stroke="#fbbf24" strokeWidth={2} strokeScaleEnabled={false} dash={safeAreaDash} />
        </>
      )}
      {lines.map(({ axis, points }) => points && (
        // El borde oscuro mantiene visible la línea sobre fotos o colores claros. El grosor queda fijo al hacer zoom.
        <Line
          key={axis}
          points={points}
          stroke="#22d3ee"
          strokeWidth={2}
          strokeScaleEnabled={false}
          shadowColor="#0f172a"
          shadowBlur={2}
          shadowOpacity={1}
        />
      ))}
    </Layer>
  );
}
