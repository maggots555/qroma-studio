import { useEffect, useId, useRef, useState, type SubmitEvent } from "react";
import { CheckCircle2, Eye, EyeOff, KeyRound, RefreshCw, Trash2 } from "lucide-react";
import { Dialog } from "./Dialogs";
import { listProviderModels, type ProviderModelOption } from "./aiModels";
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

// Valor reservado del desplegable para cambiar al campo de escritura libre de modelo.
const customModelOption = "__custom__";

/**
 * Diálogo de configuración BYOK (Bring Your Own Key).
 * Permite elegir proveedor (Gemini u OpenAI-compatible), capturar la API Key y seleccionar
 * uno de los modelos reales disponibles con esa clave sin enviar credenciales a ningún backend intermedio.
 */
export function AiSettingsDialog({ onClose, onSaved }: {
  onClose: () => void;
  onSaved?: (settings: AiSettings) => void;
}) {
  const [form, setForm] = useState<AiSettings>(() => readAiSettings());
  const [showKey, setShowKey] = useState(false);
  const [error, setError] = useState("");
  const [models, setModels] = useState<ProviderModelOption[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsError, setModelsError] = useState("");
  const [manualModel, setManualModel] = useState(false);
  const modelsRequest = useRef<AbortController | null>(null);
  const modelsId = useId();
  const modelFieldId = useId();
  const keyOptional = form.provider === "openai-compatible" && isLocalEndpoint(form.baseUrl);
  const canQueryModels = form.provider === "gemini"
    ? form.apiKey.trim().length >= 10
    : Boolean(form.baseUrl.trim()) && (keyOptional || form.apiKey.trim().length >= 10);

  /** Consulta la lista real de modelos disponibles para las credenciales actuales. */
  async function loadModels(target: Pick<AiSettings, "provider" | "apiKey" | "baseUrl">) {
    modelsRequest.current?.abort();
    const controller = new AbortController();
    modelsRequest.current = controller;
    setLoadingModels(true);
    setModelsError("");
    try {
      const available = await listProviderModels(target, controller.signal);
      if (controller.signal.aborted) return;
      setModels(available);
      if (available.length > 0) {
        setManualModel(false);
        // Si el modelo actual no aparece en la cuenta del usuario, selecciona automáticamente el primero sugerido.
        setForm((current) => available.some((option) => option.id === current.model.trim())
          ? current
          : { ...current, model: available[0].id });
      } else {
        setModelsError("No se encontraron modelos compatibles con chat en esta cuenta. Puedes escribir uno a mano.");
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setModels([]);
      setModelsError(err instanceof Error ? err.message : "No se pudieron cargar los modelos.");
    } finally {
      if (modelsRequest.current === controller) {
        modelsRequest.current = null;
        setLoadingModels(false);
      }
    }
  }

  // Carga automáticamente los modelos disponibles al pegar una clave o abrir el diálogo con clave guardada.
  useEffect(() => {
    if (!canQueryModels) {
      modelsRequest.current?.abort();
      setLoadingModels(false);
      return;
    }
    const timer = window.setTimeout(() => {
      void loadModels({ provider: form.provider, apiKey: form.apiKey, baseUrl: form.baseUrl });
    }, 450);
    return () => {
      window.clearTimeout(timer);
      modelsRequest.current?.abort();
    };
  }, [form.provider, form.apiKey, form.baseUrl, canQueryModels]);

  /** Cambia de proveedor, limpia la lista anterior y propone un modelo por defecto acorde a esa API. */
  function changeProvider(provider: AiProviderKind) {
    setError("");
    setModels([]);
    setModelsError("");
    setManualModel(false);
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

  /** Limpia la clave guardada en este navegador y reinicia el listado de modelos. */
  function clearKey() {
    modelsRequest.current?.abort();
    const empty = clearAiSettings();
    setModels([]);
    setModelsError("");
    setManualModel(false);
    setForm(empty);
    onSaved?.(empty);
  }

  const showSelect = models.length > 0 && !manualModel;
  const hasSelectedModel = models.some((option) => option.id === form.model.trim());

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
                  onClick={() => {
                    setModels([]);
                    setModelsError("");
                    setManualModel(false);
                    setForm((current) => ({ ...current, baseUrl: preset.baseUrl, model: preset.model }));
                  }}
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
                onChange={(event) => {
                  setModels([]);
                  setModelsError("");
                  setForm((current) => ({ ...current, baseUrl: event.target.value }));
                }}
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
              onChange={(event) => {
                setModelsError("");
                setForm((current) => ({ ...current, apiKey: event.target.value }));
              }}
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

        <div className="ai-settings-field">
          <div className="ai-settings-model-head">
            <label htmlFor={modelFieldId}>Modelo</label>
            {manualModel && models.length > 0 && (
              <button
                type="button"
                className="ai-settings-link"
                onClick={() => setManualModel(false)}
              >
                Elegir de la lista ({models.length})
              </button>
            )}
          </div>
          <div className="ai-settings-model-row">
            {showSelect ? (
              <select
                id={modelFieldId}
                value={hasSelectedModel ? form.model.trim() : models[0].id}
                onChange={(event) => {
                  if (event.target.value === customModelOption) {
                    setManualModel(true);
                    return;
                  }
                  setForm((current) => ({ ...current, model: event.target.value }));
                }}
              >
                {models.map((option) => (
                  <option key={option.id} value={option.id}>{option.label}</option>
                ))}
                <option value={customModelOption}>Escribir otro modelo manualmente…</option>
              </select>
            ) : (
              <>
                <input
                  id={modelFieldId}
                  type="text"
                  required
                  list={modelsId}
                  value={form.model}
                  onChange={(event) => setForm((current) => ({ ...current, model: event.target.value }))}
                />
                <datalist id={modelsId}>
                  {providerModelPresets[form.provider].map((name) => <option key={name} value={name} />)}
                </datalist>
              </>
            )}
            <button
              type="button"
              className="ai-settings-refresh"
              disabled={loadingModels || (!keyOptional && !form.apiKey.trim())}
              title="Consultar modelos disponibles con esta clave"
              onClick={() => void loadModels({ provider: form.provider, apiKey: form.apiKey, baseUrl: form.baseUrl })}
            >
              <RefreshCw size={14} className={loadingModels ? "ai-settings-spin" : undefined} aria-hidden="true" />
              {loadingModels ? "Cargando…" : "Cargar modelos"}
            </button>
          </div>
          {models.length > 0 && !modelsError && !loadingModels && (
            <span className="ai-settings-models-ok">
              <CheckCircle2 size={13} aria-hidden="true" />
              {models.length === 1 ? "1 modelo disponible con esta clave." : `${models.length} modelos disponibles con esta clave.`}
            </span>
          )}
          {modelsError && (
            <span className="ai-settings-models-note" role="status">{modelsError}</span>
          )}
        </div>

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
