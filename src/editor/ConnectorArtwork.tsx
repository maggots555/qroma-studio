import { Arrow, Circle, Group, Line, Rect, Text } from "react-konva";
import type Konva from "konva";
import { measureQromaTextWidth } from "./canvasTextMeasure";
import { roundPolylinePoints } from "./connectorCorners";
import { connectorLabelGeometry } from "./connectorLabel";
import {
  connectorDashArray, connectorPathPoints, connectorSettings, connectorStroke, targetCapRadii,
  type ConnectorEnd, type ConnectorPoint, type ConnectorPoints,
} from "./connectors";
import { pointAlongPathFromEnd, trimPolylineFromEnd } from "./connectorRouting";
import type { ConnectorSnap } from "./connectorPorts";
import { canvasFont } from "./fonts";
import type { LayerData } from "./model";
import { slicePolylineByFraction } from "./motionGeometry";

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

/** Dibuja una mira circular concéntrica (`target`) ideal para llamadas técnicas de hardware y blueprint. */
function TargetCap({ point, dotRadius, thickness, color, outlineWidth = 0, outlineColor }: {
  point: ConnectorPoint;
  dotRadius: number;
  thickness: number;
  color: string;
  outlineWidth?: number;
  outlineColor?: string;
}) {
  const { ringRadius, ringStroke, outerRadius, innerDotRadius } = targetCapRadii(dotRadius, thickness, outlineWidth);
  return <>
    {outlineWidth > 0 && outlineColor && (
      <Circle {...point} radius={outerRadius} fill={outlineColor} listening={false} />
    )}
    <Circle {...point} radius={ringRadius} stroke={color} strokeWidth={ringStroke} listening={false} />
    <Circle {...point} radius={innerDotRadius} fill={color} listening={false} />
  </>;
}

/** Dibuja la pastilla centrada de etiqueta (`item.text`) sobre el punto medio real del conector. */
function ConnectorLabel({ item, points }: { item: LayerData; points: ConnectorPoints }) {
  const raw = item.text.replace(/\s+/g, " ").trim();
  if (!raw) return null;
  const prelim = connectorLabelGeometry(item, points);
  if (!prelim) return null;
  const measuredW = measureQromaTextWidth({
    text: prelim.text,
    font: item.font,
    bold: Boolean(item.bold),
    fontSize: prelim.fontSize,
  });
  const label = connectorLabelGeometry(item, points, measuredW);
  if (!label) return null;
  return (
    <Group listening={false}>
      <Rect
        x={label.bounds.x}
        y={label.bounds.y}
        width={label.bounds.width}
        height={label.bounds.height}
        cornerRadius={label.radius}
        fill={label.pillFill}
        {...(label.borderColor ? { stroke: label.borderColor, strokeWidth: 1.5 } : {})}
      />
      <Text
        x={label.bounds.x}
        y={label.bounds.y}
        width={label.bounds.width}
        height={label.bounds.height}
        text={label.text}
        fontFamily={canvasFont(item.font)}
        fontSize={label.fontSize}
        fontStyle={item.bold ? "bold" : "normal"}
        fill={label.textColor}
        align="center"
        verticalAlign="middle"
        wrap="none"
        listening={false}
      />
    </Group>
  );
}

