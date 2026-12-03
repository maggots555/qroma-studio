import { isLocalEndpoint, providerModelPresets, type AiSettings } from "./aiSettings";

/** Modelo seleccionable devuelto por la API del proveedor BYOK. */
export type ProviderModelOption = {
  id: string;
  label: string;
};

// Patrones de modelos OpenAI que no sirven para chat con herramientas (embeddings, audio, imagen pura o moderación).
const nonChatOpenAiPattern =
  /(?:^|\/)(?:text-embedding|embedding|dall-e|whisper|tts-|omni-moderation|moderation|babbage|davinci|gpt-image|sora|audio|realtime|transcribe)/i;

// Modelos Gemini que aparecen en /models pero no son apropiados para conversación de diseño con herramientas.
const nonChatGeminiPattern = /(?:embedding|aqa|imagen|veo|tts|robotics|computer-use)/i;

/**
 * Calcula una prioridad numérica para ordenar primero los modelos más recientes y útiles de Gemini.
 * Un número menor aparece más arriba en el selector.
 */
function geminiRank(id: string): number {
  const lower = id.toLowerCase();
  const isExperimental = /(?:exp|preview|latest|-\d{3}$)/i.test(lower);
  const stabilityPenalty = isExperimental ? 5 : 0;
  if (lower.startsWith("gemini-3")) return 10 + stabilityPenalty;
  if (lower.startsWith("gemini-2.5-flash")) return 20 + stabilityPenalty;
  if (lower.startsWith("gemini-2.5-pro")) return 22 + stabilityPenalty;
  if (lower.startsWith("gemini-2.5")) return 25 + stabilityPenalty;
  if (lower.startsWith("gemini-2.0-flash")) return 30 + stabilityPenalty;
  if (lower.startsWith("gemini-2.0")) return 35 + stabilityPenalty;
  if (lower.startsWith("gemini-1.5")) return 40 + stabilityPenalty;
  if (lower.startsWith("gemini-")) return 50 + stabilityPenalty;
  return 80 + stabilityPenalty;
}

/**
 * Extrae, filtra y ordena los modelos de conversación devueltos por GET /v1beta/models de Google Gemini.
 * Conserva solo modelos que admiten generateContent y limpia el prefijo "models/".
 */
export function parseGeminiModels(payload: unknown): ProviderModelOption[] {
  const rawList = (payload as { models?: unknown })?.models;
  if (!Array.isArray(rawList)) return [];
  const seen = new Set<string>();
  const options: ProviderModelOption[] = [];

  for (const entry of rawList) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as {
      name?: unknown;
      displayName?: unknown;
      supportedGenerationMethods?: unknown;
    };
    const methods = Array.isArray(item.supportedGenerationMethods) ? item.supportedGenerationMethods : [];
    // Solo los modelos que soportan generateContent pueden ejecutar el chat y las herramientas de diseño.
    if (!methods.includes("generateContent")) continue;
    if (typeof item.name !== "string" || !item.name.trim()) continue;
    const id = item.name.trim().replace(/^models\//, "");
    if (!id || seen.has(id) || nonChatGeminiPattern.test(id)) continue;
    seen.add(id);
    const displayName = typeof item.displayName === "string" ? item.displayName.trim() : "";
    const label = displayName && displayName.toLowerCase() !== id.toLowerCase()
      ? `${displayName} (${id})`
      : id;
    options.push({ id, label });
  }

  return options.sort((left, right) => {
    const rankDiff = geminiRank(left.id) - geminiRank(right.id);
    return rankDiff !== 0 ? rankDiff : left.id.localeCompare(right.id);
  });
}

/**
 * Extrae, filtra y ordena los modelos devueltos por GET /models de servidores compatibles con OpenAI.
 * Acepta tanto el formato estándar { data: [...] } como un arreglo directo si un servidor local lo entrega así.
 */
