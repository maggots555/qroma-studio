import { useRef, useState, type RefObject } from "react";
import type Konva from "konva";
import { canvasAlignment } from "./canvasAlignment";
import type { GuidePositions } from "./CanvasGuides";
import { layerSelectionBounds, type LayerPosition } from "./layerLayout";
import type { LayerData, TemplateDocument } from "./model";

type DragEvent = Konva.KonvaEventObject<globalThis.DragEvent>;
type DragMember = { node: Konva.Node; layer: LayerData };
type LayerDrag = {
  leader: DragMember;
  members: DragMember[];
  bounds: NonNullable<ReturnType<typeof layerSelectionBounds>>;
  offset: { x: number; y: number };
  guides: GuidePositions | null;
};

/** Mueve una capa o la selección completa en Konva y entrega todas las posiciones juntas al soltar. */
export function useLayerDrag({ doc, selected, scale, snap, content, onSelect, onMove }: {
  doc: TemplateDocument;
  selected: LayerData[];
  scale: number;
  snap: boolean;
  content: RefObject<Konva.Group | null>;
  onSelect?: (id: string) => void;
  onMove?: (positions: readonly LayerPosition[]) => boolean;
}) {
  const drag = useRef<LayerDrag | null>(null);
  const outline = useRef<Konva.Rect>(null);
  const [guides, setGuides] = useState<GuidePositions | null>(null);
  const bounds = selected.length > 1 ? layerSelectionBounds(selected, doc.layers) : null;
  // Si React vuelve a dibujar mientras se arrastra el grupo, conserva la posición del recuadro bajo el mouse.
  const preview = drag.current && drag.current.members.length > 1 ? drag.current.offset : null;
  const selectionBox = bounds && {
    ...bounds,
    x: bounds.x + (preview?.x ?? 0),
    y: bounds.y + (preview?.y ?? 0),
  };

  /** Guarda la caja y las posiciones originales para mover todas las capas el mismo número de píxeles. */
  function startDrag(layer: LayerData, { currentTarget: node }: DragEvent) {
    // Un segundo contacto no debe reemplazar el gesto que ya controla esta selección.
    if (drag.current) {
      if (node !== drag.current.leader.node) node.stopDrag();
      return;
    }

    const leader = { node, layer };
    const group = bounds && selected.some((item) => item.id === layer.id);
    const nodes = new Map(content.current?.getChildren().map((child) => [child.id(), child]));
    const members = group
      ? selected.flatMap((item) => {
          const child = nodes.get(item.id);
          return child ? [{ node: child, layer: item }] : [];
        })
      : [leader];
    const dragBounds = layerSelectionBounds(members.map((item) => item.layer), doc.layers);
    if (!dragBounds) return;
    drag.current = { leader, members, bounds: dragBounds, offset: { x: 0, y: 0 }, guides: null };
    // Arrastrar una capa fuera del grupo empieza una selección individual.
    if (!group) onSelect?.(layer.id);
  }

  /** Desplaza el grupo en el lienzo y ajusta su caja exterior al centro o los bordes si se acerca a ellos. */
  function moveDrag({ currentTarget: node }: DragEvent) {
    const active = drag.current;
    if (!active || node !== active.leader.node) return;

    const x = node.x() - active.leader.layer.x;
    const y = node.y() - active.leader.layer.y;
    const aligned = snap ? canvasAlignment({ ...active.bounds, x: active.bounds.x + x, y: active.bounds.y + y }, doc, scale) : null;
    // Calcula el desplazamiento desde el borde exacto para evitar sumar el error del puntero al ajuste.
    const offset = {
      x: aligned?.x ? aligned.x.position - active.bounds.x : x,
      y: aligned?.y ? aligned.y.position - active.bounds.y : y,
    };
    const positions = aligned?.x || aligned?.y ? { x: aligned.x?.guide ?? null, y: aligned.y?.guide ?? null } : null;
    active.offset = offset;
    active.guides = positions;

    // Parte siempre de la posición original de cada capa, así el ajuste nunca altera la separación del grupo.
    for (const item of active.members) item.node.position({ x: item.layer.x + offset.x, y: item.layer.y + offset.y });
    if (active.members.length > 1) outline.current?.position({ x: active.bounds.x + offset.x, y: active.bounds.y + offset.y });
    setGuides((previous) => previous?.x === positions?.x && previous?.y === positions?.y ? previous : positions);
  }

  /** Cierra el gesto, guarda las posiciones en una edición y retira las guías visuales. */
  function finishDrag({ currentTarget: node, evt }: DragEvent) {
    const active = drag.current;
    if (!active || node !== active.leader.node) return;
    drag.current = null;
    setGuides(null);

    const multiple = active.members.length > 1;
    const current = new Map(doc.layers.map((layer) => [layer.id, layer]));
    // Si se modificó la composición durante el gesto, conserva las posiciones más recientes del documento.
    const stale = active.members.some(({ layer }) => {
      const latest = current.get(layer.id);
      return !latest || latest.x !== layer.x || latest.y !== layer.y || latest.rotation !== layer.rotation ||
        latest.width !== layer.width || latest.height !== layer.height;
    });
    const selectedIds = new Set(selected.map((layer) => layer.id));
    const groupChanged = multiple && (active.members.length !== selectedIds.size ||
      active.members.some(({ layer }) => !selectedIds.has(layer.id)));
    // Konva también termina el arrastre sin evento si se deshabilita o se elimina el nodo.
    const cancelled = stale || groupChanged || !evt || evt.type === "touchcancel";

    // El ajuste conserva fracciones exactas. Al mover un grupo libremente, redondea el desplazamiento común.
    const origin = multiple ? { x: 0, y: 0 } : active.leader.layer;
    const dx = snap && active.guides?.x != null ? active.offset.x : Math.round(origin.x + active.offset.x) - origin.x;
    const dy = snap && active.guides?.y != null ? active.offset.y : Math.round(origin.y + active.offset.y) - origin.y;
    const moves = active.members.map(({ layer }) => ({ id: layer.id, x: layer.x + dx, y: layer.y + dy }));
    const applied = !cancelled && onMove?.(moves);
    for (const [index, item] of active.members.entries()) {
      const position = applied ? moves[index] : current.get(item.layer.id) ?? item.layer;
      item.node.position({ x: position.x, y: position.y });
    }
    if (multiple && bounds) outline.current?.position(applied ? { x: active.bounds.x + dx, y: active.bounds.y + dy } : bounds);
  }

  return { startDrag, moveDrag, finishDrag, outline, selectionBox, guides };
}
