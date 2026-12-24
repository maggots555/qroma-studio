import { DesignRange } from "./DesignFields";
import { designLimits, textDesigns } from "./designs";
import type { LayerData } from "./model";
import { acceptsTextCurve, textCurveLimits } from "./textCurve";
import { isTextMarquee } from "./textMarquee";
import { isTextRing, isTextRingUprightBottom, textRingStartAngle } from "./textRing";

/**
 * Controles del inspector para alternar una capa de texto entre bloque recto/en arco (`plain`),
 * sello tipográfico circular 360° (`textRing`) y banda repetida continua (`textMarquee`).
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
  const marquee = isTextMarquee(item);
  const activeStyle = marquee ? "textMarquee" : ring ? "textRing" : "plain";

  return (
    <>
      <label>
        Forma del texto
        <select
          aria-label="Forma del texto"
          value={activeStyle}
          onChange={(event) => {
            const next = textDesigns.find(({ id }) => id === event.target.value)?.id;
            if (!next) return;
            if (next === "textRing" || next === "textMarquee") {
              // Al pasar a sello circular 360° o banda repetida limpia textCurve para evitar estado residual.
              const { textCurve: _drop, textRingUprightBottom, ...rest } = design ?? {};
              const nextDesign = next === "textRing" && textRingUprightBottom !== undefined
                ? { ...rest, textRingUprightBottom }
                : rest;
              change({
                style: next,
                design: Object.keys(nextDesign).length ? nextDesign : undefined,
              });
              return;
            }
            const { textRingUprightBottom: _dropRing, ...rest } = design ?? {};
            change({ style: "plain", design: Object.keys(rest).length ? rest : undefined });
          }}
        >
          {textDesigns.map(({ id, label }) => (
            <option key={id} value={id}>{label}</option>
          ))}
        </select>
      </label>
      {ring ? (
        <>
          <DesignRange
            label="Ángulo inicial del sello"
            {...designLimits.angle}
            step={1}
            value={Math.round(textRingStartAngle(design))}
            unit="°"
            onChange={(angle) => change({ design: { ...design, angle } })}
          />
          <label className="check">
            <input
              type="checkbox"
              checked={isTextRingUprightBottom(design)}
              onChange={(event) => {
                const { textRingUprightBottom: _drop, ...rest } = design ?? {};
                change({
                  design: event.target.checked
                    ? { ...rest, textRingUprightBottom: true }
                    : (Object.keys(rest).length ? rest : undefined),
                });
              }}
            />
            Leer derecha la parte inferior
          </label>
        </>
      ) : marquee ? (
        <p className="anchor-note">
          Repite la frase automáticamente a lo ancho de la caja. Ajusta separación de letras, tamaño o rotación para cintas diagonales.
        </p>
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
