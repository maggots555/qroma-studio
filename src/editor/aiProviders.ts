import { isLocalEndpoint, type AiSettings } from "./aiSettings";
import { readOpenAiStream, type RawOpenAiToolCall, type StreamProgress } from "./aiStream";

/** Definición neutral de una herramienta que el bucle agéntico expone al modelo. */
export type AgentToolSpec = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

/** Llamada de herramienta solicitada por el modelo en un turno. */
export type AgentToolCall = {
  id: string;
  name: string;
  args: Record<string, unknown>;
  /** Error de parseo cuando un modelo devolvió argumentos JSON inválidos, para pedirle corrección en el siguiente turno. */
  parseError?: string;
  /** Firma opcional de pensamiento devuelta por Gemini 2.5+ que debe conservarse al reenviar el historial. */
  thoughtSignature?: string;
};

/** Resultado de ejecutar una herramienta en el motor local del navegador. */
export type AgentToolResult = {
  callId: string;
  name: string;
  output: unknown;
  /** Miniatura PNG en base64 (sin prefijo data:) para que el modelo revise visualmente el anuncio. */
  previewBase64?: string;
  /** Imágenes PNG adicionales (por ejemplo, storyboard de animación `vistaAnimacion`) en base64 sin prefijo. */
  extraPreviews?: Array<{ label: string; base64: string }>;
};

/** Turno neutral dentro del bucle de herramientas entre el usuario, el modelo y el motor local. */
export type AgentTurn =
  | { role: "user"; text: string }
  | { role: "assistant"; text: string; toolCalls: AgentToolCall[] }
  | { role: "tool"; results: AgentToolResult[] };

/** Respuesta de un turno del proveedor LLM. */
export type ProviderStepResult = {
  text: string;
  toolCalls: AgentToolCall[];
};

/** Traduce errores HTTP o de red (CORS) a un mensaje claro en español para la persona. */
function providerErrorMessage(status: number, bodyText: string, settings: AiSettings): string {
  let detail = "";
  try {
    const parsed = JSON.parse(bodyText) as { error?: { message?: string } | string };
    if (typeof parsed.error === "string") detail = parsed.error;
    else if (parsed.error && typeof parsed.error.message === "string") detail = parsed.error.message;
  } catch {
    detail = bodyText.slice(0, 180).trim();
  }
  if (status === 401 || status === 403) {
    return `La API Key fue rechazada por el proveedor (HTTP ${status}). Revisa tu clave en Configurar IA.${detail ? ` ${detail}` : ""}`;
  }
  if (status === 404) {
    return `No se encontró el modelo «${settings.model}» o la ruta del proveedor (HTTP 404).${detail ? ` ${detail}` : ""}`;
  }
  if (status === 429) {
    return `Se alcanzó el límite de cuota o velocidad del proveedor (HTTP 429). Intenta de nuevo en unos momentos.${detail ? ` ${detail}` : ""}`;
  }
  return `El proveedor devolvió un error (HTTP ${status}).${detail ? ` ${detail}` : ""}`;
}

/**
 * Convierte un esquema JSON estándar al subconjunto que acepta la API REST de Gemini:
 * tipos en mayúsculas, sin $schema ni additionalProperties y solo valores de texto en enum.
 */
export function sanitizeSchemaForGemini(node: unknown): Record<string, unknown> {
  if (!node || typeof node !== "object" || Array.isArray(node)) return { type: "OBJECT" };
  const source = node as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (typeof source.type === "string") {
    out.type = source.type.toUpperCase();
  }
  if (typeof source.description === "string") out.description = source.description;
  // La API de Gemini solo admite cadenas de texto dentro de enum.
  if (Array.isArray(source.enum) && source.enum.every((value) => typeof value === "string")) {
    out.enum = source.enum;
  }
  if (source.properties && typeof source.properties === "object" && !Array.isArray(source.properties)) {
    const props: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(source.properties as Record<string, unknown>)) {
      props[key] = sanitizeSchemaForGemini(value);
    }
    out.properties = props;
  }
  if (Array.isArray(source.required)) {
    out.required = source.required.filter((entry): entry is string => typeof entry === "string");
  }
  if (source.items) {
    out.items = sanitizeSchemaForGemini(source.items);
  }
  return out;
}

/**
 * Agrega partes a la lista de contenidos de Gemini garantizando alternancia estricta entre user y model.
 * Si llegan dos turnos seguidos del mismo rol (por ejemplo, al reintentar tras un error), los fusiona.
 */
