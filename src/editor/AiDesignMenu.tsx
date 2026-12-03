import { useState } from "react";
import { revisionDisenos, type RevisionDiseno } from "./aiPromptChips";
import { publicUrl } from "./publicUrl";
import "./AiDesignMenu.css";

/**
 * Menú del diseño. El selector nativo no puede mostrar imágenes,
 * así que cada opción enseña su miniatura al pasar el cursor o el foco.
 */
export function AiDesignMenu({
  value, disabled, onChange,
}: {
  value: RevisionDiseno | "";
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<RevisionDiseno | "">("");
  const current = revisionDisenos.find((item) => item.id === value);
  const shown = revisionDisenos.find((item) => item.id === preview);

  /** Cierra la lista y olvida la miniatura. El valor elegido se queda en el botón. */
  function close() {
    setOpen(false);
    setPreview("");
  }

  /** Elige un diseño y cierra la lista. La cadena vacía deja que la IA decida. */
  function pick(next: string) {
    onChange(next);
    close();
  }

  return (
    <div className="ai-design">
      <span id="ai-design-label">Diseño</span>
      <button
        type="button"
        className="ai-design-current"
        aria-labelledby="ai-design-label"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((currentOpen) => !currentOpen)}
      >
        {current ? current.label : "La IA elige"}
      </button>
      {open && (
        <div className="ai-design-panel" role="listbox" aria-labelledby="ai-design-label">
          <button
            type="button"
            role="option"
            aria-selected={value === ""}
            onMouseEnter={() => setPreview("")}
            onFocus={() => setPreview("")}
            onClick={() => pick("")}
          >
            La IA elige
          </button>
          {revisionDisenos.map((diseno) => (
            <button
              key={diseno.id}
              type="button"
              role="option"
              aria-selected={value === diseno.id}
              onMouseEnter={() => setPreview(diseno.id)}
              onFocus={() => setPreview(diseno.id)}
              onClick={() => pick(diseno.id)}
            >
              {diseno.label}
            </button>
          ))}
          {shown && (
            <img
              className="ai-design-preview"
              src={publicUrl(shown.preview)}
              alt=""
            />
          )}
        </div>
      )}
    </div>
  );
}
