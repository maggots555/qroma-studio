import { useState, type SubmitEvent } from "react";
import { canvasFormats } from "./canvasFormats";
import { revisionDisenos, revisionExample, revisionPrompt, revisionTipos, type RevisionChoice, type RevisionFormato, type RevisionTheme } from "./aiPromptChips";
import type { RevisionSuggestion } from "./aiApi";
import { AiDesignMenu } from "./AiDesignMenu";
import { AiEquipmentSaleFields } from "./AiEquipmentSaleFields";
import { equipmentSale, equipmentSalePrompt, type EquipmentSaleDetails, type EquipmentSalePhoto } from "./equipmentSale";
import type { AiAnnouncementTarget } from "./aiWork";
import "./AiRevisionForm.css";

/**
 * Formulario de Anuncio. Muestra los campos que corresponden al diseño elegido
 * y envía al chat el encargo armado con los datos de la persona.
 */
export function AiRevisionForm({
  disabled, preserveCanvas, onBack, onSend, onSuggest, onFormat,
}: {
  disabled: boolean;
  preserveCanvas: boolean;
  onBack: () => void;
  onSend: (prompt: string, target?: AiAnnouncementTarget) => void;
  onSuggest: (choice: RevisionChoice) => Promise<RevisionSuggestion>;
  onFormat: (formato: RevisionFormato) => void;
}) {
  // Diseño, medida y tipo vacíos significan que la sugerencia puede decidirlos.
  const [theme, setTheme] = useState<RevisionTheme>({ ...revisionExample, diseno: "", formato: "", tipo: "" });
  const [equipmentDetails, setEquipmentDetails] = useState<EquipmentSaleDetails>({});
  const [equipmentPhoto, setEquipmentPhoto] = useState<EquipmentSalePhoto | null>(null);
  const [uploadingEquipmentPhoto, setUploadingEquipmentPhoto] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestNote, setSuggestNote] = useState("");
  const busy = disabled || suggesting;
  const sellingEquipment = theme.diseno === equipmentSale.id;
  // El zoom pide una etiqueta. La comparación pide dos fotos distintas, sus nombres y los tres beneficios.
  const reviewReady = Boolean(
    theme.diseno && theme.formato && theme.tipo && theme.titular.trim() && theme.impacto.trim() && theme.foto.trim() && theme.boton.trim()
    && (theme.diseno !== "comparacion" || (
      theme.antesFoto.trim() && theme.antesFoto.trim().toLowerCase() !== theme.foto.trim().toLowerCase()
      && theme.antesNombre.trim() && theme.ahoraNombre.trim()
      && theme.beneficio1.trim() && theme.beneficio2.trim() && theme.beneficio3.trim()
    ))
    && (!theme.zoom || theme.etiqueta.trim()),
  );
  // La foto puede venir del catálogo o de la cuenta. El exportador necesita una imagen para dibujar esta capa.
  const ready = sellingEquipment
    ? !preserveCanvas && !uploadingEquipmentPhoto
      && Boolean(equipmentDetails.modelo?.trim() && equipmentDetails.precio?.trim() && (equipmentDetails.foto || equipmentPhoto))
    : reviewReady;

  /** Pide una idea y la deja en los campos. No envía el anuncio. */
  async function suggest() {
    if (theme.diseno === equipmentSale.id) return;
    setSuggesting(true);
    setSuggestNote("");
    try {
      const idea = await onSuggest({ tipo: theme.tipo, diseno: theme.diseno, formato: theme.formato });
      setTheme(idea);
      if (idea.formato) onFormat(idea.formato);
      setSuggestNote("Revisa la idea. Si te convence, envía el encargo.");
    } catch (error) {
      setSuggestNote(error instanceof Error ? error.message : "No se pudo pedir una sugerencia.");
    } finally {
      setSuggesting(false);
    }
  }

  /** Cambia un campo de texto sin perder el resto del formulario. */
  function change(key: "categoria" | "titular" | "apoyo" | "impacto" | "frase" | "foto" | "etiqueta" | "decision" | "explicacion" | "destaque" | "boton" | "antesFoto" | "antesNombre" | "antesDetalle" | "ahoraNombre" | "ahoraDetalle" | "beneficio1" | "beneficio2" | "beneficio3", value: string) {
    setTheme((current) => ({ ...current, [key]: value }));
  }

  /** Acepta solo los tipos del formulario. Un valor raro del select no se guarda. */
  function changeTipo(value: string) {
    if (!value) {
      setTheme((current) => ({ ...current, tipo: "" }));
      return;
    }
    const tipo = revisionTipos.find((item) => item === value);
    if (!tipo) return;
    setTheme((current) => ({ ...current, tipo }));
  }

  /** Arma el encargo con los campos y se lo entrega al chat para enviarlo. */
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !ready) return;
    if (sellingEquipment) {
      // La medida de venta viaja con el encargo. El resultado entra al lienzo cuando termina el trabajo.
      const photoId = equipmentDetails.foto ? undefined : equipmentPhoto?.id;
      onSend(equipmentSalePrompt(equipmentDetails, photoId), { width: equipmentSale.width, height: equipmentSale.height, photoId });
      return;
    }
    if (!theme.formato) return;
    onFormat(theme.formato);
    onSend(revisionPrompt(theme));
  }

  /** Guarda un diseño de la lista. Un valor raro del select no se aplica. */
  function changeDiseno(value: string) {
    if (!value) {
      setTheme((current) => ({ ...current, diseno: "" }));
      return;
    }
    const diseno = revisionDisenos.find((item) => item.id === value);
    if (!diseno) return;
    // El cartel y la comparación no llevan lupa. Al elegirlos se apaga para que el encargo no la pida.
    const sinZoom = diseno.id === "cartel" || diseno.id === "comparacion";
    setTheme((current) => ({
      ...current,
      diseno: diseno.id,
      ...(sinZoom ? { zoom: false, etiqueta: "" } : {}),
    }));
  }

  /** Guarda un tamaño oficial y se lo avisa al lienzo. */
  function changeFormato(value: string) {
    if (!value) {
      setTheme((current) => ({ ...current, formato: "" }));
      return;
    }
    const formato = canvasFormats.find((item) => item.id === value);
    if (!formato) return;
    setTheme((current) => ({ ...current, formato: formato.id }));
    onFormat(formato.id);
  }

  const designMenu = <AiDesignMenu value={theme.diseno} disabled={busy} onChange={changeDiseno} />;

  return (
    <form className="ai-revision" aria-label="Personalizar anuncio" onSubmit={submit}>
      <div className="ai-revision-head">
        <div>
          <strong>Anuncio</strong>
          <p>Elige el diseño y llena los datos. El encargo se arma solo.</p>
        </div>
        <button type="button" onClick={onBack} disabled={suggesting}>Volver</button>
      </div>
      {!sellingEquipment && (
        <>
          <button className="ai-revision-suggest" type="button" disabled={busy} onClick={() => void suggest()}>
            {suggesting ? "Buscando una idea…" : "Sugerencias"}
          </button>
          {suggestNote && <p className="ai-revision-note" role="status">{suggestNote}</p>}
        </>
      )}

      {sellingEquipment ? (
        <>
          <fieldset>
            <legend>Mensaje</legend>
            {designMenu}
            <label>
              Dimensiones
              <input readOnly value={`${equipmentSale.width} × ${equipmentSale.height} px`} />
            </label>
          </fieldset>
          {preserveCanvas && <p className="ai-revision-note">Para usar este diseño, abre una plantilla nueva con chat IA.</p>}
          <AiEquipmentSaleFields details={equipmentDetails} photo={equipmentPhoto} uploading={uploadingEquipmentPhoto}
            disabled={busy || preserveCanvas} onUpload={setEquipmentPhoto} onUploading={setUploadingEquipmentPhoto}
            onChange={(key, value) => setEquipmentDetails((current) => ({ ...current, [key]: value }))} />
        </>
      ) : (
        <>
          <fieldset>
            <legend>Mensaje</legend>
            {designMenu}
            <label>
              Dimensiones
              <select value={theme.formato} disabled={busy} onChange={(event) => changeFormato(event.target.value)}>
                <option value="">La IA elige</option>
                {canvasFormats.map((formato) => (
                  <option key={formato.id} value={formato.id}>{formato.name} · {formato.width}×{formato.height}</option>
                ))}
              </select>
            </label>
            <span className="ai-revision-note">Si eliges diseño, medida o tipo, la sugerencia los respeta. «La IA elige» deja que ella los proponga.</span>
            <label>
              Tipo
              <select value={theme.tipo} disabled={busy} onChange={(event) => changeTipo(event.target.value)}>
                <option value="">La IA elige</option>
                {revisionTipos.map((tipo) => <option key={tipo} value={tipo}>{tipo}</option>)}
              </select>
            </label>
            <span className="ai-revision-note">Si eliges un tipo, la sugerencia será de ese tipo. «La IA elige» deja que ella lo proponga.</span>
            <label>
              Categoría
              <input value={theme.categoria} maxLength={40} disabled={busy} onChange={(event) => change("categoria", event.target.value)} />
            </label>
            <label>
              Titular
              <input value={theme.titular} maxLength={80} required disabled={busy} onChange={(event) => change("titular", event.target.value)} />
            </label>
            <label>
              Línea de apoyo
              <input value={theme.apoyo} maxLength={80} disabled={busy} onChange={(event) => change("apoyo", event.target.value)} />
            </label>
            <label>
              Palabra de impacto
              <input value={theme.impacto} maxLength={40} required disabled={busy} onChange={(event) => change("impacto", event.target.value)} />
            </label>
            <label>
              Frase
              <textarea value={theme.frase} maxLength={200} rows={2} disabled={busy} onChange={(event) => change("frase", event.target.value)} />
            </label>
          </fieldset>

          <fieldset>
            <legend>Foto</legend>
            <label>
              {theme.diseno === "comparacion" ? "Foto de ahora" : "Foto del catálogo"}
              <input value={theme.foto} maxLength={80} required disabled={busy} onChange={(event) => change("foto", event.target.value)} />
            </label>
            {theme.diseno !== "comparacion" && (
              <label className="ai-revision-check">
                <input type="checkbox" checked={theme.zoom} disabled={busy}
                  onChange={(event) => setTheme((current) => ({ ...current, zoom: event.target.checked }))} />
                Señalar un detalle con zoom
              </label>
            )}
            {theme.diseno !== "comparacion" && theme.zoom && (
              <label>
                Etiqueta del zoom
                <input value={theme.etiqueta} maxLength={40} required disabled={busy} onChange={(event) => change("etiqueta", event.target.value)} />
              </label>
            )}
          </fieldset>

          {theme.diseno === "comparacion" && (
            <fieldset>
              <legend>Comparación</legend>
              <label>
                Foto de antes
                <input value={theme.antesFoto} maxLength={80} required disabled={busy} onChange={(event) => change("antesFoto", event.target.value)} />
              </label>
              <label>
                Nombre de antes
                <input value={theme.antesNombre} maxLength={40} required disabled={busy} onChange={(event) => change("antesNombre", event.target.value)} />
              </label>
              <label>
                Detalle de antes
                <textarea value={theme.antesDetalle} maxLength={140} rows={2} disabled={busy} onChange={(event) => change("antesDetalle", event.target.value)} />
              </label>
              <label>
                Nombre de ahora
                <input value={theme.ahoraNombre} maxLength={40} required disabled={busy} onChange={(event) => change("ahoraNombre", event.target.value)} />
              </label>
              <label>
                Detalle de ahora
                <textarea value={theme.ahoraDetalle} maxLength={140} rows={2} disabled={busy} onChange={(event) => change("ahoraDetalle", event.target.value)} />
              </label>
              <label>
                Beneficio 1
                <input value={theme.beneficio1} maxLength={90} required disabled={busy} onChange={(event) => change("beneficio1", event.target.value)} />
              </label>
              <label>
                Beneficio 2
                <input value={theme.beneficio2} maxLength={90} required disabled={busy} onChange={(event) => change("beneficio2", event.target.value)} />
              </label>
              <label>
                Beneficio 3
                <input value={theme.beneficio3} maxLength={90} required disabled={busy} onChange={(event) => change("beneficio3", event.target.value)} />
              </label>
            </fieldset>
          )}

          <fieldset>
            <legend>Cierre</legend>
            <label>
              Decisión o beneficio
              <input value={theme.decision} maxLength={120} disabled={busy} onChange={(event) => change("decision", event.target.value)} />
            </label>
            <label>
              Explicación
              <textarea value={theme.explicacion} maxLength={320} rows={3} disabled={busy} onChange={(event) => change("explicacion", event.target.value)} />
            </label>
            <label>
              Palabras destacadas
              <input value={theme.destaque} maxLength={80} disabled={busy} onChange={(event) => change("destaque", event.target.value)} />
            </label>
            <label>
              Botón
              <input value={theme.boton} maxLength={40} required disabled={busy} onChange={(event) => change("boton", event.target.value)} />
            </label>
          </fieldset>
        </>
      )}

      <button className="ai-revision-send" type="submit" disabled={busy || !ready}>Enviar encargo</button>
    </form>
  );
}
