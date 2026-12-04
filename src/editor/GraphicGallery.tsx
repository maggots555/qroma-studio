import { useState } from "react";
import { Layer, Stage } from "react-konva";
import { PatternArtwork } from "./DesignArtwork";
import type { techDesigns } from "./designs";
import { Dialog } from "./Dialogs";
import { galleryGroups, galleryOptions, type GalleryStyle } from "./graphicGalleryOptions";
import { graphics } from "./graphics";
import { layer } from "./model";
import "./GraphicGallery.css";

/** Prepara un nombre para compararlo sin distinguir mayúsculas ni acentos. */
function searchKey(value: string) {
  return value.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

/** Dibuja la miniatura con el mismo patrón que se verá en el anuncio. */
function PatternPreview({ design }: { design: (typeof techDesigns)[number] }) {
  const width = 82;
  const height = Math.round(Math.min(42, width / design.ratio));
  // La miniatura usa su propia caja en píxeles para que el motivo conserve la proporción del catálogo.
  const preview = layer("graphic", design.label, { width, height, style: design.id, ink: design.ink });
  return <span className="pattern-preview" aria-hidden="true">
    <Stage width={width} height={height} listening={false}>
      <Layer listening={false}><PatternArtwork item={preview} style={design.id} /></Layer>
    </Stage>
  </span>;
}

/**
 * Muestra formas vectoriales y patrones gráficos con búsqueda por nombre.
 * Al elegir una miniatura, entrega su clave al editor mediante onPick.
 * Cerrar el diálogo con onClose permite volver al anuncio sin agregar una capa.
 */
export function GraphicGallery({ onPick, onClose }: {
  onPick: (style: GalleryStyle) => void;
  onClose: () => void;
}) {
  const [category, setCategory] = useState<(typeof galleryGroups)[number]>("Gráficos");
  const [search, setSearch] = useState("");
  const query = searchKey(search);
  // La búsqueda recorre todas las categorías para encontrar un recurso sin conocer su sección.
  const options = galleryOptions.filter(({ label, groups }) =>
    query ? searchKey(label).includes(query) : groups.some((group) => group === category),
  );
  return (
    <Dialog title="Insertar forma" onClose={onClose} wide>
      <input type="search" aria-label="Buscar formas" placeholder="Buscar formas…" value={search}
        onChange={(event) => setSearch(event.target.value)} />
      <div className="segments graphic-groups" role="group" aria-label="Tipo de recurso">
        {galleryGroups.map((group) => (
          <button key={group} aria-pressed={!query && category === group} onClick={() => {
            setSearch("");
            setCategory(group);
          }}>
            {group}
          </button>
        ))}
      </div>
      {!options.length && <p role="status">No hay formas con ese nombre.</p>}
      <div className="graphic-options" role="group" aria-label={query ? "Resultados de búsqueda" : category}>
        {options.map((option) => {
          // Los patrones necesitan el lienzo. Las formas usan el mismo trazado vectorial que en el anuncio.
          if ("pattern" in option) return <button key={option.id} onClick={() => onPick(option.id)}>
            <PatternPreview design={option.pattern} />
            {option.label}
          </button>;
          const item = graphics[option.id];
          if (option.id === "spotlight") {
            return (
              <button key={option.id} onClick={() => onPick(option.id)}>
                <svg aria-hidden="true" viewBox="0 0 100 100">
                  <defs>
                    <radialGradient id="gallery-spotlight-preview" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="currentColor" stopOpacity="0.95" />
                      <stop offset="45%" stopColor="currentColor" stopOpacity="0.45" />
                      <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
                    </radialGradient>
                  </defs>
                  <circle cx="50" cy="50" r="50" fill="url(#gallery-spotlight-preview)" />
                </svg>
                {option.label}
              </button>
            );
          }
          return (
            <button key={option.id} onClick={() => onPick(option.id)}>
              <svg aria-hidden="true" viewBox={`0 0 ${item.width} ${item.height}`}>
                <path d={item.path} fill="currentColor" />
              </svg>
              {option.label}
            </button>
          );
        })}
      </div>
    </Dialog>
  );
}
