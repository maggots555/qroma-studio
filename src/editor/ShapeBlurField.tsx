import { DesignRange } from "./DesignFields";
import type { LayerData } from "./model";
import { acceptsShapeBlur, shapeBlurLimits } from "./shapeBlur";

/**
 * Control deslizador del inspector para el desenfoque gaussiano (`design.blur`) de formas gráficas.
 * Al volver a 0 elimina `blur` de `design` para conservar limpio el documento v1.
 */
export function ShapeBlurField({
  item,
  change,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
}) {
  if (!acceptsShapeBlur(item)) return null;
  const design = item.design;
  const blur = design?.blur ?? 0;

  return (
    <DesignRange
      label="Desenfoque"
      min={shapeBlurLimits.min}
      max={shapeBlurLimits.max}
      step={1}
      value={Math.round(blur)}
      unit=" px"
      onChange={(value) => {
        const { blur: _removed, ...rest } = design ?? {};
        change({ design: value > 0 ? { ...rest, blur: value } : Object.keys(rest).length ? rest : undefined });
      }}
    />
  );
}
