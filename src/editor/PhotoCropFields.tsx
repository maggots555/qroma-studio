import { DesignRange } from "./DesignFields";
import { photoZoomLimits, type LayerData } from "./model";

/** Permite definir el encuadre base y elegir cuánto acercar y desplazar una foto dentro de su marco. */
export function PhotoCropFields({ item, patch }: {
  item: LayerData;
  patch: (change: Partial<LayerData>) => void;
}) {
  // Los documentos anteriores conservan el encuadre al 100 %. El valor del control es un porcentaje.
  const zoom = item.photoZoom ?? photoZoomLimits.min;
  // Al acercar una foto ajustada al marco también hace falta poder elegir la parte visible.
  const showPosition = item.fit === "cover" || zoom > photoZoomLimits.min;

  return (
    <>
      <label>
        Encuadre
        <select
          value={item.fit}
          onChange={(event) => patch({ fit: event.target.value as LayerData["fit"] })}
        >
          <option value="contain">Mostrar completa</option>
          <option value="cover">Llenar marco</option>
        </select>
      </label>
      {item.kind === "photo" && (
        <DesignRange
          label="Zoom de la foto"
          value={Math.round(zoom * 100)}
          min={photoZoomLimits.min * 100}
          max={photoZoomLimits.max * 100}
          unit=" %"
          onChange={(percent) => patch({ photoZoom: percent / 100 })}
        />
      )}
      {showPosition && (
        <>
          <label>
            Posición horizontal
            <input
              type="range"
              min={0}
              max={100}
              value={item.focusX * 100}
              onChange={(event) => patch({ focusX: event.target.valueAsNumber / 100 })}
            />
          </label>
          <label>
            Posición vertical
            <input
              type="range"
              min={0}
              max={100}
              value={item.focusY * 100}
              onChange={(event) => patch({ focusY: event.target.valueAsNumber / 100 })}
            />
          </label>
        </>
      )}
    </>
  );
}
