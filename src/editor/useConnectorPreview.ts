import { useState, type RefObject } from "react";
import type Konva from "konva";
import {
  connectorEndpointPatch, connectorFraction, connectorLocalPoint, connectorPoints,
  connectorTargetAt, isConnector, type ConnectorEnd, type ConnectorPoint,
} from "./connectors";
import type { LayerData } from "./model";

type Frame = Pick<LayerData, "x" | "y" | "width" | "height" | "rotation">;

/** Mantiene los extremos sobre sus capas durante los gestos temporales de Konva y entrega una edición al soltar. */
export function useConnectorPreview(
  layers: readonly LayerData[], content: RefObject<Konva.Group | null>,
  onChange?: (id: string, patch: Partial<LayerData>) => void,
) {
  const [live, setLive] = useState<ReadonlyMap<string, Frame>>();
  const [draft, setDraft] = useState<{ id: string; end: ConnectorEnd; point: ConnectorPoint }>();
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

  /** Devuelve los extremos en el anuncio y sustituye el que la persona está arrastrando. */
  function points(item: LayerData) {
    const frames = live ?? saved;
    const result = connectorPoints(item, frames, frames.get(item.id) ?? item);
    if (draft?.id === item.id) result[draft.end] = draft.point;
    return result;
  }

  /** Lleva los extremos a los ejes del grupo de dibujo, que ya aplica el giro y la posición de la capa. */
  function localPoints(item: LayerData) {
    const resolved = points(item);
    const frame = live?.get(item.id) ?? item;
    return { start: connectorLocalPoint(frame, resolved.start), end: connectorLocalPoint(frame, resolved.end) };
  }

  /** Previsualiza el extremo en píxeles del anuncio mientras sigue al puntero. */
  function moveEnd(id: string, end: ConnectorEnd, point: ConnectorPoint) {
    setDraft({ id, end, point });
  }

  /** Guarda un extremo libre o lo fija a la capa visible bajo el puntero. */
  function commitEnd(item: LayerData, end: ConnectorEnd, point?: ConnectorPoint, free = false) {
    setDraft(undefined);
    if (!point) return;
    const target = free ? undefined : connectorTargetAt(layers, point);
    onChange?.(item.id, connectorEndpointPatch(item, end, target ? connectorFraction(target, point) : point, target));
  }

  return { refresh, reset, points, localPoints, moveEnd, commitEnd };
}
