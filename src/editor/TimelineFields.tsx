import { BrandColorChoices } from "./BrandColorChoices";
import { defaultChartLabelColor } from "./chartExtras";
import { DesignRange } from "./DesignFields";
import type { LayerData, PaletteAgreement } from "./model";
import {
  effectiveTimelineItems,
  isTimelineStyle,
  timelineLayoutLabels,
  timelineLayouts,
  timelineLimits,
  timelineOrientationLabels,
  timelineOrientations,
  type TimelineItem,
  type TimelineLayout,
  type TimelineOrientation,
} from "./timelineGeometry";

/**
 * Controles del inspector para la forma paramétrica `timeline`:
 * orientación (horizontal/vertical), color de línea y hitos editables (2 a 6).
 */
export function TimelineFields({
  item,
  change,
  palette,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
  palette?: PaletteAgreement;
}) {
  if (!isTimelineStyle(item.style)) return null;
  const design = item.design;
  const items = [...effectiveTimelineItems(item)];
  const orientation = design?.timelineOrientation ?? "horizontal";
  const lineColor = design?.trackColor ?? item.color;
  const textColor = design?.chartLabelColor ?? defaultChartLabelColor;

  /** Reemplaza la lista completa de hitos en `design.timelineItems`. */
  function commitItems(nextItems: TimelineItem[]) {
    change({ design: { ...design, timelineItems: nextItems } });
  }

  /** Actualiza un campo concreto de uno de los hitos. */
  function updateItem(index: number, patch: Partial<TimelineItem>) {
    commitItems(items.map((entry, idx) => (idx === index ? { ...entry, ...patch } : entry)));
  }

  return (
    <>
      <label>
        Orientación de línea de tiempo
        <select
          aria-label="Orientación de línea de tiempo"
          value={orientation}
          onChange={(event) => change({ design: { ...design, timelineOrientation: event.target.value as TimelineOrientation } })}
        >
          {timelineOrientations.map((opt) => (
            <option key={opt} value={opt}>{timelineOrientationLabels[opt]}</option>
          ))}
        </select>
      </label>
      {orientation === "horizontal" && (
        <label>
          Disposición horizontal
          <select
            aria-label="Disposición de línea de tiempo"
            value={design?.timelineLayout ?? "single"}
            onChange={(event) => {
              const next = event.target.value as TimelineLayout;
              const { timelineLayout: _drop, ...rest } = design ?? {};
              change({
                design: next === "single"
                  ? (Object.keys(rest).length ? rest : undefined)
                  : { ...rest, timelineLayout: next },
              });
            }}
          >
            {timelineLayouts.map((opt) => (
              <option key={opt} value={opt}>{timelineLayoutLabels[opt]}</option>
            ))}
          </select>
        </label>
      )}
      <label className="check">
        <input
          type="checkbox"
          checked={Boolean(design?.timelineNumbered)}
          onChange={(event) => {
            const { timelineNumbered: _drop, ...rest } = design ?? {};
            change({
              design: event.target.checked
                ? { ...rest, timelineNumbered: true }
                : (Object.keys(rest).length ? rest : undefined),
            });
          }}
        />
        Numerar nodos (1, 2, 3…)
      </label>
      <label className="color-line">
        Color de línea guía
        <input
          type="color"
          aria-label="Color de línea guía"
          value={lineColor}
          onChange={(event) => change({ design: { ...design, trackColor: event.target.value } })}
        />
      </label>
      <BrandColorChoices value={lineColor} palette={palette} onPick={(trackColor) => change({ design: { ...design, trackColor } })} />
      <label className="color-line">
        Color de texto de hitos
        <input
          type="color"
          aria-label="Color de texto de hitos"
          value={textColor}
          onChange={(event) => change({ design: { ...design, chartLabelColor: event.target.value } })}
        />
      </label>
      <BrandColorChoices value={textColor} palette={palette} onPick={(chartLabelColor) => change({ design: { ...design, chartLabelColor } })} />
      <DesignRange
        label="Tamaño de texto de hitos"
        min={10}
        max={40}
        value={design?.chartFontSize ?? 16}
        unit=" px"
        onChange={(chartFontSize) => change({ design: { ...design, chartFontSize } })}
      />
      <div className="timeline-items-editor">
        {items.map((entry, idx) => (
          <fieldset key={idx}>
            <legend>Hito {idx + 1}</legend>
            <label>
              Fecha
              <input
                type="text"
                aria-label={`Fecha hito ${idx + 1}`}
                maxLength={timelineLimits.dateMaxLength}
                value={entry.date}
                onChange={(event) => {
                  const val = event.target.value;
                  if (val.trim().length > 0) updateItem(idx, { date: val });
                }}
              />
            </label>
            <label>
              Título
              <input
                type="text"
                aria-label={`Título hito ${idx + 1}`}
                maxLength={timelineLimits.titleMaxLength}
                value={entry.title}
                onChange={(event) => {
                  const val = event.target.value;
                  if (val.trim().length > 0) updateItem(idx, { title: val });
                }}
              />
            </label>
            <label>
              Detalle
              <input
                type="text"
                aria-label={`Detalle hito ${idx + 1}`}
                maxLength={timelineLimits.detailMaxLength}
                value={entry.detail ?? ""}
                onChange={(event) => {
                  const val = event.target.value;
                  const { detail: _drop, ...rest } = entry;
                  commitItems(items.map((it, i) => (i === idx ? (val ? { ...rest, detail: val } : rest) : it)));
                }}
              />
            </label>
            <label className="color-line">
              Color del nodo {idx + 1}
              <input
                type="color"
                aria-label={`Color del nodo ${idx + 1}`}
                value={entry.color ?? item.color}
                onChange={(event) => updateItem(idx, { color: event.target.value })}
              />
            </label>
            {items.length > timelineLimits.minItems && (
              <button type="button" onClick={() => commitItems(items.filter((_, i) => i !== idx))}>
                Quitar hito {idx + 1}
              </button>
            )}
          </fieldset>
        ))}
        {items.length < timelineLimits.maxItems && (
          <button
            type="button"
            onClick={() => commitItems([...items, { date: `Hito ${items.length + 1}`, title: "Nuevo paso", color: item.color }])}
          >
            Agregar hito
          </button>
        )}
      </div>
    </>
  );
}
