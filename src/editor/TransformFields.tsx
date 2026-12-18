import { useState } from "react";
import { NumberField } from "./NumberField";
import {
  rotateLayerPatch,
  rotationPivotLabels,
  rotationPivots,
  type RotationPivot,
} from "./layerRotation";
import type { LayerData } from "./model";

/**
 * Muestra la posición (`X`, `Y`) y tamaño (`Ancho`, `Alto`) en píxeles, el giro en grados (`Giro`)
 * y el selector de pivote (`Pivote de giro`) de la capa seleccionada.
 *
 * Por defecto el pivote inicia en `"top-left"` para conservar la edición directa del origen `(x, y)`;
 * al elegir `"center"` u otro punto de la caja, cada cambio de `Giro` recalcula `(x, y)` con el mismo
 * motor que la operación `rotate` de las recetas para que ese punto permanezca inmóvil en el lienzo.
 */
export function TransformFields({
  item,
  patch,
}: {
  item: LayerData;
  patch: (change: Partial<LayerData>) => void;
}) {
  const [pivot, setPivot] = useState<RotationPivot>("top-left");
  // El mínimo evita una caja sin superficie. La posición y el giro pueden ser negativos.
  const fields = [
    ["x", "X"],
    ["y", "Y"],
    ["width", "Ancho"],
    ["height", "Alto"],
    ["rotation", "Giro"],
  ] as const;

  return (
    <>
      <div className="fields" role="group" aria-label="Posición, tamaño y giro">
        {fields.map(([key, label]) => (
          <NumberField
            key={key}
            label={label}
            value={item[key]}
            min={key === "width" || key === "height" ? 1 : undefined}
            onChange={(value) => {
              if (key === "rotation") {
                patch(rotateLayerPatch(item, value, pivot));
              } else {
                patch({ [key]: value });
              }
            }}
          />
        ))}
      </div>
      <label>
        Pivote de giro
        <select
          aria-label="Pivote de giro"
          value={pivot}
          onChange={(event) => {
            const next = rotationPivots.find((option) => option === event.target.value);
            if (next) setPivot(next);
          }}
        >
          {rotationPivots.map((option) => (
            <option key={option} value={option}>
              {rotationPivotLabels[option]}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
