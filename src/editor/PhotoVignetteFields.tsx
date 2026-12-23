import { DesignRange } from "./DesignFields";
import type { LayerData } from "./model";
import { acceptsPhotoVignette, photoVignetteLimits } from "./photoVignette";

/**
 * Control del inspector para el viñeteado fotográfico suave (`design.photoVignette`).
 * Muestra un deslizador porcentual de 0 a 100 % que guarda un factor de 0 a 1 en el documento v1;
 * al volver a 0 % elimina el campo de `design` para mantener limpio el archivo.
 */
export function PhotoVignetteFields({
  item,
  patch,
}: {
  item: LayerData;
  patch: (change: Partial<LayerData>) => void;
}) {
  if (!acceptsPhotoVignette(item)) return null;
  const design = item.design;
  const strength = design?.photoVignette ?? 0;

  return (
    <DesignRange
      label="Viñeteado"
      min={photoVignetteLimits.min * 100}
      max={photoVignetteLimits.max * 100}
      step={1}
      value={Math.round(strength * 100)}
      unit=" %"
      onChange={(percent) => {
        const { photoVignette: _drop, ...rest } = design ?? {};
        if (percent <= 0) {
          patch({ design: Object.keys(rest).length ? rest : undefined });
          return;
        }
        patch({
          design: {
            ...rest,
            photoVignette: Number((percent / 100).toFixed(2)),
          },
        });
      }}
    />
  );
}
