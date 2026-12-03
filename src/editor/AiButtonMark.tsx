import type { CSSProperties } from "react";
import { publicUrl } from "./publicUrl";
import "./AiPalette.css";
import "./AiButtonMark.css";

// La máscara reutiliza el logo de Qroma y respeta QROMA_BASE si el editor vive en una subruta.
const logoStyle = { "--ai-qroma-logo": `url("${publicUrl("/qroma.svg")}")` } as CSSProperties;

/** Dibuja la Q decorativa del botón. El botón nombra la acción con texto visible o una etiqueta accesible. */
export function AiButtonMark() {
  return (
    <span className="ai-button-mark" aria-hidden="true">
      <span className="ai-button-mark-ink" style={logoStyle} />
    </span>
  );
}
