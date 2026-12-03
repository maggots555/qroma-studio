import { useId, useState } from "react";
import { newDocumentFormatGroups } from "./canvasFormats";
import "./CanvasSizeFields.css";

// Los banners web quedan en acceso directo. Los demás grupos se consultan por su uso.
const [featuredGroup, ...otherGroups] = newDocumentFormatGroups;
type FormatGroup = (typeof newDocumentFormatGroups)[number];

/** Llena los campos de ancho y alto del formulario con un formato o con medidas propias en píxeles. */
export function CanvasSizeFields() {
  const groupName = useId();
  // Guardar el texto deja que la persona vacíe un campo mientras escribe otra medida.
  const [width, setWidth] = useState("1080");
  const [height, setHeight] = useState("1080");

  /** Muestra los tamaños de un grupo y marca el que coincide con los dos campos actuales. */
  function formatButtons(formats: FormatGroup["formats"]) {
    return formats.map((format) => (
      <button
        key={format.id}
        type="button"
        aria-pressed={Number(width) === format.width && Number(height) === format.height}
        onClick={() => {
          // Elegir un formato reemplaza las dos medidas para que se puedan afinar en los campos.
          setWidth(String(format.width));
          setHeight(String(format.height));
        }}
      >
        <span>{format.name}</span>
        <span className="canvas-size-dimensions">{format.width} × {format.height} px</span>
      </button>
    ));
  }

  return (
    <div className="canvas-size-fields">
      <fieldset className="canvas-size-featured">
        <legend>{featuredGroup.name}</legend>
        <div className="canvas-size-options">{formatButtons(featuredGroup.formats)}</div>
      </fieldset>
      <div className="canvas-size-groups">
        {otherGroups.map((group) => (
          <details key={group.name} name={groupName}>
            <summary>{group.name}</summary>
            <div className="canvas-size-options">{formatButtons(group.formats)}</div>
          </details>
        ))}
      </div>
      <div className="fields">
        <label>
          Ancho (px)
          <input
            required
            type="number"
            name="width"
            min={1}
            max={8192}
            value={width}
            onChange={(event) => setWidth(event.currentTarget.value)}
          />
        </label>
        <label>
          Alto (px)
          <input
            required
            type="number"
            name="height"
            min={1}
            max={8192}
            value={height}
            onChange={(event) => setHeight(event.currentTarget.value)}
          />
        </label>
      </div>
    </div>
  );
}
