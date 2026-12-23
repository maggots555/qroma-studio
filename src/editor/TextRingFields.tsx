import { DesignRange } from "./DesignFields";
import { designLimits, textDesigns } from "./designs";
import type { LayerData } from "./model";
import { acceptsTextCurve, textCurveLimits } from "./textCurve";
import { isTextRing, textRingStartAngle } from "./textRing";

/**
 * Controles del inspector para alternar una capa de texto entre bloque recto/en arco (`plain`)
 * y sello tipográfico circular 360° (`textRing`), exponiendo el ángulo de inicio o la curvatura.
 */
export function TextRingFields({
  item,
  change,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
}) {
  if (!acceptsTextCurve(item)) return null;
  const design = item.design;
  const ring = isTextRing(item);

  return (
    <>
      <label>
        Forma del texto
        <select
          aria-label="Forma del texto"
          value={ring ? "textRing" : "plain"}
          onChange={(event) => {
            const next = textDesigns.find(({ id }) => id === event.target.value)?.id;
            if (!next) return;
            if (next === "textRing") {
              // Al pasar a sello circular 360° limpia textCurve para evitar estado residual innecesario.
              const { textCurve: _drop, ...rest } = design ?? {};
              change({
                style: "textRing",
                design: Object.keys(rest).length ? rest : undefined,
              });
              return;
            }
            change({ style: "plain" });
          }}
        >
          {textDesigns.map(({ id, label }) => (
            <option key={id} value={id}>{label}</option>
          ))}
        </select>
      </label>
      {ring ? (
        <DesignRange
          label="Ángulo inicial del sello"
          {...designLimits.angle}
          step={1}
          value={Math.round(textRingStartAngle(design))}
          unit="°"
          onChange={(angle) => change({ design: { ...design, angle } })}
        />
      ) : (
        <DesignRange
          label="Curvatura del texto"
          min={textCurveLimits.min}
          max={textCurveLimits.max}
          step={1}
          value={design?.textCurve ?? 0}
          unit=" %"
          onChange={(textCurve) => {
            const { textCurve: _removed, ...rest } = design ?? {};
            change({ design: textCurve !== 0 ? { ...rest, textCurve } : Object.keys(rest).length ? rest : undefined });
          }}
        />
      )}
    </>
  );
}
