import { useState } from "react";
import { HardDrive } from "lucide-react";
import "./LocalStorageNotice.css";

const storageKey = "qroma-local-notice-dismissed";

/** Lee si la persona ya cerró anteriormente el aviso de guardado local en este navegador. */
export function isLocalNoticeDismissed(): boolean {
  try {
    return localStorage.getItem(storageKey) === "1";
  } catch {
    return false;
  }
}

/** Recuerda en este navegador que el aviso de guardado local ya fue leído. */
export function dismissLocalNotice(): void {
  try {
    localStorage.setItem(storageKey, "1");
  } catch {
    // Si el navegador restringe localStorage, el aviso igual se oculta durante la sesión actual.
  }
}

/**
 * Muestra una nota discreta la primera vez que se abre la Biblioteca.
 * Aclara que todo vive solo en este navegador y recuerda respaldar con archivos .qroma.
 */
export function LocalStorageNotice() {
  const [dismissed, setDismissed] = useState(() => isLocalNoticeDismissed());
  if (dismissed) return null;

  /** Oculta el aviso y guarda la preferencia en este navegador. */
  function acknowledge() {
    dismissLocalNotice();
    setDismissed(true);
  }

  return (
    <div className="local-storage-notice" role="note">
      <HardDrive size={16} aria-hidden="true" />
      <p>
        <strong>Todo se guarda solo en este navegador</strong>, sin cuenta ni servidor. Si limpias el navegador o cambias de equipo, respalda tus diseños exportando un archivo <code>.qroma</code>.
      </p>
      <button type="button" onClick={acknowledge}>
        Entendido
      </button>
    </div>
  );
}
