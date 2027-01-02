import { useState } from "react";
import { ClipboardPaste, Copy, Download, Group as GroupIcon, RotateCw, Ungroup } from "lucide-react";
import type { DocumentMotion } from "./documentMotion";
import type { GroupMotion } from "./groupMotion";
import { GroupMotionFields } from "./GroupMotionFields";
import { NumberField } from "./NumberField";
import type { GroupPlacement } from "./layerGroups";
import type { Bounds } from "./layerLayout";
import { rotationPivotLabels, rotationPivots, type RotationPivot } from "./layerRotation";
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

/** Edita el nombre, geometría y animación rígida de un grupo, y permite llevárselo con sus capas editables. */
export function GroupInspector({ group, bounds, locked, motionBlockedReason, docMotion, onRename, onTransform, onMotion, onCopy, onExport, onUngroup }: {
  group: LayerGroup;
  bounds: Bounds;
  locked: boolean;
  /** Motivo legible que impide asignar `group.motion` (por ejemplo, si el grupo contiene la capa de fondo). */
  motionBlockedReason?: string;
  docMotion?: DocumentMotion;
  onRename: (name: string) => void;
  onTransform: (placement: GroupPlacement) => void;
  onMotion?: (motion: Partial<GroupMotion> | null) => void;
  onCopy: () => void;
  onExport: () => void;
  onUngroup: () => void;
}) {
  const [angle, setAngle] = useState(0);
  const [pivot, setPivot] = useState<RotationPivot>("center");

  /** Aplica el giro relativo sobre todas las capas del grupo manteniendo fijo el pivote elegido. */
  function applyGroupRotation() {
    if (locked || !Number.isFinite(angle) || angle === 0) return;
    onTransform({ angle, pivot });
    setAngle(0);
  }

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
        <fieldset className="section-body" disabled={locked}>
          {/* Gira todas las capas del grupo alrededor de un pivote común sin desalinear sus posiciones relativas. */}
          <NumberField label="Girar grupo (°)" min={-3600} max={3600} value={angle} onChange={setAngle} />
          <label>
            Pivote del grupo
            <select
              aria-label="Pivote del grupo"
              value={pivot}
              onChange={(event) => {
                const next = rotationPivots.find((option) => option === event.target.value);
                if (next) setPivot(next);
              }}
            >
              {rotationPivots.map((option) => (
                <option key={option} value={option}>{rotationPivotLabels[option]}</option>
              ))}
            </select>
          </label>
          <button type="button" className="full" disabled={locked || angle === 0} onClick={applyGroupRotation}>
            <RotateCw size={15} /> Aplicar giro
          </button>
        </fieldset>
        {locked && <p className="layer-layout-hint">Desbloquea las capas del grupo para transformarlo.</p>}
      </section>
      {onMotion && (
        <section className="section" aria-labelledby="group-motion-heading">
          <h3 id="group-motion-heading">Animación del grupo</h3>
          <div className="section-body">
            <GroupMotionFields
              motion={group.motion}
              docMotion={docMotion}
              disabled={locked || Boolean(motionBlockedReason)}
              blockedReason={motionBlockedReason}
              onChange={onMotion}
            />
          </div>
        </section>
      )}
      <section className="section group-buttons" aria-label="Acciones del grupo">
        <button type="button" onClick={onCopy}><Copy /> Copiar grupo</button>
        <button type="button" onClick={onExport}><Download /> Exportar grupo</button>
        <button type="button" onClick={onUngroup}><Ungroup /> Desagrupar</button>
      </section>
    </>
  );
}
