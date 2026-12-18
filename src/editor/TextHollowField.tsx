import type { LayerData } from "./model";
import { acceptsTextHollow, isTextHollow, textHollowStrokeWidth } from "./textHollow";

/**
 * Interruptor del inspector para activar o apagar el modo de texto hueco / solo contorno (`design.textHollow`).
 * Al encenderlo por primera vez sin contorno previo, propone un grosor proporcional a `fontSize` y hereda `ink`
 * como color inicial del trazo para que el resultado sea legible de inmediato en el lienzo.
 */
export function TextHollowField({
  item,
  change,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
}) {
  if (!acceptsTextHollow(item)) return null;
  const design = item.design;
  const active = isTextHollow(item);

  return (
    <label className="check">
      <input
        type="checkbox"
        checked={active}
        onChange={(event) => {
          const checked = event.target.checked;
          const { textHollow: _removed, ...rest } = design ?? {};
          if (!checked) {
            change({ design: Object.keys(rest).length ? rest : undefined });
            return;
          }
          const nextWidth = (design?.textOutlineWidth ?? 0) > 0
            ? design!.textOutlineWidth
            : textHollowStrokeWidth(design, item.fontSize);
          const nextColor = design?.textOutlineColor ?? item.ink;
          change({
            design: {
              ...rest,
              textHollow: true,
              textOutlineWidth: nextWidth,
              textOutlineColor: nextColor,
            },
          });
        }}
      />
      Texto hueco (solo contorno)
    </label>
  );
}
