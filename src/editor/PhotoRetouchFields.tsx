import { WandSparkles } from "lucide-react";
import { DesignRange } from "./DesignFields";
import { contactShadowLimits, type LayerData, type PaletteAgreement } from "./model";
import {
  reflectionHeightLimits,
  reflectionOpacityLimits,
  reflectionSettings,
} from "./photoReflection";
import { PhotoKeepZonesFields } from "./PhotoKeepZonesFields";
import { PhotoStyleFields } from "./PhotoStyleFields";

/**
 * Abre el retoque por máscara y permite mejorar la foto, aplicar acabados o velo de color,
 * ajustar su reflejo con desvanecimiento o apoyarla con una sombra de contacto.
 */
export function PhotoRetouchFields({ item, patch, retouch, palette }: {
  item: LayerData;
  patch: (change: Partial<LayerData>) => void;
  retouch: () => void;
  palette?: PaletteAgreement;
}) {
  const reflection = reflectionSettings(item);
  return (
    <>
      <button className="full" onClick={retouch}>
        <WandSparkles size={15} />
        Retocar foto
      </button>
      <label className="check">
        <input
          type="checkbox"
          checked={item.enhanced}
          onChange={(e) => patch({ enhanced: e.target.checked })}
        />
        Mejorar imagen
      </label>
      <PhotoStyleFields item={item} patch={patch} palette={palette} />
      <label className="check">
        <input
          type="checkbox"
          checked={item.reflection}
          onChange={(e) => patch({ reflection: e.target.checked })}
        />
        Reflejo
      </label>
      {item.reflection && (
        <>
          {/* El inspector muestra porcentajes; el documento guarda proporciones entre 0 y 1 igual que la receta. */}
          <DesignRange
            label="Intensidad del reflejo"
            value={Math.round(reflection.opacity * 100)}
            min={Math.round(reflectionOpacityLimits.min * 100)}
            max={Math.round(reflectionOpacityLimits.max * 100)}
            unit=" %"
            onChange={(percent) => patch({ design: { ...item.design, reflectionOpacity: percent / 100 } })}
          />
          <DesignRange
            label="Altura del reflejo"
            value={Math.round(reflection.heightFraction * 100)}
            min={Math.round(reflectionHeightLimits.min * 100)}
            max={Math.round(reflectionHeightLimits.max * 100)}
            unit=" %"
            onChange={(percent) => patch({ design: { ...item.design, reflectionHeight: percent / 100 } })}
          />
        </>
      )}
      {item.kind === "photo" && (
        // El deslizador muestra un porcentaje. El documento guarda la misma fuerza de 0 a 1 que usa la receta.
        <>
          <DesignRange
            label="Sombra de apoyo"
            value={Math.round((item.contactShadow ?? 0) * 100)}
            min={contactShadowLimits.min * 100}
            max={contactShadowLimits.max * 100}
            unit=" %"
            onChange={(percent) => patch({ contactShadow: percent / 100 })}
          />
          <PhotoKeepZonesFields item={item} patch={patch} />
        </>
      )}
    </>
  );
}
