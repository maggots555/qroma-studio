import { DesignRange } from "./DesignFields";
import { acceptsCornerRadius, cornerRadiusLimits } from "./cornerRadius";
import { designLimits } from "./designs";
import type { LayerData } from "./model";

/**
 * Control compartido para ajustar las esquinas redondeadas de tarjetas, cápsulas y fotos `photoRounded`.
 * Permite alternar entre modo proporcional (`frameCut`, en `%` del lado más corto) y modo fijo
 * (`cornerRadius`, en `px` exactos del diseño) para que tarjetas de distintas alturas compartan el mismo radio.
 */
export function CornerRadiusFields({
  item,
  change,
  defaultCut,
  minCut = 0,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
  /** Porcentaje mostrado cuando `frameCut` todavía no se fijó explícitamente. */
  defaultCut: number;
  /** Mínimo del control proporcional (0 permite esquinas rectas en tarjetas; 1 en fotos/cápsulas). */
  minCut?: number;
}) {
  if (!acceptsCornerRadius(item)) return null;
  const design = item.design;
  const mode = design?.cornerRadius !== undefined ? "px" : "percent";
  const maxPx = Math.min(cornerRadiusLimits.max, Math.max(1, Math.round(Math.min(item.width, item.height) / 2)));
  const currentPercent = design?.frameCut ?? defaultCut;
  const currentPx = design?.cornerRadius ?? Math.min(maxPx, Math.round(Math.min(item.width, item.height) * (currentPercent / 100)));

  /** Limpia el objeto `design` si al quitar una clave ya no quedan otras opciones guardadas. */
  function commitDesign(next: NonNullable<LayerData["design"]>) {
    change({ design: Object.keys(next).length ? next : undefined });
  }

  /** Alterna entre radio proporcional (%) y radio fijo (px) conservando la curvatura visible actual. */
  function switchMode(nextMode: "percent" | "px") {
    if (nextMode === mode) return;
    if (nextMode === "px") {
      commitDesign({ ...design, cornerRadius: currentPx });
      return;
    }
    const { cornerRadius: _removed, ...rest } = design ?? {};
    const convertedPercent = Math.min(
      designLimits.frameCut.max,
      Math.max(minCut, Math.round((currentPx / Math.max(1, Math.min(item.width, item.height))) * 100)),
    );
    commitDesign(convertedPercent > 0 ? { ...rest, frameCut: convertedPercent } : rest);
  }

  return (
    <>
      <label>
        Modo de esquinas
        <select
          aria-label="Modo de esquinas"
          value={mode}
          onChange={(event) => switchMode(event.target.value === "px" ? "px" : "percent")}
        >
          <option value="percent">Proporcional (%)</option>
          <option value="px">Radio fijo (px)</option>
        </select>
      </label>
      {mode === "px" ? (
        <DesignRange
          label="Radio de esquina"
          min={cornerRadiusLimits.min}
          max={maxPx}
          step={1}
          value={Math.min(maxPx, design?.cornerRadius ?? 0)}
          unit=" px"
          onChange={(cornerRadius) => commitDesign({ ...design, cornerRadius })}
        />
      ) : (
        <DesignRange
          label="Esquinas redondeadas"
          min={minCut}
          max={designLimits.frameCut.max}
          value={currentPercent}
          unit=" %"
          onChange={(value) => {
            const { frameCut: _removed, cornerRadius: _fixed, ...rest } = design ?? {};
            commitDesign(value > 0 ? { ...rest, frameCut: value } : rest);
          }}
        />
      )}
    </>
  );
}
