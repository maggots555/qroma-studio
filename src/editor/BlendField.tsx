import { blendModeLabels, blendModes, type BlendMode } from "./layerBlend";

/**
 * Elige cómo se combina la capa con lo que ya está dibujado.
 * Normal no se guarda: el documento solo recuerda multiply, screen u overlay.
 */
export function BlendField({
  value, onChange,
}: {
  value: BlendMode | undefined;
  onChange: (blend: BlendMode | undefined) => void;
}) {
  return (
    <label>
      Mezcla
      <select
        aria-label="Mezcla"
        value={value ?? ""}
        onChange={(event) => {
          const next = event.target.value;
          // La opción vacía vuelve al dibujo de siempre y borra el campo al guardar.
          onChange(next === "" ? undefined : blendModes.find((mode) => mode === next));
        }}
      >
        <option value="">Normal</option>
        {blendModes.map((mode) => <option key={mode} value={mode}>{blendModeLabels[mode]}</option>)}
      </select>
    </label>
  );
}
