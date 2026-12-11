import { Arrow, Circle, Line, Rect } from "react-konva";
import type Konva from "konva";
import {
  connectorDashArray, connectorPathPoints, connectorSettings, connectorStroke,
  type ConnectorEnd, type ConnectorPoint, type ConnectorPoints,
} from "./connectors";
import type { ConnectorSnap } from "./connectorPorts";
import type { LayerData } from "./model";

/** Calcula los tres vértices (6 números) de una punta de flecha triangular alineada con el segmento adyacente. */
function arrowTriangle(tip: ConnectorPoint, next: ConnectorPoint, length: number, width: number): number[] | null {
  const segLen = Math.hypot(next.x - tip.x, next.y - tip.y);
  if (!(segLen > 0) || !(length > 0)) return null;
  const ux = (next.x - tip.x) / segLen;
  const uy = (next.y - tip.y) / segLen;
  const bx = tip.x + length * ux;
  const by = tip.y + length * uy;
  const half = width / 2;
  return [
    tip.x, tip.y,
    bx - half * uy, by + half * ux,
    bx + half * uy, by - half * ux,
  ];
}

/** Recorta un extremo de la polilínea hacia adentro del segmento para que un trazo punteado no sobresalga de la flecha. */
function trimEndpoint(tip: ConnectorPoint, next: ConnectorPoint, amount: number, maxFraction: number): ConnectorPoint {
  const segLen = Math.hypot(next.x - tip.x, next.y - tip.y);
  if (!(segLen > 0) || !(amount > 0)) return tip;
  const pull = Math.min(amount, segLen * maxFraction);
  return {
    x: tip.x + ((next.x - tip.x) / segLen) * pull,
    y: tip.y + ((next.y - tip.y) / segLen) * pull,
  };
}

/** Dibuja el mismo tramo (recto o con codos), patrón de línea, remates y borde cómic en editor, medición y PNG. */
export function ConnectorArtwork({ item, points }: { item: LayerData; points: ConnectorPoints }) {
  const { start, end } = points;
  const {
    thickness, startCap, endCap, dash, outlineWidth, outlineColor, pointerLength, pointerWidth, dotRadius,
  } = connectorStroke(item, points);
  const path = connectorPathPoints(item, points);
  // En trazos con codo redondeamos las esquinas intermedias para mantener un acabado técnico limpio.
  const lineJoin = path.length > 2 ? "round" : "miter";

  // El conector sólido sin borde conserva el nodo Arrow directo para máxima compatibilidad con diseños previos.
  if (dash === "solid" && !(outlineWidth > 0)) {
    const flatPoints = path.flatMap((point) => [point.x, point.y]);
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

  // Con guiones, puntos o borde cómic se dibuja en dos pasadas (borde detrás, relleno delante) sin costuras internas.
  const shaft = path.map((point) => ({ ...point }));
  const maxTrim = shaft.length === 2 ? 0.45 : 0.9;
  const trimDist = pointerLength * 0.65;
  if (startCap === "arrow" && pointerLength > 0 && shaft.length >= 2) {
    shaft[0] = trimEndpoint(path[0], path[1], trimDist, maxTrim);
  }
  if (endCap === "arrow" && pointerLength > 0 && shaft.length >= 2) {
    shaft[shaft.length - 1] = trimEndpoint(path[path.length - 1], path[path.length - 2], trimDist, maxTrim);
  }
  const flatShaft = shaft.flatMap((point) => [point.x, point.y]);
  const dashPattern = connectorDashArray(dash, thickness, outlineWidth);
  const startTri = startCap === "arrow" && path.length >= 2
    ? arrowTriangle(path[0], path[1], pointerLength, pointerWidth) : null;
  const endTri = endCap === "arrow" && path.length >= 2
    ? arrowTriangle(path[path.length - 1], path[path.length - 2], pointerLength, pointerWidth) : null;
  const outerStroke = thickness + outlineWidth * 2;
  const hitWidth = Math.max(outerStroke, 12);

  return <>
    {outlineWidth > 0 && <>
      <Line points={flatShaft} stroke={outlineColor} strokeWidth={outerStroke}
        lineCap="round" lineJoin="round" dash={dashPattern} listening={false} />
      {startTri && <Line points={startTri} closed fill={outlineColor} stroke={outlineColor}
        strokeWidth={outerStroke} lineJoin="round" listening={false} />}
      {endTri && <Line points={endTri} closed fill={outlineColor} stroke={outlineColor}
        strokeWidth={outerStroke} lineJoin="round" listening={false} />}
      {startCap === "dot" && <Circle {...start} radius={dotRadius + outlineWidth} fill={outlineColor} listening={false} />}
      {endCap === "dot" && <Circle {...end} radius={dotRadius + outlineWidth} fill={outlineColor} listening={false} />}
    </>}
    <Line points={flatShaft} stroke={item.color} strokeWidth={thickness}
      lineCap="round" lineJoin="round" dash={dashPattern} hitStrokeWidth={hitWidth} />
    {startTri && <Line points={startTri} closed fill={item.color} stroke={item.color}
      strokeWidth={thickness} lineJoin="round" />}
    {endTri && <Line points={endTri} closed fill={item.color} stroke={item.color}
      strokeWidth={thickness} lineJoin="round" />}
    {startCap === "dot" && <Circle {...start} radius={dotRadius} fill={item.color} />}
    {endCap === "dot" && <Circle {...end} radius={dotRadius} fill={item.color} />}
  </>;
}

/**
 * Muestra los dos tiradores encima de las capas y, mientras se arrastra un extremo sobre una capa objetivo,
 * resalta su contorno y los cinco puertos magnéticos (cuatro bordes y centro automático).
 */
export function ConnectorHandles({ item, points, scale, snap, onPreview, onCommit }: {
  item: LayerData; points: ConnectorPoints; scale: number;
  snap?: ConnectorSnap | null;
  onPreview: (end: ConnectorEnd, point: ConnectorPoint, free?: boolean) => void;
  onCommit: (end: ConnectorEnd, point?: ConnectorPoint, free?: boolean) => void;
}) {
  const settings = connectorSettings(item);
  return <>
    {snap && <>
      <Rect
        x={snap.target.x}
        y={snap.target.y}
        width={snap.target.width}
        height={snap.target.height}
        rotation={snap.target.rotation}
        stroke="#2458e5"
        strokeWidth={1.5 / scale}
        dash={[6 / scale, 4 / scale]}
        listening={false}
      />
      {snap.ports.map((port) => {
        const active = snap.snapped?.side === port.side;
        return (
          <Circle
            key={port.side}
            x={port.point.x}
            y={port.point.y}
            radius={(active ? 6.5 : 4.5) / scale}
            fill={active ? "#2458e5" : "#ffffff"}
            stroke="#2458e5"
            strokeWidth={1.5 / scale}
            listening={false}
          />
        );
      })}
    </>}
    {(["start", "end"] as const).map((end) => (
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
        onDragMove={({ currentTarget, evt }: Konva.KonvaEventObject<DragEvent | TouchEvent>) => {
          const free = Boolean(evt && "altKey" in evt && evt.altKey);
          onPreview(end, currentTarget.position(), free);
        }}
        onDragEnd={({ currentTarget, evt }: Konva.KonvaEventObject<DragEvent | TouchEvent>) => {
          if (!evt || evt.type === "touchcancel") {
            onCommit(end);
            return;
          }
          // Alt permite elegir un punto libre aunque haya una capa visible debajo.
          onCommit(end, currentTarget.position(), evt.altKey);
        }} />
    ))}
  </>;
}
