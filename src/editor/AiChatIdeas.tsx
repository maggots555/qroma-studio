import { useState } from "react";
import { ChevronRight, ScanSearch, type LucideIcon } from "lucide-react";
import { aiPromptChips, type AiPromptChip, type RevisionChoice, type RevisionFormato } from "./aiPromptChips";
import type { RevisionSuggestion } from "./aiApi";
import type { AiAnnouncementTarget } from "./aiWork";
import { canvasFormats } from "./canvasFormats";
import { AiChatWelcome } from "./AiChatWelcome";
import { AiRevisionForm } from "./AiRevisionForm";
import "./AiChatIdeas.css";

// Cada icono ayuda a reconocer su anuncio sin cambiar el encargo que recibe Gemini.
const ideaIcons: Record<AiPromptChip["id"], LucideIcon> = {
  anuncio: ScanSearch,
};

/**
 * Muestra las ideas y las medidas del lienzo en píxeles. La bienvenida despliega las tarjetas.
 * En un chat con mensajes se pueden abrir cuando se necesiten. Elegir una idea prepara el encargo.
 * Anuncio abre el formulario. El encargo sale de los campos del diseño elegido.
 */
export function AiChatIdeas({
  welcome, width, height, sendBlocked, preserveCanvas, onBlank, onSendRevision, onSuggest,
}: {
  welcome: boolean;
  width: number;
  height: number;
  sendBlocked: boolean;
  preserveCanvas: boolean;
  onBlank: (width: number, height: number) => void;
  onSendRevision: (prompt: string, target?: AiAnnouncementTarget) => void;
  onSuggest: (choice: RevisionChoice) => Promise<RevisionSuggestion>;
}) {
  const [revisionOpen, setRevisionOpen] = useState(false);

  /** Abre el formulario. El tamaño del lienzo cambia cuando la persona o la sugerencia lo eligen. */
  function choose(chip: AiPromptChip) {
    if (chip.id === "anuncio") setRevisionOpen(true);
  }

  /** Ajusta el lienzo al formato elegido, en píxeles del anuncio. */
  function applyFormat(formato: RevisionFormato) {
    const size = canvasFormats.find((item) => item.id === formato);
    if (size) onBlank(size.width, size.height);
  }

  const cards = (
    <div className="ai-prompts" role="group" aria-label="Ideas de anuncio">
      {aiPromptChips.map((chip) => {
        const Icon = ideaIcons[chip.id];
        return (
          <button className="ai-idea" data-idea={chip.id} key={chip.id} type="button" onClick={() => choose(chip)}>
            <span className="ai-idea-icon"><Icon aria-hidden="true" /></span>
            <span className="ai-idea-copy">
              <strong>{chip.label}</strong>
              <span>{chip.description}</span>
            </span>
            <ChevronRight className="ai-idea-arrow" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );

  const formats = (
    <div className="ai-sizes" role="group" aria-label="Tamaño del lienzo">
      {canvasFormats.map((size) => {
        // Separar el nombre y las medidas permite mostrar dos formatos por fila en el panel angosto.
        const dimensions = `${size.width}×${size.height} px`;
        return (
          <button key={size.id} type="button" aria-label={`${size.name} · ${dimensions}`}
            aria-pressed={width === size.width && height === size.height} onClick={() => onBlank(size.width, size.height)}>
            <span>{size.name}</span>
            <span className="ai-size-dimensions">{dimensions}</span>
          </button>
        );
      })}
    </div>
  );

  const revision = revisionOpen ? (
    <AiRevisionForm disabled={sendBlocked} preserveCanvas={preserveCanvas} onBack={() => setRevisionOpen(false)}
      onSuggest={onSuggest}
      onFormat={applyFormat}
      onSend={(prompt, target) => {
        setRevisionOpen(false);
        onSendRevision(prompt, target);
      }} />
  ) : cards;

  // El hilo puede seguir mostrando el resultado sin quedar debajo de una lista alta de tarjetas.
  return welcome ? (
    <AiChatWelcome>{revision}{formats}</AiChatWelcome>
  ) : (
    <div className="ai-chat-ideas">
      <details className="ai-ideas-details">
        <summary><ChevronRight aria-hidden="true" /> Ideas de anuncio</summary>
        {revision}
      </details>
      {formats}
    </div>
  );
}
