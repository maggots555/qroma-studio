import { useEffect, useRef, useState } from "react";
import { HardDrive, HardDriveDownload, TriangleAlert } from "lucide-react";
import "./LocalSaveBadge.css";

const tooltipText =
  "Tus diseños, Kit de diseño y chats se guardan solo en este navegador, sin servidor. Haz clic para ver más.";

/**
 * Muestra el estado de guardado en la barra superior con ícono local (sin nube).
 * Al hacer clic abre una nota breve que explica el almacenamiento en el navegador y el respaldo con .qroma.
 */
export function LocalSaveBadge({ status }: { status: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const saveWarning =
    status === "Cambios sin guardar" || status === "Almacenamiento no disponible";
  const SaveIcon = saveWarning ? TriangleAlert : status === "Guardando…" ? HardDriveDownload : HardDrive;

  useEffect(() => {
    if (!open) return;
    /** Cierra la nota cuando la persona hace clic fuera del indicador. */
    function handlePointerDown(event: PointerEvent) {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    }
    /** Cierra la nota al presionar Escape sin interferir con otros atajos. */
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div className={saveWarning ? "save-state save-warning local-save-badge" : "save-state local-save-badge"} ref={root}>
      <button
        type="button"
        className="local-save-trigger"
        title={tooltipText}
        aria-label={status}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((current) => !current)}
      >
        <SaveIcon size={16} aria-hidden="true" />
        <span role="status">{status}</span>
      </button>
      {open && (
        <div className="local-save-popover" role="note">
          <strong>Se guarda solo en este navegador</strong>
          <p>
            Tus plantillas, piezas, Kit de diseño y conversaciones viven únicamente en tu navegador (IndexedDB), sin cuenta ni servidor.
          </p>
          <p>
            Si borras los datos del navegador o cambias de equipo se perderán. Exporta un archivo <code>.qroma</code> para respaldar o compartir tus diseños.
          </p>
        </div>
      )}
    </div>
  );
}
