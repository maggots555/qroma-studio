import { clipFrameCandidates } from "./layerClip";
import type { LayerData } from "./model";

/**
 * Selector del inspector para recortar la capa seleccionada dentro del contorno interior
 * de otra capa marco (texto como máscara tipográfica, rectángulo, círculo, globo o forma rellena).
 */
export function ClipFields({
  item,
  layers,
  onChange,
}: {
  item: LayerData;
  layers?: readonly LayerData[];
  onChange: (clipTo: string | undefined) => void;
}) {
  if (!layers) return null;
  const candidates = clipFrameCandidates(item, layers);
  if (!candidates.length && !item.clipTo) return null;
  const active = item.clipTo && candidates.some((entry) => entry.id === item.clipTo) ? item.clipTo : "";

  return (
    <>
      <label>
        Recortar en marco
        <select
          aria-label="Recortar en marco"
          value={active}
          onChange={(event) => onChange(event.target.value || undefined)}
        >
          <option value="">Sin recorte</option>
          {candidates.map((frame) => (
            <option key={frame.id} value={frame.id}>{frame.name}</option>
          ))}
        </select>
      </label>
      {active && (
        <small>
          Solo se muestra la parte que cae dentro de las letras o el borde interior del marco elegido.
        </small>
      )}
    </>
  );
}
