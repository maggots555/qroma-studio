import { useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject, type SubmitEvent } from "react";
import { AiButtonMark } from "./AiButtonMark";
import { AiGlowBorder } from "./AiGlowBorder";
import { chatSizeStep, clampSize, composerHeightLimits, fittedComposerHeight, trackSize } from "./chatLayout";
import "./AiComposer.css";

/** Alto del texto ya escrito. La altura 0 evita medir el hueco vacío del cuadro. */
function textContentHeight(text: HTMLTextAreaElement) {
  const previous = text.style.height;
  // Sin esto, el cuadro estirado se mediría a sí mismo y nunca crecería.
  text.style.height = "0px";
  try {
    return text.scrollHeight;
  } finally {
    text.style.height = previous;
  }
}

/** Borde, relleno, separación y la Q: lo que el cuadro ocupa además del texto. */
function composerChrome(field: HTMLElement) {
  const style = getComputedStyle(field);
  const button = field.querySelector(".ai-composer-send");
  const buttonHeight = button instanceof HTMLElement ? button.offsetHeight : 0;
  const gap = Number.parseFloat(style.rowGap);
  return (
    Number.parseFloat(style.borderTopWidth) +
    Number.parseFloat(style.borderBottomWidth) +
    Number.parseFloat(style.paddingTop) +
    Number.parseFloat(style.paddingBottom) +
    (Number.isFinite(gap) ? gap : 0) +
    buttonHeight
  );
}

/** Muestra el encargo ajustable con un borde luminoso al enfocar. El chat provee el texto y controla el envío. */
export function AiComposer({
  inputRef, value, height, inputDisabled, sendBlocked, onChange, onHeightChange, onSend,
}: {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  value: string;
  height: number;
  inputDisabled: boolean;
  sendBlocked: boolean;
  onChange: (value: string) => void;
  onHeightChange: (height: number) => void;
  onSend: () => Promise<void>;
}) {
  const fieldRef = useRef<HTMLDivElement>(null);
  // El tirador guarda un piso. El texto puede pedir más alto, sin pasar del tope del chat.
  const [fitted, setFitted] = useState(height);
  // El formulario comparte el mismo bloqueo para botón, teclado y texto de puros espacios.
  const sendDisabled = inputDisabled || sendBlocked || !value.trim();

  useLayoutEffect(() => {
    const text = inputRef.current;
    const field = fieldRef.current;
    if (!text || !field) return;

    /** Deja el cuadro a la altura del texto y, si ya cabe, muestra el primer renglón. */
    function fit(textNode: HTMLTextAreaElement, fieldNode: HTMLElement) {
      const content = textContentHeight(textNode);
      const chrome = composerChrome(fieldNode);
      const next = fittedComposerHeight(content, chrome, height);
      setFitted((current) => current === next ? current : next);
      // Con el alto nuevo el primer renglón sigue a la vista. Si no cabe, se conserva el cursor.
      const room = next - chrome;
      if (content <= room + 1) textNode.scrollTop = 0;
    }

    fit(text, field);
    // Se observa el formulario: la barra del texto no debe volver a disparar la medida.
    const box = field.parentElement;
    if (!box) return;
    let lastWidth = box.clientWidth;
    const observer = new ResizeObserver(() => {
      if (box.clientWidth === lastWidth) return;
      lastWidth = box.clientWidth;
      fit(text, field);
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [value, height, inputRef]);

  /** Envía el encargo con la acción nativa del formulario, sin navegar a otra página. */
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sendDisabled) void onSend();
  }

  /** Empieza a ajustar el alto del cuadro en píxeles. Arrastrar hacia arriba lo agranda. */
  function resizeWithPointer(event: PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    // El arrastre parte del alto que se ve, que puede ser mayor que el piso guardado.
    trackSize(event, "y", fitted, -1, composerHeightLimits, onHeightChange);
  }

  /** Ajusta el alto con las flechas, a los mismos límites que el arrastre. */
  function resizeWithKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    // Flecha arriba agranda el cuadro sin desplazar la página.
    const step = event.key === "ArrowUp" ? chatSizeStep : -chatSizeStep;
    onHeightChange(clampSize(fitted + step, composerHeightLimits));
  }

  /**
   * Enfoca el encargo si el clic cae en el cuadro, aunque no caiga sobre las letras.
   * El texto vive en la fila de arriba para no tapar la Q. El hueco de esa fila
   * y el relleno del borde siguen siendo parte del mismo cuadro.
   */
  function focusFromField(event: PointerEvent<HTMLDivElement> | MouseEvent<HTMLDivElement>) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    // La Q conserva su propio clic: enviar no debe mover el cursor del texto.
    if (target.closest("button")) return;
    const field = inputRef.current;
    // Si el clic ya cayó en el texto, el navegador deja el cursor en ese punto.
    if (!field || field.disabled || target === field || field.contains(target)) return;
    // El cuadro no es editable. Sin cancelar el clic, el navegador quita el foco al soltarlo.
    event.preventDefault();
    field.focus();
    // Un clic en el hueco continúa al final, no regresa al inicio de lo ya escrito.
    const end = field.value.length;
    field.setSelectionRange(end, end);
  }

  return (
    <form className="ai-composer" onSubmit={submit}>
      <div
        className="ai-composer-size"
        role="separator"
        aria-orientation="horizontal"
        aria-label="Alto del encargo"
        aria-valuemin={composerHeightLimits.min}
        aria-valuemax={composerHeightLimits.max}
        aria-valuenow={fitted}
        tabIndex={0}
        onPointerDown={resizeWithPointer}
        onKeyDown={resizeWithKeyboard}
      />
      <div className="ai-composer-field" ref={fieldRef} style={{ height: fitted }} onPointerDown={focusFromField} onMouseDown={focusFromField}>
        <AiGlowBorder />
        <textarea
          className="ai-composer-text"
          ref={inputRef}
          aria-label="Encargo"
          value={value}
          maxLength={4000}
          disabled={inputDisabled}
          placeholder="Describe tu anuncio"
          onChange={(event) => onChange(event.target.value)}
        />
        <button className="ai-action ai-composer-send" type="submit" aria-label="Enviar" title="Enviar" disabled={sendDisabled}>
          <AiButtonMark />
        </button>
      </div>
    </form>
  );
}
