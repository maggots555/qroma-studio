import { SlidersHorizontal } from "lucide-react";
import { AiButtonMark } from "./AiButtonMark";
import "./EditorMode.css";

/** Muestra los modos del editor y usa la Q para identificar el acceso al modo IA. */
export function EditorMode({ assisted, onManual, onAssisted }: {
  assisted: boolean;
  onManual: () => void;
  onAssisted: () => void;
}) {
  return (
    <div className="segments editor-mode" role="group" aria-label="Modo de edición">
      <button type="button" aria-pressed={!assisted} onClick={onManual}>
        <SlidersHorizontal aria-hidden="true" /> A mano
      </button>
      <button type="button" className="ai-action" aria-pressed={assisted} onClick={onAssisted}>
        <AiButtonMark /> IA
      </button>
    </div>
  );
}
