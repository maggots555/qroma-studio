import { ShieldCheck, Trash2, Plus } from "lucide-react";
import type { LayerData } from "./model";
import { photoKeepZoneLimits, type PhotoKeepZone } from "./photoKeepZones";

/**
 * Atajos rápidos para crear zonas protegidas frecuentes sin teclear coordenadas desde cero.
 * Las medidas están normalizadas (`0..1`) sobre la foto original.
 */
const zonePresets: ReadonlyArray<{ id: string; name: string; zone: PhotoKeepZone }> = [
  { id: "top", name: "Franja superior (texto)", zone: { label: "Texto superior", x: 0.1, y: 0.02, width: 0.8, height: 0.2 } },
  { id: "faces", name: "Centro (rostros)", zone: { label: "Rostros", x: 0.18, y: 0.16, width: 0.64, height: 0.48 } },
  { id: "bottom", name: "Franja inferior", zone: { label: "Detalle inferior", x: 0.1, y: 0.78, width: 0.8, height: 0.2 } },
];

/** Convierte un número decimal normalizado (`0..1`) a porcentaje entero legible (`0..100`). */
const toPercent = (value: number) => Math.round(value * 100);

/** Limita un valor porcentual y lo convierte de nuevo a proporción normalizada (`0..1`). */
const clampNorm = (percent: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(percent) / 100));

/**
 * Editor de zonas protegidas (`design.photoKeepZones`) dentro del inspector de una capa `photo`.
 * Permite a la persona marcar rostros o texto real dentro de la fotografía usando porcentajes
 * de 0 a 100 (el mismo contrato `0..1` que leen las recetas, el agente BYOK y `qroma_medir`).
 */
export function PhotoKeepZonesFields({
  item,
  patch,
}: {
  item: LayerData;
  patch: (change: Partial<LayerData>) => void;
}) {
  if (item.kind !== "photo") return null;
  const zones = item.design?.photoKeepZones ?? [];

  /** Guarda la lista actualizada o limpia el campo cuando queda vacía para mantener limpio el JSON. */
  const commit = (next: PhotoKeepZone[]) => {
    const design = { ...item.design };
    if (next.length) design.photoKeepZones = next;
    else delete design.photoKeepZones;
    patch({ design: Object.keys(design).length ? design : undefined });
  };

  /** Actualiza un rectángulo existente asegurando que no rebase los bordes `[0..1]` de la foto. */
  const updateZone = (idx: number, partial: Partial<PhotoKeepZone>) => {
    const next = zones.map((zone, currentIdx) => {
      if (currentIdx !== idx) return zone;
      const merged = { ...zone, ...partial };
      const x = Math.min(0.95, Math.max(0, merged.x));
      const y = Math.min(0.95, Math.max(0, merged.y));
      const width = Math.min(Number((1 - x).toFixed(3)), Math.max(0.05, merged.width));
      const height = Math.min(Number((1 - y).toFixed(3)), Math.max(0.05, merged.height));
      const label = merged.label?.trim();
      return {
        ...(label ? { label } : {}),
        x: Number(x.toFixed(3)),
        y: Number(y.toFixed(3)),
        width: Number(width.toFixed(3)),
        height: Number(height.toFixed(3)),
      };
    });
    commit(next);
  };

  const addZone = (zone: PhotoKeepZone) => {
    if (zones.length >= photoKeepZoneLimits.maxItems) return;
    commit([...zones, zone]);
  };

  return (
    <details className="photo-keep-zones" open={zones.length > 0}>
      <summary style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 13, marginTop: 8 }}>
        <ShieldCheck size={14} />
        Zonas protegidas ({zones.length}/{photoKeepZoneLimits.maxItems})
      </summary>
      <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
        <p style={{ margin: 0, fontSize: 12, opacity: 0.78 }}>
          Marca rostros o texto real de la foto para que Qroma avise si un recorte o adorno los tapa.
        </p>
        {zones.map((zone, idx) => (
          <div
            key={idx}
            style={{
              display: "grid",
              gap: 6,
              padding: 8,
              borderRadius: 8,
              border: "1px solid currentColor",
              borderColor: "color-mix(in srgb, currentColor 18%, transparent)",
            }}
          >
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input
                type="text"
                aria-label={`Etiqueta zona protegida ${idx + 1}`}
                placeholder="Ej. rostros o texto en pared"
                maxLength={photoKeepZoneLimits.labelMaxLength}
                value={zone.label ?? ""}
                onChange={(e) => updateZone(idx, { label: e.target.value || undefined })}
                style={{ flex: 1, minWidth: 0 }}
              />
              <button
                type="button"
                aria-label={`Quitar zona protegida ${idx + 1}`}
                onClick={() => commit(zones.filter((_, currentIdx) => currentIdx !== idx))}
                style={{ padding: "4px 6px" }}
              >
                <Trash2 size={13} />
              </button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 6 }}>
              <label style={{ fontSize: 11 }}>
                X %
                <input
                  type="number"
                  min={0}
                  max={95}
                  value={toPercent(zone.x)}
                  onChange={(e) => updateZone(idx, { x: clampNorm(Number(e.target.value), 0, 0.95) })}
                />
              </label>
              <label style={{ fontSize: 11 }}>
                Y %
                <input
                  type="number"
                  min={0}
                  max={95}
                  value={toPercent(zone.y)}
                  onChange={(e) => updateZone(idx, { y: clampNorm(Number(e.target.value), 0, 0.95) })}
                />
              </label>
              <label style={{ fontSize: 11 }}>
                An. %
                <input
                  type="number"
                  min={5}
                  max={100}
                  value={toPercent(zone.width)}
                  onChange={(e) => updateZone(idx, { width: clampNorm(Number(e.target.value), 0.05, 1) })}
                />
              </label>
              <label style={{ fontSize: 11 }}>
                Al. %
                <input
                  type="number"
                  min={5}
                  max={100}
                  value={toPercent(zone.height)}
                  onChange={(e) => updateZone(idx, { height: clampNorm(Number(e.target.value), 0.05, 1) })}
                />
              </label>
            </div>
          </div>
        ))}
        {zones.length < photoKeepZoneLimits.maxItems && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {zonePresets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => addZone(preset.zone)}
                style={{ fontSize: 12, padding: "4px 8px", display: "inline-flex", alignItems: "center", gap: 4 }}
              >
                <Plus size={12} />
                {preset.name}
              </button>
            ))}
          </div>
        )}
      </div>
    </details>
  );
}
