import { useState } from "react";

/** Mantiene el número en borrador mientras se escribe y aplica un valor válido al salir del campo. */
export function NumberField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (v: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="number-field">
      <span>{label}</span>
      <input
        aria-label={label}
        type="number"
        min={min}
        max={max}
        step="any"
        value={draft ?? Math.round(value * 100) / 100}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => {
          const next = e.target.valueAsNumber;
          setDraft(null);
          if (
            draft !== null &&
            Number.isFinite(next) &&
            e.target.validity.valid &&
            next !== value
          )
            onChange(next);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") setDraft(null);
        }}
      />
    </label>
  );
}
