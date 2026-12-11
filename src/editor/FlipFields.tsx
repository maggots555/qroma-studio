import { acceptsLayerFlip } from "./layerFlip";
import type { LayerData } from "./model";

/**
 * Controles de espejo horizontal (`design.flip`) y vertical (`design.flipY`) para cualquier capa
 * compatible (fotos, diagonales dibujadas y formas vectoriales sin imagen).
 * Se muestra solo en las capas cuya geometría admite reflejo sin contradecir su orientación propia.
 */
export function FlipFields({
  item,
  change,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
}) {
  if (!acceptsLayerFlip(item)) return null;
  const design = item.design;
  return (
    <>
      <label className="check">
        <input
          type="checkbox"
          checked={Boolean(design?.flip)}
          onChange={(event) => change({ design: { ...design, flip: event.target.checked } })}
        />
        Voltear horizontalmente
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={Boolean(design?.flipY)}
          onChange={(event) => change({ design: { ...design, flipY: event.target.checked } })}
        />
        Voltear verticalmente
      </label>
    </>
  );
}
