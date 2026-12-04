import { Arrow, Circle } from "react-konva";
import type Konva from "konva";
import {
  connectorPathPoints, connectorSettings, connectorStroke,
  type ConnectorEnd, type ConnectorPoint, type ConnectorPoints,
} from "./connectors";
import type { LayerData } from "./model";

/** Dibuja el mismo tramo (recto o con codos) y los mismos remates en el editor, la medición y el PNG. */
export function ConnectorArtwork({ item, points }: { item: LayerData; points: ConnectorPoints }) {
  const { start, end } = points;
  const { thickness, startCap, endCap, pointerLength, pointerWidth, dotRadius } = connectorStroke(item, points);
  const path = connectorPathPoints(item, points);
  const flatPoints = path.flatMap((point) => [point.x, point.y]);
  // En trazos con codo redondeamos las esquinas intermedias para mantener un acabado técnico limpio.
  const lineJoin = path.length > 2 ? "round" : "miter";
  return <>
    <Arrow points={flatPoints}
      stroke={item.color} fill={item.color} strokeWidth={thickness} lineCap="round" lineJoin={lineJoin}
      pointerAtBeginning={startCap === "arrow" && pointerLength > 0}
      pointerAtEnding={endCap === "arrow" && pointerLength > 0}
      pointerLength={pointerLength} pointerWidth={pointerWidth}
      hitStrokeWidth={Math.max(thickness, 12)} />
    {startCap === "dot" && <Circle {...start} radius={dotRadius} fill={item.color} />}
    {endCap === "dot" && <Circle {...end} radius={dotRadius} fill={item.color} />}
  </>;
}

/** Muestra los dos puntos de control encima de las capas y entrega el punto final en píxeles del anuncio. */
export function ConnectorHandles({ item, points, scale, onPreview, onCommit }: {
  item: LayerData; points: ConnectorPoints; scale: number;
  onPreview: (end: ConnectorEnd, point: ConnectorPoint) => void;
  onCommit: (end: ConnectorEnd, point?: ConnectorPoint, free?: boolean) => void;
}) {
  const settings = connectorSettings(item);
  return (["start", "end"] as const).map((end) => (
    <Circle key={end} name={`connector-handle-${end}`} {...points[end]}
      radius={7 / scale} strokeWidth={2 / scale} stroke="#2458e5"
      fill={settings[end].layerId ? "#2458e5" : "#ffffff"} draggable
      onMouseEnter={({ target }) => {
        const stage = target.getStage();
        if (stage) stage.container().style.cursor = "grab";
      }}
      onMouseLeave={({ target }) => {
        const stage = target.getStage();
        if (stage) stage.container().style.cursor = "";
      }}
      onDragMove={({ currentTarget }) => onPreview(end, currentTarget.position())}
      onDragEnd={({ currentTarget, evt }: Konva.KonvaEventObject<DragEvent | TouchEvent>) => {
        if (!evt || evt.type === "touchcancel") {
          onCommit(end);
          return;
        }
        // Alt permite elegir un punto libre aunque haya una capa visible debajo.
        onCommit(end, currentTarget.position(), evt.altKey);
      }} />
  ));
}
