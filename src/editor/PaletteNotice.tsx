import { paletteWarnings } from "./paletteAgreement";
import type { TemplateDocument } from "./model";
import "./PaletteNotice.css";

/**
 * Muestra en vivo si todas las capas visibles cumplen el acuerdo visual del documento
 * o lista qué capa usa un color o una fuente fuera de lo acordado.
 */
export function PaletteNotice({ doc }: { doc: TemplateDocument }) {
  if (!doc.palette) return null;
  const warnings = paletteWarnings(doc);
  if (!warnings.length) {
    return (
      <p className="palette-notice palette-notice-ok" role="status">
        Todas las capas visibles cumplen el acuerdo.
      </p>
    );
  }
  return (
    <ul className="palette-notice palette-notice-warn" aria-label="Avisos del acuerdo visual">
      {warnings.map((warning, position) => (
        <li key={`${warning.index}-${warning.code}-${warning.value}-${position}`}>
          {warning.code === "PALETTE_COLOR"
            ? <>«{warning.layer}» usa el color <code>{warning.value.toUpperCase()}</code> fuera del acuerdo.</>
            : <>«{warning.layer}» usa la fuente «{warning.value}» fuera del acuerdo.</>}
        </li>
      ))}
    </ul>
  );
}
