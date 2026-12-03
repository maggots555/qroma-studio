import { useRef, type PointerEvent, type ReactNode } from "react";
import { publicUrl } from "./publicUrl";
import "./AiPalette.css";
import "./AiChatWelcome.css";

// La máscara usa el símbolo original y respeta QROMA_BASE si el editor vive en una subruta.
const logoMask = `url("${publicUrl("/qroma.svg")}")`;

/** Envuelve las ideas del chat vacío con el saludo de Qroma y una luz decorativa que sigue al mouse. */
export function AiChatWelcome({ children }: { children: ReactNode }) {
  const spotlight = useRef<HTMLSpanElement>(null);

  /** Mueve la luz en píxeles dentro de la bienvenida sin volver a dibujar las tarjetas con React. */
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
          <h2>¿Qué vamos a diseñar?</h2>
          <p>Elige una idea o escribe tu encargo.</p>
        </div>
        {children}
      </div>
    </section>
  );
}