export function parseOpenAiModels(payload: unknown): ProviderModelOption[] {
  const rawList = Array.isArray(payload)
    ? payload
    : (payload as { data?: unknown })?.data;
  if (!Array.isArray(rawList)) return [];
  const recommended = new Set<string>(providerModelPresets["openai-compatible"]);
  const seen = new Set<string>();
  const options: ProviderModelOption[] = [];

  for (const entry of rawList) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as { id?: unknown; name?: unknown };
    if (typeof item.id !== "string" || !item.id.trim()) continue;
    const id = item.id.trim();
    if (seen.has(id) || nonChatOpenAiPattern.test(id)) continue;
    seen.add(id);
    const displayName = typeof item.name === "string" ? item.name.trim() : "";
    const label = displayName && displayName.toLowerCase() !== id.toLowerCase()
      ? `${displayName} (${id})`
      : id;
    options.push({ id, label });
  }

  return options.sort((left, right) => {
    const leftTop = recommended.has(left.id) ? 0 : 1;
    const rightTop = recommended.has(right.id) ? 0 : 1;
    if (leftTop !== rightTop) return leftTop - rightTop;
    return left.id.localeCompare(right.id);
  });
}

/** Traduce un código HTTP de /models a un mensaje claro en español para la persona. */
function modelsErrorMessage(status: number, bodyText: string): string {
  let detail = "";
  try {
    const parsed = JSON.parse(bodyText) as { error?: { message?: string } | string };
    if (typeof parsed.error === "string") detail = parsed.error;
    else if (parsed.error && typeof parsed.error.message === "string") detail = parsed.error.message;
  } catch {
    // Si el cuerpo no es JSON, bastará con el código HTTP.
  }
  if (status === 401 || status === 403) {
    return `La API Key fue rechazada al consultar modelos (HTTP ${status}).${detail ? ` ${detail}` : ""}`;
  }
  if (status === 404 || status === 405) {
    return "Este servidor no expone lista de modelos (/models). Puedes escribir el nombre del modelo a mano.";
  }
  return `No se pudo obtener la lista de modelos (HTTP ${status}).${detail ? ` ${detail}` : ""}`;
}

/**
 * Consulta directamente desde el navegador los modelos disponibles para la configuración BYOK actual.
 * No gasta tokens de generación y sirve también para comprobar que la API Key es válida.
 */
export async function listProviderModels(
  settings: Pick<AiSettings, "provider" | "apiKey" | "baseUrl">,
  signal: AbortSignal,
): Promise<ProviderModelOption[]> {
  const apiKey = settings.apiKey.trim();
  let url: string;
  const headers: Record<string, string> = {};

  if (settings.provider === "gemini") {
    if (!apiKey) throw Error("Escribe tu API Key de Gemini para consultar los modelos disponibles.");
    url = "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200";
    headers["x-goog-api-key"] = apiKey;
  } else {
    const rawBase = settings.baseUrl.trim().replace(/\/+$/, "");
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawBase);
    } catch {
      throw Error("Indica una URL base válida (https:// o http://) antes de cargar los modelos.");
    }
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
      throw Error("La URL base debe comenzar con https:// o http://.");
    }
    if (!apiKey && !isLocalEndpoint(rawBase)) {
      throw Error("Escribe tu API Key para consultar los modelos de este servidor.");
    }
    url = `${rawBase}/models`;
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  }

  let response: Response;
  try {
    response = await fetch(url, { method: "GET", headers, signal });
  } catch (error) {
    if (signal.aborted) throw error;
    throw Error(
      "No se pudo conectar para listar modelos (verifica conexión, URL o CORS). Puedes escribir el modelo a mano.",
    );
  }

  const raw = await response.text();
  if (!response.ok) throw Error(modelsErrorMessage(response.status, raw));

  let data: unknown;
  try {
    data = JSON.parse(raw) as unknown;
  } catch {
    throw Error("El servidor devolvió una respuesta inválida al listar modelos. Puedes escribir el modelo a mano.");
  }

  return settings.provider === "gemini" ? parseGeminiModels(data) : parseOpenAiModels(data);
}
