import type { LayerData } from "./model";
import { tapePatternLabels, tapePatterns, type TapePattern } from "./stationeryPatterns";

/**
 * Control del inspector para elegir la trama táctil opcional (`design.tapePattern`)
 * en una cinta `washiTape` (lisa, rayas diagonales, lunares o fibra de papel).
 */
export function StationeryFields({
  item,
  change,
}: {
  item: LayerData;
  change: (patch: Partial<LayerData>) => void;
}) {
  if (item.kind !== "graphic" || item.style !== "washiTape") return null;
  const current = item.design?.tapePattern ?? "";

  return (
    <label>
      Trama de cinta
      <select
        aria-label="Trama de cinta washi"
        value={current}
        onChange={(event) => {
          const next = event.target.value as TapePattern | "";
          if (!next) {
            const { tapePattern: _drop, ...rest } = item.design ?? {};
            change({ design: Object.keys(rest).length ? rest : undefined });
            return;
          }
          change({ design: { ...item.design, tapePattern: next } });
        }}
      >
        <option value="">Lisa</option>
        {tapePatterns.map((pattern) => (
          <option key={pattern} value={pattern}>{tapePatternLabels[pattern]}</option>
        ))}
      </select>
    </label>
  );
}
