import { useState, type RefObject } from "react";
import type Konva from "konva";
import {
  connectorEndpointPatch, connectorLocalPoint, connectorPoints,
  isConnector, type ConnectorEnd, type ConnectorPoint,
} from "./connectors";
import { connectorMagneticSnap, type ConnectorSnap } from "./connectorPorts";
import type { LayerData } from "./model";

type Frame = Pick<LayerData, "x" | "y" | "width" | "height" | "rotation">;

/** Mantiene los extremos sobre sus capas durante los gestos temporales de Konva y aplica imán visual al arrastrar tiradores. */
export function useConnectorPreview(
  layers: readonly LayerData[], content: RefObject<Konva.Group | null>,
  onChange?: (id: string, patch: Partial<LayerData>) => void,
) {
  const [live, setLive] = useState<ReadonlyMap<string, Frame>>();
  const [draft, setDraft] = useState<{
    id: string; end: ConnectorEnd; rawPoint: ConnectorPoint; previewPoint: ConnectorPoint; snap: ConnectorSnap | null;
  }>();
  const saved = new Map(layers.map((item) => [item.id, item]));
  const hasConnectors = layers.some((item) => item.visible && isConnector(item));

  /** Lee posición, giro y escala mientras Konva aún tiene un gesto en curso. */
  function refresh() {
    if (!hasConnectors || !onChange || !content.current) return;
    const frames = new Map<string, Frame>(saved);
    for (const node of content.current.getChildren()) {
      // Durante el resize, Konva cambia scale. El documento guarda el ancho y alto al terminar el gesto.
      frames.set(node.id(), {
        x: node.x(), y: node.y(), rotation: node.rotation(),
        width: node.width() * node.scaleX(), height: node.height() * node.scaleY(),
      });
    }
    setLive(frames);
  }

  /** Retira las cajas temporales cuando el editor confirma o cancela un movimiento. */
  function reset() {
    setLive(undefined);
  }

  /** Devuelve los extremos dibujados de la flecha; con imán activo, el extremo salta al puerto y el contrario automático gira hacia él. */
  function points(item: LayerData) {
    const frames = live ?? saved;
    const override = draft?.id === item.id ? { end: draft.end, point: draft.previewPoint } : undefined;
    return connectorPoints(item, frames, frames.get(item.id) ?? item, override);
  }

  /** Devuelve las posiciones de los tiradores arrastrables sin pelear con el puntero de Konva durante el arrastre. */
  function handlePoints(item: LayerData) {
    const resolved = points(item);
    if (draft?.id === item.id) return { ...resolved, [draft.end]: draft.rawPoint };
    return resolved;
  }

  /** Lleva los extremos a los ejes del grupo de dibujo, que ya aplica el giro y la posición de la capa. */
  function localPoints(item: LayerData) {
    const resolved = points(item);
    const frame = live?.get(item.id) ?? item;
    return { start: connectorLocalPoint(frame, resolved.start), end: connectorLocalPoint(frame, resolved.end) };
  }

  /** Previsualiza el extremo arrastrado aplicando atracción magnética a los bordes y centro de la capa bajo el puntero. */
  function moveEnd(id: string, end: ConnectorEnd, point: ConnectorPoint, scale = 1, free = false) {
    const snap = connectorMagneticSnap(layers, point, scale, free);
    setDraft({ id, end, rawPoint: point, previewPoint: snap?.previewPoint ?? point, snap });
  }

  /** Guarda un extremo libre o lo fija a la capa bajo el puntero (con imán a borde/automático si cayó cerca). */
  function commitEnd(item: LayerData, end: ConnectorEnd, point?: ConnectorPoint, scale = 1, free = false) {
    setDraft(undefined);
    if (!point) return;
    const snap = connectorMagneticSnap(layers, point, scale, free);
    onChange?.(
      item.id,
      snap
        ? connectorEndpointPatch(item, end, snap.fraction, snap.target, snap.auto)
        : connectorEndpointPatch(item, end, point),
    );
  }

  /** Devuelve el imán visual activo solo si corresponde al conector que se está editando. */
  function snapFor(id: string): ConnectorSnap | null {
    return draft?.id === id ? draft.snap : null;
  }

  return { refresh, reset, points, handlePoints, localPoints, moveEnd, commitEnd, snapFor };
}
