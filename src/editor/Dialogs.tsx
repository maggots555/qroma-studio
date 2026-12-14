import { useLayoutEffect, useRef, useState, type KeyboardEventHandler, type ReactNode } from "react";
import { X } from "lucide-react";
import { AiButtonMark } from "./AiButtonMark";
import { BrandColorChoices } from "./BrandColorChoices";
import { CanvasSizeFields } from "./CanvasSizeFields";
import { Scene } from "./Scene";
import { LogoCoverageNotice } from "./LogoCoverageNotice";
import type { TemplateDocument } from "./model";
import type { UnsavedKind } from "./unsavedLeave";

/**
 * Presenta un diálogo modal con título, avisa al cerrar y devuelve el foco al control que lo abrió.
 * Puede recibir un adorno junto al título, una clase de estilo y atajos del propio diálogo.
 */
export function Dialog({
  title,
  titleVisual,
  onClose,
  children,
  wide = false,
  className,
  onKeyDown,
}: {
  title: string;
  titleVisual?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  className?: string;
  onKeyDown?: KeyboardEventHandler<HTMLDialogElement>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // El navegador puede devolver el foco al botón de origen si el diálogo sigue en el DOM al cerrarse.
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={["dialog", wide && "wide", className].filter(Boolean).join(" ")}
      aria-label={title}
      onKeyDown={onKeyDown}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="dialog-title">
        {titleVisual}
        <h2>{title}</h2>
        <button className="icon" aria-label="Cerrar" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
/** Muestra el anuncio a escala con los avisos de logos cubiertos. */
export function PreviewArtwork({
  doc,
  fontsReady,
}: {
  doc: TemplateDocument;
  fontsReady: boolean;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    /** Elige la escala que permite ver tanto el ancho como el alto del anuncio dentro del recuadro. */
    const fit = () => {
      const width = (el.clientWidth - 24) / doc.width;
      const height = (el.clientHeight - 24) / doc.height;
      setScale(Math.max(0, Math.min(width, height)));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [doc.height, doc.width]);
  return (
    <>
      <div ref={frame} className="preview-art" style={{ aspectRatio: doc.width / doc.height }}>
        {scale > 0 && <Scene doc={doc} scale={scale} fontsReady={fontsReady} />}
      </div>
      <LogoCoverageNotice doc={doc} />
    </>
  );
}

/** Pregunta si se guarda o se descarta el cambio antes de dejar el lienzo. */
export function UnsavedLeaveDialog({
  kind,
  busy,
  onSave,
  onDiscard,
  onClose,
}: {
  kind: UnsavedKind;
  busy: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onClose: () => void;
}) {
  // El texto cambia según el hueco: borrador nuevo, cambio no publicado o escritura fallida.
  const copy = {
    scratch: {
      body: "Este borrador todavía no está en la biblioteca. Guárdalo o descártalo antes de salir.",
      save: "Guardar plantilla",
      discard: "Descartar borrador",
    },
    draft: {
      body: "Este cambio todavía no es la plantilla de la biblioteca. Puedes guardarlo o tirar solo el cambio.",
      save: "Guardar plantilla",
      discard: "Descartar cambio",
    },
    failed: {
      body: "El último guardado no se confirmó. Puedes reintentarlo o volver a la versión guardada.",
      save: "Reintentar guardado",
      discard: "Volver a lo guardado",
    },
  }[kind];
  return (
    <Dialog title="Cambios sin guardar" onClose={onClose}>
      <p>{copy.body}</p>
      <div className="dialog-actions">
        <button type="button" onClick={onClose} disabled={busy}>Cancelar</button>
        <button type="button" onClick={onDiscard} disabled={busy}>{copy.discard}</button>
        <button type="button" className="primary" onClick={onSave} disabled={busy}>{copy.save}</button>
      </div>
    </Dialog>
  );
}

/** Recoge el nombre, las medidas, el color inicial de fondo y si el lienzo abre con el chat. */
export function NewDocument({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (n: string, w: number, h: number, chat: boolean, color: string) => void;
}) {
  const [chat, setChat] = useState(false);
  const [color, setColor] = useState("#ffffff");
  return (
    <Dialog title="Crear plantilla" className="create-template-dialog" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          onCreate(
            String(f.get("name")).trim(),
            Number(f.get("width")),
            Number(f.get("height")),
            chat,
            color,
          );
        }}
      >
        <label>
          Nombre
          <input
            autoFocus
            required
            maxLength={150}
            name="name"
            defaultValue="Nueva plantilla"
            pattern=".*\S.*"
          />
        </label>
        <CanvasSizeFields />
        <label>
          Color de fondo
          <div className="row">
            <input
              type="color"
              name="backgroundColor"
              aria-label="Color de fondo"
              value={color}
              onChange={(e) => setColor(e.target.value.toLowerCase())}
            />
            <span className="muted">{color.toUpperCase()}</span>
          </div>
        </label>
        <BrandColorChoices value={color} onPick={setColor} />
        <div className="segments create-chat-pill" role="group" aria-label="Cómo abrir el lienzo">
          <button type="button" aria-pressed={!chat} onClick={() => setChat(false)}>
            A mano
          </button>
          <button type="button" aria-pressed={chat} onClick={() => setChat(true)}>
            <AiButtonMark /> Con chat IA
          </button>
        </div>
        <p className="create-chat-note" role="status">
          {chat
            ? "El lienzo abrirá con el chat de esta plantilla."
            : "El lienzo abrirá a mano. El chat queda disponible después."}
        </p>
        <div className="dialog-actions">
          <button type="button" onClick={onClose}>
            Cancelar
          </button>
          <button className="primary">Crear plantilla</button>
        </div>
      </form>
    </Dialog>
  );
}