/** Dibuja el mismo tramo (recto, con codos o curvo), patrón de línea, remates, borde cómic y etiqueta opcional. */
export function ConnectorArtwork({ item, points, strokeReveal = 1 }: { item: LayerData; points: ConnectorPoints; strokeReveal?: number }) {
  const safeReveal = Math.max(0, Math.min(1, Number.isFinite(strokeReveal) ? strokeReveal : 1));
  if (safeReveal <= 0.001) return null;
  const { start, end } = points;
  const {
    thickness, startCap, endCap, route, dash, outlineWidth, outlineColor, length, pointerLength, pointerWidth, dotRadius,
  } = connectorStroke(item, points);
  const rawPath = connectorPathPoints(item, points);
  const { cornerRadius } = connectorSettings(item);
  const isRoundedBend = (route === "elbow" || route === "chamfer" || route === "bracket") && cornerRadius > 0 && rawPath.length >= 3;
  const fullPath = isRoundedBend ? roundPolylinePoints(rawPath, cornerRadius) : rawPath;
  const isPartialStroke = safeReveal < 1;
  // Con `drawStroke` activo recorta la polilínea a la fracción de longitud real para dibujar el tramo progresivamente.
  const path = isPartialStroke ? slicePolylineByFraction(fullPath, safeReveal) : fullPath;
  if (path.length < 2) return null;
  const activeEnd = path[path.length - 1] ?? end;
  const showEndCap = !isPartialStroke || safeReveal >= 0.92;
  const labelOpacity = isPartialStroke ? Math.max(0, Math.min(1, (safeReveal - 0.6) / 0.4)) : 1;
  // En trazos con codo o curvos redondeamos las uniones para mantener un acabado técnico limpio.
  const lineJoin = path.length > 2 ? "round" : "miter";

  // El conector sólido sin borde, curva, codo redondeado ni mira técnica conserva el nodo Arrow directo.
  if (route !== "curve" && !isRoundedBend && dash === "solid" && !(outlineWidth > 0) && startCap !== "target" && endCap !== "target") {
    const flatPoints = path.flatMap((point) => [point.x, point.y]);
    return <>
      <Arrow points={flatPoints}
        stroke={item.color} fill={item.color} strokeWidth={thickness} lineCap="round" lineJoin={lineJoin}
        pointerAtBeginning={startCap === "arrow" && pointerLength > 0}
        pointerAtEnding={showEndCap && endCap === "arrow" && pointerLength > 0}
        pointerLength={pointerLength} pointerWidth={pointerWidth}
        hitStrokeWidth={Math.max(thickness, 12)} />
      {startCap === "dot" && <Circle {...start} radius={dotRadius} fill={item.color} />}
      {showEndCap && endCap === "dot" && <Circle {...activeEnd} radius={dotRadius} fill={item.color} />}
      {labelOpacity > 0.01 && <Group opacity={labelOpacity}><ConnectorLabel item={item} points={points} /></Group>}
    </>;
  }

  // En curvas suaves, guiones, puntos, borde cómic o miras `target` dibujamos trazo y remates aparte para que
  // las flechas se alineen con la tangente real y la línea se detenga en el anillo exterior de la mira.
  let shaft = path.map((point) => ({ ...point }));
  const maxTrim = shaft.length === 2 ? 0.45 : 0.9;
  const trimDist = pointerLength * 0.65;
  const targetRing = targetCapRadii(dotRadius, thickness, 0).ringRadius;
  const startTrim = startCap === "arrow" && pointerLength > 0
    ? trimDist
    : startCap === "target" ? targetRing : 0;
  const endTrim = showEndCap && endCap === "arrow" && pointerLength > 0
    ? trimDist
    : showEndCap && endCap === "target" ? targetRing : 0;
  const hasBothTrimmed = startTrim > 0 && endTrim > 0;
  let drawShaft = true;
  if (route === "curve" || isRoundedBend || startCap === "target" || endCap === "target") {
    // En trazado parcial `drawStroke` acota el recorte contra la longitud actual del tramo, no la total.
    let activeLength = length;
    if (isPartialStroke) {
      activeLength = 0;
      for (let i = 1; i < path.length; i += 1) {
        activeLength += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
      }
    }
    const capBudget = hasBothTrimmed ? activeLength * 0.45 : activeLength * 0.85;
    if (startTrim > 0 && shaft.length >= 2) {
      shaft = trimPolylineFromEnd(shaft, true, Math.min(startTrim, capBudget));
    }
    if (endTrim > 0 && shaft.length >= 2) {
      shaft = trimPolylineFromEnd(shaft, false, Math.min(endTrim, capBudget));
    }
    // Si los remates cubrieron casi todo el recorrido, basta pintar los remates sin un trazo colapsado.
    let remainingLen = 0;
    for (let i = 1; i < shaft.length; i += 1) {
      remainingLen += Math.hypot(shaft[i].x - shaft[i - 1].x, shaft[i].y - shaft[i - 1].y);
    }
    drawShaft = remainingLen >= 0.5;
  } else {
    if (startTrim > 0 && shaft.length >= 2) {
      shaft[0] = trimEndpoint(path[0], path[1], startTrim, maxTrim);
    }
    if (endTrim > 0 && shaft.length >= 2) {
      shaft[shaft.length - 1] = trimEndpoint(path[path.length - 1], path[path.length - 2], endTrim, maxTrim);
    }
  }
  const flatShaft = shaft.flatMap((point) => [point.x, point.y]);
  const dashPattern = connectorDashArray(dash, thickness, outlineWidth);
  const startRef = route === "curve" || isRoundedBend ? pointAlongPathFromEnd(path, true, pointerLength) : path[1];
  const endRef = route === "curve" || isRoundedBend ? pointAlongPathFromEnd(path, false, pointerLength) : path[path.length - 2];
  const startTri = startCap === "arrow" && startRef
    ? arrowTriangle(path[0], startRef, pointerLength, pointerWidth) : null;
  const endTri = showEndCap && endCap === "arrow" && endRef
    ? arrowTriangle(path[path.length - 1], endRef, pointerLength, pointerWidth) : null;
  const outerStroke = thickness + outlineWidth * 2;
  const hitWidth = Math.max(outerStroke, 12);

  return <>
    {outlineWidth > 0 && <>
      {drawShaft && <Line points={flatShaft} stroke={outlineColor} strokeWidth={outerStroke}
        lineCap="round" lineJoin="round" dash={dashPattern} listening={false} />}
      {startTri && <Line points={startTri} closed fill={outlineColor} stroke={outlineColor}
        strokeWidth={outerStroke} lineJoin="round" listening={false} />}
      {endTri && <Line points={endTri} closed fill={outlineColor} stroke={outlineColor}
        strokeWidth={outerStroke} lineJoin="round" listening={false} />}
      {startCap === "dot" && <Circle {...start} radius={dotRadius + outlineWidth} fill={outlineColor} listening={false} />}
      {showEndCap && endCap === "dot" && <Circle {...activeEnd} radius={dotRadius + outlineWidth} fill={outlineColor} listening={false} />}
    </>}
    {drawShaft && <Line points={flatShaft} stroke={item.color} strokeWidth={thickness}
      lineCap="round" lineJoin="round" dash={dashPattern} hitStrokeWidth={hitWidth} />}
    {startTri && <Line points={startTri} closed fill={item.color} stroke={item.color}
      strokeWidth={thickness} lineJoin="round" />}
    {endTri && <Line points={endTri} closed fill={item.color} stroke={item.color}
      strokeWidth={thickness} lineJoin="round" />}
    {startCap === "dot" && <Circle {...start} radius={dotRadius} fill={item.color} />}
    {showEndCap && endCap === "dot" && <Circle {...activeEnd} radius={dotRadius} fill={item.color} />}
    {startCap === "target" && (
      <TargetCap point={start} dotRadius={dotRadius} thickness={thickness} color={item.color}
        outlineWidth={outlineWidth} outlineColor={outlineColor} />
    )}
    {showEndCap && endCap === "target" && (
      <TargetCap point={activeEnd} dotRadius={dotRadius} thickness={thickness} color={item.color}
        outlineWidth={outlineWidth} outlineColor={outlineColor} />
    )}
    {labelOpacity > 0.01 && <Group opacity={labelOpacity}><ConnectorLabel item={item} points={points} /></Group>}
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
