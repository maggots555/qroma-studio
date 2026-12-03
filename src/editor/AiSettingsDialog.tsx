import { useId, useState, type SubmitEvent } from "react";
import { Eye, EyeOff, KeyRound, Trash2 } from "lucide-react";
import { Dialog } from "./Dialogs";
import {
  clearAiSettings,
  isAiConfigured,
  isLocalEndpoint,
  openAiEndpointPresets,
  providerModelPresets,
  readAiSettings,
  saveAiSettings,
  type AiProviderKind,
  type AiSettings,
} from "./aiSettings";
import "./AiSettingsDialog.css";

/**
 * Diálogo de configuración BYOK (Bring Your Own Key).
 * Permite elegir proveedor (Gemini u OpenAI-compatible), capturar la API Key y elegir modelo
 * sin enviar credenciales a ningún backend intermedio.
 */
export function AiSettingsDialog({ onClose, onSaved }: {
  onClose: () => void;
  onSaved?: (settings: AiSettings) => void;
}) {
  const [form, setForm] = useState<AiSettings>(() => readAiSettings());
  const [showKey, setShowKey] = useState(false);
  const [error, setError] = useState("");
  const modelsId = useId();
  const keyOptional = form.provider === "openai-compatible" && isLocalEndpoint(form.baseUrl);

  /** Cambia de proveedor y propone un modelo por defecto acorde a esa API. */
  function changeProvider(provider: AiProviderKind) {
    setError("");
    setForm((current) => ({
      ...current,
      provider,
      model: providerModelPresets[provider][0],
    }));
  }

  /** Valida y guarda la configuración en localStorage o sessionStorage. */
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!form.model.trim()) {
      setError("Indica el nombre del modelo que quieres usar.");
      return;
    }
    if (form.provider === "openai-compatible") {
      try {
        const parsed = new URL(form.baseUrl.trim());
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw Error();
      } catch {
        setError("Indica una URL base válida que comience con https:// o http://.");
        return;
      }
    }
    if (!keyOptional && !form.apiKey.trim()) {
      setError("Escribe tu API Key para conectar con el proveedor elegido.");
      return;
    }
    const saved = saveAiSettings(form);
    onSaved?.(saved);
    onClose();
  }

  /** Limpia la clave guardada en este navegador. */
  function clearKey() {
    const empty = clearAiSettings();
    setForm(empty);
    onSaved?.(empty);
  }

  return (
    <Dialog title="Configurar IA (BYOK)" onClose={onClose}>
      <form className="ai-settings-form" onSubmit={submit}>
        <p className="ai-settings-privacy">
          <KeyRound size={15} aria-hidden="true" />
          Tu clave se guarda solo en este navegador y se envía directamente al proveedor que elijas. Qroma no usa un servidor intermedio.
        </p>

        <div className="segments" role="group" aria-label="Proveedor de IA">
          <button
            type="button"
            aria-pressed={form.provider === "gemini"}
            onClick={() => changeProvider("gemini")}
          >
            Google Gemini
          </button>
          <button
            type="button"
            aria-pressed={form.provider === "openai-compatible"}
            onClick={() => changeProvider("openai-compatible")}
          >
            OpenAI-compatible
          </button>
        </div>

        {form.provider === "openai-compatible" && (
          <>
            <div className="ai-settings-presets" role="group" aria-label="Servidores frecuentes">
              {openAiEndpointPresets.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setForm((current) => ({ ...current, baseUrl: preset.baseUrl, model: preset.model }))}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <label>
              URL base de la API
              <input
                type="url"
                required
                placeholder="https://api.openai.com/v1"
                value={form.baseUrl}
                onChange={(event) => setForm((current) => ({ ...current, baseUrl: event.target.value }))}
              />
            </label>
          </>
        )}

        <label>
          {keyOptional ? "API Key (opcional en servidor local)" : "API Key"}
          <div className="ai-settings-key-row">
            <input
              type={showKey ? "text" : "password"}
              autoComplete="off"
              spellCheck={false}
              placeholder={form.provider === "gemini" ? "AIza…" : "sk-…"}
              value={form.apiKey}
              onChange={(event) => setForm((current) => ({ ...current, apiKey: event.target.value }))}
            />
            <button
              type="button"
              className="icon"
              title={showKey ? "Ocultar clave" : "Mostrar clave"}
              aria-label={showKey ? "Ocultar clave" : "Mostrar clave"}
              onClick={() => setShowKey((visible) => !visible)}
            >
              {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </label>

        <label>
          Modelo
          <input
            type="text"
            required
            list={modelsId}
            value={form.model}
            onChange={(event) => setForm((current) => ({ ...current, model: event.target.value }))}
          />
          <datalist id={modelsId}>
            {providerModelPresets[form.provider].map((name) => <option key={name} value={name} />)}
          </datalist>
        </label>

        <label className="ai-settings-check">
          <input
            type="checkbox"
            checked={form.sessionOnly}
            onChange={(event) => setForm((current) => ({ ...current, sessionOnly: event.target.checked }))}
          />
          Guardar solo en esta pestaña (se borra al cerrarla)
        </label>

        {error && <p className="ai-settings-error" role="alert">{error}</p>}

        <div className="dialog-actions">
          {isAiConfigured(readAiSettings()) && (
            <button type="button" onClick={clearKey}>
              <Trash2 size={14} aria-hidden="true" /> Quitar clave
            </button>
          )}
          <button type="button" onClick={onClose}>Cancelar</button>
          <button type="submit" className="primary">Guardar configuración</button>
        </div>
      </form>
    </Dialog>
  );
}
