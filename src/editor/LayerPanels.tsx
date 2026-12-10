import { useState, type ReactNode } from "react";
import {
  ArrowDown, ArrowUp, BadgePercent, Copy, Eye, EyeOff, Image,
  Layers3, LockKeyhole, LockKeyholeOpen, Plus, Shapes, SlidersHorizontal,
  Square, SquareSlash, Stamp, SwatchBook, Trash2, Type,
} from "lucide-react";
import { diagonalDesignOf } from "./diagonals";
import { kindNames, type Kind, type LayerData } from "./model";

// El menú y la barra comparten las acciones de inserción. Kit de diseño abre el almacén local en IndexedDB.
export type LayerTool = Kind | "diagonals" | "brandKit";
export const layerToolNames = { ...kindNames, diagonals: "Diagonales", brandKit: "Kit de diseño" };
export const layerIcons = {
  text: Type,
  photo: Image,
  background: Square,
  badge: BadgePercent,
  graphic: Shapes,
  logo: Stamp,
  diagonals: SquareSlash,
  brandKit: SwatchBook,
};

const layerActions = [
  ["up", "Subir capa", ArrowUp],
  ["down", "Bajar capa", ArrowDown],
  ["copy", "Duplicar capa", Copy],
  ["delete", "Eliminar capa", Trash2],
] as const;

type LayerAction = (typeof layerActions)[number][0];
export type MobilePanel = "layers" | "inspector" | null;

/**
 * Muestra una acción compacta. El título nombra el botón para lectores de pantalla
 * y aparece como ayuda visual al pasar el cursor o al enfocar con el teclado.
 */
export function IconBtn({ title, children, onClick, disabled, active }: {
  title: string;
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      className={"icon" + (active ? " active" : "")}
      data-tooltip={title}
      aria-label={title}
      aria-pressed={active}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

/** Presenta capas y grupos. disabled mantiene los controles visibles y los pone en pausa durante la espera de IA. */
export function LayersPanel({ layers, piece, selection, pick, patch, add, manipulate, groups, disabled }: {
  layers: LayerData[];
  piece: boolean;
  selection: readonly string[];
  pick: (id: string, extend: boolean) => void;
  patch: (id: string, change: Partial<LayerData>) => void;
  add: (tool: LayerTool) => void;
  manipulate: (action: LayerAction) => void;
  groups?: ReactNode;
  disabled?: boolean;
}) {
  const [addMenu, setAddMenu] = useState(false);
  const selected = selection.length === 1 ? layers.find((l) => l.id === selection[0]) : undefined;
  return (
    <aside id="layers-panel" className="layers-panel" aria-labelledby="layers-heading" inert={disabled}>
      <div className="panel-heading">
        <div>
          <Layers3 size={17} />
          <h2 id="layers-heading">Capas</h2>
          <span className="count">{layers.length}</span>
        </div>
        {!piece && (
          <button
            className="icon"
            aria-label="Añadir capa"
            title="Añadir capa"
            aria-expanded={addMenu}
            onClick={() => setAddMenu(!addMenu)}
          >
            <Plus />
          </button>
        )}
      </div>
      {addMenu && !piece && (
        <div className="add-menu">
          {(Object.keys(layerIcons) as LayerTool[]).map((tool) => (
            <button key={tool} aria-haspopup={tool === "graphic" || tool === "brandKit" ? "dialog" : undefined}
              onClick={() => { setAddMenu(false); add(tool); }}>
              {layerToolNames[tool]}
            </button>
          ))}
        </div>
      )}
      <div className="layer-scroll">
        {groups}
        {[...layers].reverse().map((l) => {
          // El diseño identifica las diagonales aunque la persona cambie el nombre de la capa.
          const Icon = layerIcons[diagonalDesignOf(l) ? "diagonals" : l.kind];
          const name = <><Icon size={15} /><span>{l.name}</span></>;
          const picked = selection.includes(l.id);
          return (
            <div
              className={"layer-row" + (picked ? " selected" : "") + (!l.visible ? " muted" : "")}
              key={l.id}
            >
              {piece && !l.editable.length ? (
                <span className="layer-name layer-fixed">{name}<LockKeyhole aria-label="Capa fija" /></span>
              ) : (
                <button className="layer-name" aria-pressed={picked} onClick={(event) => pick(l.id, event.shiftKey)}>
                  {name}
                </button>
              )}
              {!piece && (
                <>
                  <button
                    className={"mini lock" + (l.locked ? " on" : "")}
                    aria-label={(l.locked ? "Desbloquear " : "Bloquear ") + l.name}
                    onClick={() => patch(l.id, { locked: !l.locked })}
                  >
                    {l.locked ? <LockKeyhole /> : <LockKeyholeOpen />}
                  </button>
                  <button
                    className={"mini visibility" + (!l.visible ? " on" : "")}
                    aria-label={(l.visible ? "Ocultar " : "Mostrar ") + l.name}
                    onClick={() => patch(l.id, { visible: !l.visible })}
                  >
                    {l.visible ? <Eye /> : <EyeOff />}
                  </button>
                </>
              )}
            </div>
          );
        })}
      </div>
      {!piece && (
        <div className="layer-actions">
          {layerActions.map(([action, title, Icon]) => (
            <IconBtn key={action} title={title} onClick={() => manipulate(action)} disabled={!selected || selected.locked}>
              <Icon />
            </IconBtn>
          ))}
        </div>
      )}
    </aside>
  );
}

/** Alterna entre capas y el panel derecho, que puede mostrar propiedades o el chat de IA. */
export function PanelSwitcher({ active, onChange, piece, chat, disabled }: {
  active: MobilePanel;
  onChange: (panel: MobilePanel) => void;
  piece: boolean;
  chat?: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="panel-switcher" role="group" aria-label="Paneles del editor">
      <button type="button" disabled={disabled} aria-expanded={active === "layers"} aria-controls="layers-panel"
        onClick={() => onChange(active === "layers" ? null : "layers")}>
        <Layers3 /> Capas
      </button>
      <button type="button" disabled={disabled} aria-expanded={active === "inspector"} aria-controls="editor-inspector"
        onClick={() => onChange(active === "inspector" ? null : "inspector")}>
        <SlidersHorizontal /> {chat ? "Chat IA" : piece ? "Editar anuncio" : "Propiedades"}
      </button>
    </div>
  );
}
