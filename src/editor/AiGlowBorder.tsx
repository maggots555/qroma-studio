import "./AiPalette.css";
import "./AiGlowBorder.css";

/** Dibuja el borde de color y su halo. El cuadro que lo contiene decide cuándo se ven y giran. */
export function AiGlowBorder() {
  return (
    <span className="ai-glow" aria-hidden="true">
      <span className="ai-glow-halo"><span className="ai-glow-ring" /></span>
      <span className="ai-glow-ring" />
    </span>
  );
}
