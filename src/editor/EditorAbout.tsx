import { Dialog } from "./Dialogs";
import { AboutBeach } from "./AboutBeach";
import { publicUrl } from "./publicUrl";
import "./EditorAbout.css";

// Las etiquetas nombran el stack open source del editor y el guardado local en el navegador.
const technologies = ["Astro", "React", "TypeScript", "Konva", "IndexedDB"] as const;

/** Presenta el crédito, el objetivo y las tecnologías de Qroma sobre la playa del diálogo. */
export function EditorAbout({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Acerca de" className="editor-about" onClose={onClose}>
      <AboutBeach />
      <div className="editor-about-body">
        <div className="editor-about-panel">
          <h3 className="editor-about-brand"><img src={publicUrl("/qroma.svg")} alt="" /> Qroma</h3>
          <dl className="editor-about-details">
            <div>
              <dt>Desarrollador</dt>
              <dd className="editor-about-credit">Jorge Magos</dd>
            </div>
            <div>
              <dt>Objetivo</dt>
              <dd>Crear, adaptar y exportar plantillas publicitarias desde el navegador, a mano o con ayuda de IA.</dd>
            </div>
            <div>
              <dt>Tecnologías</dt>
              <dd>
                <ul className="editor-about-technologies">
                  {technologies.map((technology) => <li key={technology}>{technology}</li>)}
                </ul>
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </Dialog>
  );
}
