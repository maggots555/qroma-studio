import { DesignRange } from "./DesignFields";
import type { LayerData } from "./model";
import {
  photoFilterIntensityLimits,
  photoToneAdjustments,
  photoToneLimits,
} from "./photoStyle";

/**
 * Controles del inspector para regular la intensidad del acabado fotográfico (`photoFilterIntensity`)
 * y los ajustes básicos de luz y color (`photoBrightness`, `photoContrast` y `photoSaturation`).
 * Las unidades coinciden exactamente con el documento v1: 0 a 1 (mostrado en %) para intensidad
 * y -100 a 100 (0 = neutro) para brillo, contraste y saturación.
 */
export function PhotoToneFields({
  item,
  patch,
}: {
  item: LayerData;
  patch: (change: Partial<LayerData>) => void;
}) {
  if (item.kind !== "photo") return null;
  const design = item.design;
  const filter = design?.photoFilter ?? "none";
  const tone = photoToneAdjustments(item);

  /** Actualiza un ajuste de tono eliminando el campo cuando vuelve a 0 para mantener limpio el JSON v1. */
  const updateToneField = (
    key: "photoBrightness" | "photoContrast" | "photoSaturation",
    value: number,
  ) => {
    const rest = { ...design };
    if (value === 0) delete rest[key];
    else rest[key] = value;
    patch({ design: Object.keys(rest).length ? rest : undefined });
  };

  return (
    <>
      {filter !== "none" && (
        <DesignRange
          label="Intensidad del acabado"
          value={Math.round(tone.filterIntensity * 100)}
          min={photoFilterIntensityLimits.min * 100}
          max={photoFilterIntensityLimits.max * 100}
          unit=" %"
          onChange={(percent) => patch({
            design: {
              ...design,
              photoFilterIntensity: percent / 100,
            },
          })}
        />
      )}
      <DesignRange
        label="Brillo"
        value={Math.round(tone.brightness)}
        min={photoToneLimits.min}
        max={photoToneLimits.max}
        unit=" %"
        onChange={(value) => updateToneField("photoBrightness", value)}
      />
      <DesignRange
        label="Contraste"
        value={Math.round(tone.contrast)}
        min={photoToneLimits.min}
        max={photoToneLimits.max}
        unit=" %"
        onChange={(value) => updateToneField("photoContrast", value)}
      />
      <DesignRange
        label="Saturación"
        value={Math.round(tone.saturation)}
        min={photoToneLimits.min}
        max={photoToneLimits.max}
        unit=" %"
        onChange={(value) => updateToneField("photoSaturation", value)}
      />
    </>
  );
}
