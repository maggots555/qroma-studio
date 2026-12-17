import { useState } from "react";
import type { BrandAsset } from "./brandKit";
import { photoSampleGroups, photoSamples } from "./photoCatalog";
import { photoMatchesQuery } from "./photoCatalogFilter";

/**
 * Selector de imágenes de muestra para una capa de foto, con búsqueda en tiempo real por nombre,
 * emoción o dirección visual (`izquierda`, `derecha`, `frente`) usando el mismo filtro del catálogo MCP.
 */
export function PhotoSamplePicker({
  assetId,
  kitPhotos,
  onPick,
}: {
  assetId: string | null;
  kitPhotos: readonly BrandAsset[];
  onPick: (chosenId: string) => void;
}) {
  const [query, setQuery] = useState("");
  // Si la foto actual proviene del catálogo o del Kit de diseño local, la deja seleccionada en la lista.
  const selectedSample = photoSamples.find(({ id }) => id === assetId)?.id
    ?? kitPhotos.find(({ id }) => id === assetId)?.id
    ?? "";

  const trimmed = query.trim();
  const visibleKitPhotos = trimmed
    ? kitPhotos.filter((photo) => photoMatchesQuery(photo, trimmed))
    : kitPhotos;
  const visibleGroups = photoSampleGroups
    .map((group) => ({
      label: group.label,
      photos: trimmed
        ? group.photos.filter((photo) => photoMatchesQuery(photo, trimmed))
        : group.photos,
    }))
    .filter((group) => group.photos.length > 0);
  const totalMatches = visibleKitPhotos.length + visibleGroups.reduce((sum, group) => sum + group.photos.length, 0);
  const selectionVisible = !selectedSample
    || visibleKitPhotos.some(({ id }) => id === selectedSample)
    || visibleGroups.some(({ photos }) => photos.some(({ id }) => id === selectedSample));

  return (
    <>
      <label>
        Buscar en colección
        <input
          type="search"
          aria-label="Buscar imagen de muestra"
          placeholder="Nombre, emoción o dirección (coma = varias)…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <label>
        Imagen de muestra
        <select
          value={selectionVisible ? selectedSample : ""}
          onChange={(event) => {
            const chosen = event.target.value;
            const valid = photoSamples.some(({ id }) => id === chosen)
              || kitPhotos.some(({ id }) => id === chosen);
            if (valid) onPick(chosen);
          }}
        >
          <option value="" disabled>
            {trimmed
              ? (totalMatches > 0 ? `${totalMatches} coincidencia${totalMatches === 1 ? "" : "s"}` : "Sin coincidencias")
              : "Elegir de la colección"}
          </option>
          {visibleKitPhotos.length > 0 && (
            <optgroup label="Mi kit de diseño">
              {visibleKitPhotos.map(({ id, label: name }) => <option key={id} value={id}>{name}</option>)}
            </optgroup>
          )}
          {/* La clave de la foto sigue siendo la misma al ordenar las opciones por familia. */}
          {visibleGroups.map(({ label, photos }) => (
            <optgroup key={label} label={label}>
              {photos.map(({ id, label: name }) => <option key={id} value={id}>{name}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
    </>
  );
}
