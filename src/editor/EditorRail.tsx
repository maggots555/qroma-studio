import { CircleHelp, Hand, Info, MousePointer2 } from "lucide-react";
import { layerIcons, layerToolNames, type LayerTool } from "./LayerPanels";

// Son las inserciones del riel, en el orden en que se recorren. La lista de capas usa las mismas herramientas.
const railTools = ["text", "photo", "badge", "graphic", "diagonals", "logo", "brandKit"] as const satisfies readonly LayerTool[];

/**
 * Muestra la barra lateral de herramientas del lienzo.
 * Seleccionar y desplazar cambian el gesto; el resto inserta una capa o abre su galería.
 * Ayuda y Acerca de viven al pie para mantener despejada la barra superior.
 */
export function EditorRail({
  hand,
  piece,
  canSelect,
  busy,
  onSelect,
  onTogglePan,
  onAdd,
  onHelp,
  onAbout,
}: {
  hand: boolean;
  piece: boolean;
  canSelect: boolean;
  busy: boolean;
  onSelect: () => void;
  onTogglePan: () => void;
  onAdd: (tool: LayerTool) => void;
  onHelp: () => void;
  onAbout: () => void;
}) {
  return (
    <aside className="rail" aria-label="Herramientas" inert={busy}>
      <div className="rail-scroll">
        <div className="rail-group">
          {canSelect && (
            <button
              className={hand ? "rail-tool" : "rail-tool chosen"}
              title="Seleccionar"
              aria-pressed={!hand}
              onClick={onSelect}
            >
              <MousePointer2 />
              <small>Selección</small>
            </button>
          )}
          <button
            className={"rail-tool " + (hand ? "chosen" : "")}
            aria-pressed={hand}
            onClick={onTogglePan}
          >
            <Hand />
            <small>Desplazar</small>
          </button>
        </div>
        {!piece && (
          <div className="rail-group">
            {railTools.map((tool) => {
              const Icon = layerIcons[tool];
              return (
                <button
                  className="rail-tool"
                  key={tool}
                  title={tool === "brandKit" ? "Kit de marca local" : "Añadir " + layerToolNames[tool].toLowerCase()}
                  aria-haspopup={tool === "graphic" || tool === "brandKit" ? "dialog" : undefined}
                  onClick={() => onAdd(tool)}
                >
                  <Icon />
                  <small>{railLabel(tool)}</small>
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div className="rail-foot">
        <button type="button" className="rail-tool" aria-haspopup="dialog" onClick={onHelp}>
          <CircleHelp aria-hidden="true" />
          <small>Ayuda</small>
        </button>
        <button type="button" className="rail-tool" aria-haspopup="dialog" onClick={onAbout}>
          <Info aria-hidden="true" />
          <small>Acerca de</small>
        </button>
      </div>
    </aside>
  );
}

/**
 * Elige la etiqueta corta del riel para que quepa en la barra angosta.
 */
function railLabel(tool: (typeof railTools)[number]) {
  if (tool === "badge") return "Oferta";
  if (tool === "photo") return "Imagen";
  if (tool === "graphic") return "Forma";
  if (tool === "brandKit") return "Marca";
  return layerToolNames[tool];
}
