import type { CSSProperties } from "react";
import { HardDrive, Layers3, Pencil, Scan } from "lucide-react";
import { Dialog } from "./Dialogs";
import { publicUrl } from "./publicUrl";
import "./EditorHelp.css";

// La guía ordena los gestos y atajos que ya funcionan en el editor. Solo las teclas van en <kbd>.
const shortcutGroups = [
  {
    title: "Lienzo y fotos",
    icon: Scan,
    shortcuts: [
      { action: "Zoom del lienzo", input: "Rueda sobre el lienzo" },
      { action: "Acercar o alejar", input: <><kbd>+</kbd>{" / "}<kbd>−</kbd>{" del teclado numérico"}</> },
      { action: "Zoom de la foto seleccionada", input: <><kbd>Mayús</kbd>{" + rueda sobre la foto"}</> },
      { action: "Mover la foto dentro de su marco", input: <><kbd>Mayús</kbd>{" + mover el puntero sobre la foto"}</> },
    ],
  },
  {
    title: "Capas",
    icon: Layers3,
    shortcuts: [
      { action: "Añadir o quitar capas de la selección", input: <><kbd>Mayús</kbd>{" + clic"}</> },
      { action: "Mover capa un píxel", input: <kbd>Flechas</kbd> },
      { action: "Mover capa diez píxeles", input: <><kbd>Mayús</kbd>{" + "}<kbd>flechas</kbd></> },
      { action: "Eliminar capa", input: <kbd>Supr</kbd> },
    ],
  },
  {
    title: "Edición",
    icon: Pencil,
    shortcuts: [
      { action: "Editar texto en el lienzo", input: "Doble clic sobre el texto" },
      { action: "Deshacer", input: <><kbd>Ctrl</kbd>{" / "}<kbd aria-label="Comando">⌘</kbd>{" + "}<kbd>Z</kbd></> },
      {
        action: "Rehacer",
        input: (
          <>
            <kbd>Ctrl</kbd>{" / "}<kbd aria-label="Comando">⌘</kbd>{" "}
            <span className="editor-help-key-chain">{"+ "}<kbd>Mayús</kbd>{" + "}<kbd>Z</kbd></span>
          </>
        ),
      },
    ],
  },
] as const;

/** Abre la guía de Ayuda por temas y muestra la Q animada junto al título del diálogo. */
export function EditorHelp({ onClose }: { onClose: () => void }) {
  return (
    <Dialog
      title="Atajos del editor"
      titleVisual={(
        <span
          className="editor-help-emblem"
          style={{ "--editor-help-logo": `url("${publicUrl("/qroma.svg")}")` } as CSSProperties}
          aria-hidden="true"
        />
      )}
      onClose={onClose}
      className="editor-help"
    >
      <div className="editor-help-groups">
        {shortcutGroups.map(({ title, icon: Icon, shortcuts }) => (
          <section className="editor-help-group" key={title}>
            <h3><Icon aria-hidden="true" />{title}</h3>
            <dl>
              {shortcuts.map(({ action, input }) => (
                <div className="editor-help-row" key={action}>
                  <dt>{action}</dt>
                  <dd>{input}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <div className="editor-help-footer">
        <p className="editor-help-storage">
          <HardDrive size={15} aria-hidden="true" />
          <span>
            <strong>Guardado solo en este navegador:</strong> tus plantillas, piezas, Kit de diseño y conversaciones se almacenan localmente en tu navegador (IndexedDB), sin cuenta ni servidor. Usa <strong>Compartir archivo .qroma</strong> para respaldarlos o llevarlos a otro equipo.
          </span>
        </p>
        <p className="editor-help-note">Los atajos de teclado se pausan mientras escribes en un campo.</p>
      </div>
    </Dialog>
  );
}
