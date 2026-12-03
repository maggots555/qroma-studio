/** Proveedores admitidos en el modo BYOK directamente desde el navegador. */
export type AiProviderKind = "gemini" | "openai-compatible";

/** Configuración de conexión elegida por el usuario en este navegador. */
export type AiSettings = {
  provider: AiProviderKind;
  apiKey: string;
  model: string;
  /** Dirección base para APIs compatibles con OpenAI (ej. OpenAI, OpenRouter u Ollama local). */
  baseUrl: string;
  /** Si es true, la clave se guarda solo en sessionStorage y se borra al cerrar la pestaña. */
  sessionOnly: boolean;
};

const storageKey = "qroma-byok-settings";
const listeners = new Set<(settings: AiSettings) => void>();

// Modelos sugeridos para autocompletado. La persona siempre puede escribir cualquier modelo compatible.
export const providerModelPresets: Record<AiProviderKind, readonly string[]> = {
  gemini: [
    "gemini-2.5-flash",
    "gemini-2.5-pro",
    "gemini-2.0-flash",
  ],
  "openai-compatible": [
    "gpt-4.1-mini",
    "gpt-4.1",
    "gpt-4o-mini",
  ],
};

// Endpoints frecuentes para APIs OpenAI-compatible con soporte CORS desde el navegador.
export const openAiEndpointPresets = [
  { label: "OpenAI", baseUrl: "https://api.openai.com/v1", model: "gpt-4.1-mini" },
  { label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", model: "google/gemini-2.5-flash" },
  { label: "Ollama local", baseUrl: "http://127.0.0.1:11434/v1", model: "qwen2.5:14b" },
  { label: "LM Studio local", baseUrl: "http://127.0.0.1:1234/v1", model: "local-model" },
] as const;

/** Devuelve los valores por defecto al abrir Qroma Studio sin clave configurada. */
export function defaultAiSettings(): AiSettings {
  return {
    provider: "gemini",
    apiKey: "",
    model: "gemini-2.5-flash",
    baseUrl: "https://api.openai.com/v1",
    sessionOnly: false,
  };
}

/** Comprueba si una URL apunta a un servidor local donde la clave puede quedar vacía (Ollama / LM Studio). */
export function isLocalEndpoint(baseUrl: string): boolean {
  try {
    const parsed = new URL(baseUrl);
    return parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.hostname === "::1";
  } catch {
    return false;
  }
}

/** Valida si la configuración actual tiene lo necesario para enviar peticiones al proveedor elegido. */
export function isAiConfigured(settings: AiSettings): boolean {
  if (!settings.model.trim()) return false;
  if (settings.provider === "gemini") return Boolean(settings.apiKey.trim());
  if (!settings.baseUrl.trim()) return false;
  return Boolean(settings.apiKey.trim()) || isLocalEndpoint(settings.baseUrl);
}

/** Valida y completa una configuración leída desde almacenamiento local o de sesión. */
function parseSettings(raw: string | null, sessionOnly: boolean): AiSettings | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<AiSettings>;
    const provider: AiProviderKind = parsed.provider === "openai-compatible" ? "openai-compatible" : "gemini";
    return {
      provider,
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
      model: typeof parsed.model === "string" && parsed.model.trim()
        ? parsed.model.trim()
        : providerModelPresets[provider][0],
      baseUrl: typeof parsed.baseUrl === "string" && parsed.baseUrl.trim()
        ? parsed.baseUrl.trim().replace(/\/+$/, "")
        : "https://api.openai.com/v1",
      sessionOnly,
    };
  } catch {
    return null;
  }
}

/** Lee la configuración BYOK actual desde sessionStorage o localStorage. */
export function readAiSettings(): AiSettings {
  try {
    const session = parseSettings(sessionStorage.getItem(storageKey), true);
    if (session) return session;
    const local = parseSettings(localStorage.getItem(storageKey), false);
    if (local) return local;
  } catch {
    // Si el navegador bloquea el almacenamiento, el editor sigue funcionando sin clave guardada.
  }
  return defaultAiSettings();
}

/** Guarda la configuración BYOK en el almacenamiento elegido y avisa a los componentes suscritos. */
export function saveAiSettings(next: AiSettings): AiSettings {
  const clean: AiSettings = {
    provider: next.provider,
    apiKey: next.apiKey.trim(),
    model: next.model.trim() || providerModelPresets[next.provider][0],
    baseUrl: (next.baseUrl.trim() || "https://api.openai.com/v1").replace(/\/+$/, ""),
    sessionOnly: next.sessionOnly,
  };
  try {
    if (clean.sessionOnly) {
      sessionStorage.setItem(storageKey, JSON.stringify(clean));
      localStorage.removeItem(storageKey);
    } else {
      localStorage.setItem(storageKey, JSON.stringify(clean));
      sessionStorage.removeItem(storageKey);
    }
  } catch {
    // Aun sin persistencia, la sesión actual conserva el cambio en memoria al notificar.
  }
  for (const listener of listeners) listener(clean);
  return clean;
}

/** Borra la clave guardada de ambos almacenamientos y deja el proveedor en sus valores base. */
export function clearAiSettings(): AiSettings {
  try {
    localStorage.removeItem(storageKey);
    sessionStorage.removeItem(storageKey);
  } catch { /* Sin almacenamiento no hace falta limpiar. */ }
  const empty = defaultAiSettings();
  for (const listener of listeners) listener(empty);
  return empty;
}

/** Suscribe un componente a cambios de la configuración BYOK y devuelve la función de limpieza. */
export function subscribeAiSettings(listener: (settings: AiSettings) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Etiqueta breve del proveedor y modelo activos para mostrar en el encabezado o estado del chat. */
export function aiProviderSummary(settings: AiSettings): string {
  if (!isAiConfigured(settings)) return "Sin configurar";
  const prefix = settings.provider === "gemini" ? "Gemini" : "OpenAI-API";
  return `${prefix} · ${settings.model}`;
}
