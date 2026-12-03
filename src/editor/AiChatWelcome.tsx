import { useRef, type PointerEvent, type ReactNode } from "react";
import { publicUrl } from "./publicUrl";
import "./AiPalette.css";
import "./AiChatWelcome.css";

// La máscara usa el símbolo original y respeta QROMA_BASE si el editor vive en una subruta.
const logoMask = `url("${publicUrl("/qroma.svg")}")`;

/**
 * Muestra la bienvenida del chat vacío con el logo de Qroma, la luz que sigue al mouse
 * y el encabezado «¿Qué vamos a crear?». Si recibe subtítulo o contenido extra (como el botón
 * para configurar la API Key), los presenta debajo sin tarjetas de atajo adicionales.
 */
export function AiChatWelcome({
  title = "¿Qué vamos a crear?",
  subtitle,
  children,
}: {
  title?: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  const spotlight = useRef<HTMLSpanElement>(null);

  /** Mueve la luz en píxeles dentro de la bienvenida sin volver a dibujar el contenido con React. */
  function moveLight(event: PointerEvent<HTMLElement>) {
    const light = spotlight.current;
    if (event.pointerType !== "mouse" || !light) return;
    // Restar la esquina del panel mantiene el reflejo sobre el puntero incluso al desplazar la lista.
    const { left, top } = event.currentTarget.getBoundingClientRect();
    light.style.setProperty("--ai-spot-x", `${event.clientX - left}px`);
    light.style.setProperty("--ai-spot-y", `${event.clientY - top}px`);
  }

  return (
    <section className="ai-welcome" onPointerEnter={moveLight} onPointerMove={moveLight}>
      <span className="ai-welcome-light" ref={spotlight} aria-hidden="true" />
      <div className="ai-welcome-content">
        <div className="ai-welcome-intro">
          <span className="ai-welcome-mark" aria-hidden="true">
            <span className="ai-welcome-logo" style={{ maskImage: logoMask }} />
          </span>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {children}
      </div>
    </section>
  );
}