function pushGeminiContent(
  contents: Array<{ role: "user" | "model"; parts: Array<Record<string, unknown>> }>,
  role: "user" | "model",
  parts: Array<Record<string, unknown>>,
) {
  if (!parts.length) return;
  // Gemini rechaza historiales que empiezan con un turno de model sin un turno user previo.
  if (!contents.length && role === "model") return;
  const previous = contents.at(-1);
  if (previous && previous.role === role) {
    previous.parts.push(...parts);
    return;
  }
  contents.push({ role, parts });
}

/** Construye la URL y el cuerpo de petición para la API REST nativa de Google Gemini. */
export function buildGeminiRequest(
  settings: AiSettings,
  systemPrompt: string,
  turns: readonly AgentTurn[],
  tools: readonly AgentToolSpec[],
) {
  const contents: Array<{ role: "user" | "model"; parts: Array<Record<string, unknown>> }> = [];
  for (const turn of turns) {
    if (turn.role === "user") {
      pushGeminiContent(contents, "user", [{ text: turn.text }]);
      continue;
    }
    if (turn.role === "assistant") {
      const parts: Array<Record<string, unknown>> = [];
      if (turn.text) parts.push({ text: turn.text });
      for (const call of turn.toolCalls) {
        parts.push({
          functionCall: { name: call.name, args: call.args },
          ...(call.thoughtSignature ? { thoughtSignature: call.thoughtSignature } : {}),
        });
      }
      pushGeminiContent(contents, "model", parts);
      continue;
    }
    // Las respuestas de herramienta regresan como turno user con functionResponse y, si hay miniatura, inlineData.
    const parts: Array<Record<string, unknown>> = [];
    for (const result of turn.results) {
      parts.push({
        functionResponse: {
          name: result.name,
          response: { result: result.output },
        },
      });
      if (result.previewBase64) {
        parts.push({ text: `Vista previa PNG generada por ${result.name}. Revisa contraste, alineación y recortes antes de entregar.` });
        parts.push({ inlineData: { mimeType: "image/png", data: result.previewBase64 } });
      }
      for (const extra of result.extraPreviews ?? []) {
        parts.push({ text: extra.label });
        parts.push({ inlineData: { mimeType: "image/png", data: extra.base64 } });
      }
    }
    pushGeminiContent(contents, "user", parts);
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(settings.model)}:generateContent`;
  const body: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents,
    ...(tools.length
      ? {
          tools: [{
            functionDeclarations: tools.map((tool) => ({
              name: tool.name,
              description: tool.description,
              parameters: sanitizeSchemaForGemini(tool.parameters),
            })),
          }],
        }
      : {}),
  };
  return { url, body };
}

/** Opciones de serialización para APIs compatibles con OpenAI (/chat/completions). */
export type OpenAiRequestOptions = {
  /** Activa streaming SSE para mantener viva la conexión en modelos locales lentos. */
  stream?: boolean;
  /** Permite omitir miniaturas PNG si un modelo local solo acepta texto. */
  includeImages?: boolean;
};

/** Construye la URL y el cuerpo de petición para APIs compatibles con OpenAI (/chat/completions). */
export function buildOpenAiRequest(
  settings: AiSettings,
  systemPrompt: string,
  turns: readonly AgentTurn[],
  tools: readonly AgentToolSpec[],
  options: OpenAiRequestOptions = {},
) {
  const includeImages = options.includeImages !== false;
  const messages: Array<Record<string, unknown>> = [
    { role: "system", content: systemPrompt },
  ];
  for (const turn of turns) {
    if (turn.role === "user") {
      messages.push({ role: "user", content: turn.text });
      continue;
    }
    if (turn.role === "assistant") {
      messages.push({
        role: "assistant",
        content: turn.text || null,
        ...(turn.toolCalls.length
          ? {
              tool_calls: turn.toolCalls.map((call) => ({
                id: call.id,
                type: "function",
                function: { name: call.name, arguments: JSON.stringify(call.args) },
              })),
            }
          : {}),
      });
      continue;
    }
    const previews: Array<{ name: string; data: string }> = [];
    for (const result of turn.results) {
      messages.push({
        role: "tool",
        tool_call_id: result.callId,
        content: JSON.stringify(result.output),
      });
      if (result.previewBase64) previews.push({ name: result.name, data: result.previewBase64 });
      for (const extra of result.extraPreviews ?? []) previews.push({ name: extra.label, data: extra.base64 });
    }
    // Las APIs OpenAI-compatible reciben imágenes en un mensaje user posterior al bloque tool.
    if (previews.length) {
      if (includeImages) {
        messages.push({
          role: "user",
          content: [
            { type: "text", text: "Vista previa PNG del anuncio recién medido. Revisa legibilidad, márgenes y solapamientos." },
            ...previews.map((preview) => ({
              type: "image_url",
              image_url: { url: `data:image/png;base64,${preview.data}` },
            })),
          ],
        });
      } else {
        // Respaldo de texto cuando un modelo local no soporta visión (image_url).
        messages.push({
          role: "user",
          content:
            "Este modelo local no acepta imágenes en el chat. Revisa cuidadosamente las cajas, renglones y avisos numéricos devueltos por qroma_medir antes de llamar a qroma_componer.",
        });
      }
    }
  }

  const base = settings.baseUrl.replace(/\/+$/, "");
  const url = `${base}/chat/completions`;
  const body: Record<string, unknown> = {
    model: settings.model,
    messages,
    ...(options.stream ? { stream: true } : {}),
    ...(tools.length
      ? {
          tools: tools.map((tool) => ({
            type: "function",
            function: {
              name: tool.name,
              description: tool.description,
              parameters: tool.parameters,
            },
          })),
        }
      : {}),
  };
  return { url, body };
}

/** Ejecuta fetch hacia el proveedor elegido y envuelve fallas de red/CORS con una guía útil. */
async function postJson(
  url: string,
  headers: Record<string, string>,
  body: Record<string, unknown>,
  settings: AiSettings,
  signal: AbortSignal,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw Error(
      "No se pudo conectar con el proveedor desde el navegador. Comprueba tu conexión, la URL o si el servidor permite CORS (Gemini, OpenRouter y Ollama local lo admiten).",
    );
  }
  const raw = await response.text();
  if (!response.ok) throw Error(providerErrorMessage(response.status, raw, settings));
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw Error("El proveedor devolvió una respuesta que no es JSON válido.");
  }
}

/** Convierte llamadas de herramienta crudas de OpenAI/SSE en AgentToolCall validando su JSON. */
function parseOpenAiToolCalls(rawCalls: readonly RawOpenAiToolCall[]): AgentToolCall[] {
  const toolCalls: AgentToolCall[] = [];
  for (const [index, call] of rawCalls.entries()) {
    const name = call.function?.name;
    if (!name) continue;
    let args: Record<string, unknown> = {};
    let parseError: string | undefined;
    if (typeof call.function?.arguments === "string" && call.function.arguments.trim()) {
      try {
        const parsed = JSON.parse(call.function.arguments) as unknown;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          args = parsed as Record<string, unknown>;
        } else {
          parseError = `Los argumentos para «${name}» deben ser un objeto JSON.`;
        }
      } catch {
        // Guarda el error para devolvérselo al modelo en el turno de herramienta y permitir que corrija el JSON.
        parseError = `Los argumentos JSON enviados para «${name}» no son válidos. Corrige el JSON y vuelve a llamar la herramienta.`;
      }
    }
    toolCalls.push({
      id: call.id || `call-${Date.now()}-${index}`,
      name,
      args,
      ...(parseError ? { parseError } : {}),
    });
  }
  return toolCalls;
}

/** Envía una petición OpenAI-compatible aceptando tanto SSE (stream: true) como JSON clásico. */
async function postOpenAiStep(
  url: string,
  headers: Record<string, string>,
  body: Record<string, unknown>,
  signal: AbortSignal,
  onProgress?: (progress: StreamProgress) => void,
): Promise<{ status: number; rawError?: string; result?: ProviderStepResult }> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw Error(
      "No se pudo conectar con el proveedor desde el navegador. Comprueba tu conexión, la URL o si el servidor permite CORS (Gemini, OpenRouter y Ollama local lo admiten).",
    );
  }

  if (!response.ok) {
    return { status: response.status, rawError: await response.text() };
  }

  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (contentType.includes("text/event-stream")) {
    const streamed = await readOpenAiStream(response, signal, onProgress);
    return {
      status: response.status,
      result: {
        text: streamed.content.trim(),
        toolCalls: parseOpenAiToolCalls(streamed.toolCalls),
      },
    };
  }

  // Respaldo automático si el servidor/proxy devolvió JSON completo en lugar de SSE.
  const raw = await response.text();
  let data: {
    choices?: Array<{
      message?: {
        content?: string | null;
        tool_calls?: RawOpenAiToolCall[];
      };
    }>;
  };
  try {
    data = JSON.parse(raw) as typeof data;
  } catch {
    throw Error("El proveedor devolvió una respuesta que no es JSON válido.");
  }
  const message = data.choices?.[0]?.message;
  return {
    status: response.status,
    result: {
      text: typeof message?.content === "string" ? message.content.trim() : "",
      toolCalls: parseOpenAiToolCalls(message?.tool_calls ?? []),
    },
  };
}

/** Envía un turno al proveedor configurado y extrae tanto el texto como las llamadas a herramientas. */
export async function requestProviderStep(
  settings: AiSettings,
  systemPrompt: string,
  turns: readonly AgentTurn[],
  tools: readonly AgentToolSpec[],
  signal: AbortSignal,
  onProgress?: (progress: StreamProgress) => void,
): Promise<ProviderStepResult> {
  if (settings.provider === "gemini") {
    const { url, body } = buildGeminiRequest(settings, systemPrompt, turns, tools);
    const data = await postJson(url, { "x-goog-api-key": settings.apiKey }, body, settings, signal) as {
      promptFeedback?: { blockReason?: string };
      candidates?: Array<{
        finishReason?: string;
        content?: {
          parts?: Array<{
            text?: string;
            functionCall?: { name?: string; args?: Record<string, unknown> };
            thoughtSignature?: string;
          }>;
        };
      }>;
    };
    if (data.promptFeedback?.blockReason) {
      throw Error(`Gemini bloqueó esta solicitud (${data.promptFeedback.blockReason}). Ajusta la descripción e intenta de nuevo.`);
    }
    const candidate = data.candidates?.[0];
    const parts = candidate?.content?.parts ?? [];
    if (!parts.length && candidate?.finishReason === "SAFETY") {
      throw Error("Gemini bloqueó la respuesta por filtro de seguridad. Reformula el encargo e intenta de nuevo.");
    }
    const textChunks: string[] = [];
    const toolCalls: AgentToolCall[] = [];
    for (const [index, part] of parts.entries()) {
      if (typeof part.text === "string" && part.text.trim()) textChunks.push(part.text);
      if (part.functionCall?.name) {
        toolCalls.push({
          id: `gemini-${Date.now()}-${index}`,
          name: part.functionCall.name,
          args: part.functionCall.args && typeof part.functionCall.args === "object" ? part.functionCall.args : {},
          ...(typeof part.thoughtSignature === "string" ? { thoughtSignature: part.thoughtSignature } : {}),
        });
      }
    }
    return { text: textChunks.join("\n").trim(), toolCalls };
  }

  const headers: Record<string, string> = settings.apiKey
    ? { Authorization: `Bearer ${settings.apiKey}` }
    : {};
  const hasPreviewImages = turns.some((turn) => turn.role === "tool" && turn.results.some((item) => Boolean(item.previewBase64 || item.extraPreviews?.length)));
  const first = buildOpenAiRequest(settings, systemPrompt, turns, tools, { stream: true, includeImages: true });
  const attempt = await postOpenAiStep(first.url, headers, first.body, signal, onProgress);
  if (attempt.result) return attempt.result;

  // Si un servidor local (Ollama/LM Studio) rechaza la miniatura PNG con HTTP 400/422, reintenta en modo solo texto.
  if (
    hasPreviewImages &&
    isLocalEndpoint(settings.baseUrl) &&
    (attempt.status === 400 || attempt.status === 422)
  ) {
    const textOnly = buildOpenAiRequest(settings, systemPrompt, turns, tools, { stream: true, includeImages: false });
    const retry = await postOpenAiStep(textOnly.url, headers, textOnly.body, signal, onProgress);
    if (retry.result) return retry.result;
    throw Error(providerErrorMessage(retry.status, retry.rawError ?? "", settings));
  }

  throw Error(providerErrorMessage(attempt.status, attempt.rawError ?? "", settings));
}

/** Pide una respuesta JSON directa (sin herramientas) para generar sugerencias de ideas en formularios. */
export async function requestJsonCompletion(
  settings: AiSettings,
  systemPrompt: string,
  userPrompt: string,
  signal: AbortSignal,
): Promise<unknown> {
  const step = await requestProviderStep(
    settings,
    `${systemPrompt}\n\nResponde ÚNICAMENTE con un objeto JSON válido, sin bloques de código ni texto adicional.`,
    [{ role: "user", text: userPrompt }],
    [],
    signal,
  );
  const raw = step.text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw Error("La IA no devolvió una sugerencia en formato JSON válido. Intenta de nuevo.");
  }
}
