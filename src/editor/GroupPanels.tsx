import { ClipboardPaste, Copy, Download, Group as GroupIcon, Ungroup } from "lucide-react";
import { NumberField } from "./NumberField";
import type { GroupPlacement } from "./layerGroups";
import type { Bounds } from "./layerLayout";
import type { LayerGroup } from "./model";

/** Muestra los grupos y las acciones de copiar o pegar en el panel de capas. */
export function GroupList({ groups, active, canCreate, clipboard, onCreate, onPaste, onPick }: {
  groups: readonly LayerGroup[];
  active?: string;
  canCreate: boolean;
  clipboard?: string;
  onCreate: () => void;
  onPaste: () => void;
  onPick: (group: LayerGroup) => void;
}) {
  return (
    <section className="group-list" aria-label="Grupos de capas">
      <div className="group-buttons">
        <button type="button" disabled={!canCreate} onClick={onCreate}><GroupIcon /> Agrupar</button>
        <button type="button" disabled={!clipboard} onClick={onPaste}
          title={clipboard ? "Pegar " + clipboard : undefined} aria-label="Pegar grupo"><ClipboardPaste /> Pegar</button>
      </div>
      {groups.map((group) => (
        <div key={group.id} className={"layer-row" + (active === group.id ? " selected" : "")}>
          <button type="button" className="layer-name" aria-label={"Seleccionar grupo " + group.name}
            aria-pressed={active === group.id} onClick={() => onPick(group)}>
            <GroupIcon size={15} /><span>{group.name}</span><small className="count">{group.layerIds.length}</small>
          </button>
        </div>
      ))}
    </section>
  );
}

/** Edita el nombre y la geometría de un grupo, y permite llevárselo con sus capas editables. */
export function GroupInspector({ group, bounds, locked, onRename, onTransform, onCopy, onExport, onUngroup }: {
  group: LayerGroup;
  bounds: Bounds;
  locked: boolean;
  onRename: (name: string) => void;
  onTransform: (placement: GroupPlacement) => void;
  onCopy: () => void;
  onExport: () => void;
  onUngroup: () => void;
}) {
  return (
    <>
      <div className="selected-name group-selected-name">
        <span className="selected-icon"><GroupIcon /></span>
        <div>
          <input key={group.name} aria-label="Nombre del grupo" maxLength={160} defaultValue={group.name}
            onBlur={({ currentTarget }) => {
              // Restaura el texto si queda vacío o si el nombre nuevo no se puede guardar.
              const name = currentTarget.value.trim();
              currentTarget.value = group.name;
              if (name && name !== group.name) onRename(name);
            }}
            onKeyDown={({ key, currentTarget }) => {
              if (key === "Escape") currentTarget.value = group.name;
              if (key === "Escape" || key === "Enter") currentTarget.blur();
            }}
          />
          <small>{group.layerIds.length} capas</small>
        </div>
      </div>
      <section className="section" aria-labelledby="group-position-heading">
        <h3 id="group-position-heading">Posición y tamaño</h3>
        <fieldset className="section-body fields group-geometry" disabled={locked}>
          <NumberField label="X del grupo" value={bounds.x} onChange={(x) => onTransform({ x })} />
          <NumberField label="Y del grupo" value={bounds.y} onChange={(y) => onTransform({ y })} />
          {/* Ancho y alto ajustan el mismo factor para conservar las proporciones de todas las capas. */}
          <NumberField label="Ancho del grupo" min={0.01} value={bounds.width}
            onChange={(width) => onTransform({ scale: width / bounds.width })} />
          <NumberField label="Alto del grupo" min={0.01} value={bounds.height}
            onChange={(height) => onTransform({ scale: height / bounds.height })} />
        </fieldset>
        {locked && <p className="layer-layout-hint">Desbloquea las capas del grupo para transformarlo.</p>}
      </section>
      <section className="section group-buttons" aria-label="Acciones del grupo">
        <button type="button" onClick={onCopy}><Copy /> Copiar grupo</button>
        <button type="button" onClick={onExport}><Download /> Exportar grupo</button>
        <button type="button" onClick={onUngroup}><Ungroup /> Desagrupar</button>
      </section>
    </>
  );
}
