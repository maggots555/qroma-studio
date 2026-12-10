import { AiGlowBorder } from "./AiGlowBorder";
import "./AiPhaseMark.css";

// Traduce cada fase del agente local a una frase breve y comprensible para la persona.
const phaseLabels = new Map([
  ["preparando el diseño", "Preparando el encargo y el lienzo"],
  ["pensando", "Revisando las indicaciones del encargo"],
  ["viendo el catálogo", "Consultando catálogo y Kit de diseño"],
  ["midiendo", "Comprobando medidas, contraste y márgenes"],
  ["dibujando", "Armando las capas y generando la vista previa"],
  ["guardando resultado", "Guardando el anuncio editable en este chat"],
  ["listo", "El anuncio ya se generó"],
]);

/** Anuncia la etapa actual del diseño asistido. Si llega un detalle específico, lo prioriza. */
export function AiPhaseMark({ phase, detail }: { phase: string; detail?: string }) {
  return (
    <p className="ai-phase" role="status">
      <AiGlowBorder />
      <span className="ai-q-run" aria-hidden="true">
        <span className="ai-q">Q</span>
        <i className="ai-q-dot" />
        <i className="ai-q-dot" />
        <i className="ai-q-dot" />
      </span>
      <span className="ai-phase-text">{detail || (phaseLabels.get(phase) ?? phase)}</span>
    </p>
  );
}
