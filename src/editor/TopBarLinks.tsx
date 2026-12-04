import type { MouseEvent } from "react";
import { Home } from "lucide-react";
import { GithubRepoLink } from "./GithubRepoLink";
import { publicUrl } from "./publicUrl";
import "./TopBarLinks.css";

interface TopBarLinksProps {
  /**
   * Comprueba si hay cambios locales sin guardar antes de salir del editor hacia la portada.
   * Si todo está guardado (o la persona confirma), ejecuta el callback de navegación.
   */
  onLeave: (next: () => void) => Promise<void>;
}

/**
 * Agrupa los enlaces de salida de la barra superior del editor:
 * el botón «Inicio» para volver a la portada de presentación y el acceso al repositorio en GitHub.
 *
 * @param onLeave Guardia de cambios sin guardar del editor para proteger borradores antes de salir.
 */
export function TopBarLinks({ onLeave }: TopBarLinksProps) {
  const homeHref = publicUrl("/");

  /**
   * Intercepta el clic normal para validar cambios sin guardar antes de salir hacia la portada.
   * Respeta Ctrl/Cmd/Shift/Alt+clic para que el navegador abra la portada en otra pestaña si se solicita.
   */
  function handleHomeClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void onLeave(() => {
      window.location.assign(homeHref);
    });
  }

  return (
    <div className="top-external-links">
      <a
        className="home-landing-link"
        href={homeHref}
        onClick={handleHomeClick}
        aria-label="Inicio"
        title="Volver a la página de inicio"
      >
        <Home size={16} aria-hidden="true" />
        <span className="home-landing-label">Inicio</span>
      </a>
      <GithubRepoLink />
    </div>
  );
}
