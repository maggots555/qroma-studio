/**
 * Lector de respuestas en streaming (Server-Sent Events) para APIs compatibles con OpenAI
 * (Ollama local, LM Studio, OpenRouter y OpenAI).
 *
 * Usar stream: true evita que el navegador cierre la conexión tras ~5 minutos de espera
 * silenciosa cuando una GPU local tarda mucho en generar un turno completo, y permite
 * mostrar progreso en vivo mientras llegan fragmentos de texto, razonamiento o herramientas.
 */

/** Datos incrementales reportados al chat mientras el modelo genera tokens. */
export interface StreamProgress {
  /** Total de fragmentos útiles recibidos en el turno actual. */
  chunks: number;
  /** Verdadero cuando el modelo está emitiendo tokens de razonamiento (ej. Qwen3 / DeepSeek). */
  thinking: boolean;
  /** Nombre de la última herramienta que el modelo comenzó a ensamblar, si aplica. */
  activeTool?: string;
}

/** Llamada de herramienta cruda ensamblada desde fragmentos SSE antes de parsear su JSON. */
export interface RawOpenAiToolCall {
  id?: string;
  function?: {
    name?: string;
    arguments?: string;
  };
}

/** Resultado completo ensamblado de un turno SSE compatible con OpenAI. */
export interface OpenAiStreamResult {
  content: string;
  toolCalls: RawOpenAiToolCall[];
}

/** Estructura parcial de cada evento JSON dentro de un flujo SSE de /chat/completions. */
interface OpenAiStreamChunk {
  choices?: Array<{
    delta?: {
      content?: string | null;
      reasoning?: string | null;
      reasoning_content?: string | null;
      tool_calls?: Array<{
        index?: number;
        id?: string;
        function?: {
          name?: string;
          arguments?: string;
        };
      }>;
    };
  }>;
  error?: { message?: string } | string;
}

/** Estado mutable interno para ensamblar un flujo SSE pieza por pieza. */
class OpenAiSseAccumulator {
  content = "";
  chunks = 0;
  thinking = false;
  activeTool: string | undefined;
  private readonly toolsByIndex = new Map<number, { id: string; name: string; arguments: string }>();

  /**
   * Procesa una línea individual del flujo SSE (por ejemplo `data: {...}`).
   *
   * @param rawLine Línea decodificada sin garantizar limpieza de `\r`.
   * @returns Verdadero si llegó un fragmento nuevo con actividad del modelo.
   */
  pushLine(rawLine: string): boolean {
    const line = rawLine.trim();
    if (!line || line.startsWith(":") || !line.startsWith("data:")) return false;

    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") return false;

    let parsed: OpenAiStreamChunk;
    try {
      parsed = JSON.parse(payload) as OpenAiStreamChunk;
    } catch {
      // Algunos servidores envían comentarios o líneas parciales no JSON que se ignoran sin cortar el turno.
      return false;
    }

    if (parsed.error) {
      const msg = typeof parsed.error === "string" ? parsed.error : parsed.error.message;
      throw Error(msg || "El proveedor reportó un error durante el envío en streaming.");
    }

    const delta = parsed.choices?.[0]?.delta;
    if (!delta) return false;

    let progressed = false;

    if (typeof delta.content === "string" && delta.content.length > 0) {
      this.content += delta.content;
      this.thinking = false;
      this.chunks += 1;
      progressed = true;
    }

    const reasoning = delta.reasoning_content ?? delta.reasoning;
    if (typeof reasoning === "string" && reasoning.length > 0) {
      this.thinking = true;
      this.chunks += 1;
      progressed = true;
    }

    if (Array.isArray(delta.tool_calls)) {
      for (const part of delta.tool_calls) {
        const index = typeof part.index === "number" ? part.index : this.toolsByIndex.size;
        const entry = this.toolsByIndex.get(index) ?? { id: "", name: "", arguments: "" };
        if (typeof part.id === "string" && part.id) entry.id = part.id;
        if (typeof part.function?.name === "string" && part.function.name) {
          entry.name += part.function.name;
          this.activeTool = entry.name;
        }
        if (typeof part.function?.arguments === "string" && part.function.arguments) {
          entry.arguments += part.function.arguments;
        }
        this.toolsByIndex.set(index, entry);
        this.thinking = false;
        this.chunks += 1;
        progressed = true;
      }
    }

    return progressed;
  }

  /** Devuelve el contenido y las llamadas a herramientas ordenadas por su índice SSE. */
  finish(): OpenAiStreamResult {
    const toolCalls: RawOpenAiToolCall[] = [...this.toolsByIndex.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, entry]) => ({
        id: entry.id || undefined,
        function: {
          name: entry.name || undefined,
          arguments: entry.arguments,
        },
      }));
    return {
      content: this.content,
      toolCalls,
    };
  }
}

/**
 * Parsea un bloque completo de texto SSE en memoria. Útil para pruebas unitarias y respuestas sin stream binario.
 *
 * @param rawSse Texto completo en formato `text/event-stream`.
 * @returns Texto y llamadas a herramientas ensambladas.
 */
export function parseOpenAiSseText(rawSse: string): OpenAiStreamResult {
  const acc = new OpenAiSseAccumulator();
  for (const line of rawSse.split(/\r?\n/)) {
    acc.pushLine(line);
  }
  return acc.finish();
}

/**
 * Consume un Response HTTP con `Content-Type: text/event-stream` manteniendo la conexión activa
 * mientras el modelo local genera tokens lentamente.
 *
 * @param response Respuesta HTTP abierta con flujo SSE.
 * @param signal Señal de cancelación controlada por el botón Cancelar del chat.
 * @param onProgress Callback opcional para mostrar avance en vivo en el panel del chat.
 * @returns Contenido textual y llamadas a herramientas ensambladas al cerrar el stream.
 */
export async function readOpenAiStream(
  response: Response,
  signal: AbortSignal,
  onProgress?: (progress: StreamProgress) => void,
): Promise<OpenAiStreamResult> {
  if (!response.body) {
    return parseOpenAiSseText(await response.text());
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const acc = new OpenAiSseAccumulator();
  let buffer = "";
  let lastReportAt = 0;

  /** Notifica progreso con pausa mínima de 250 ms para no saturar repintados de React. */
  const emitProgress = () => {
    if (!onProgress) return;
    const now = Date.now();
    if (now - lastReportAt < 250) return;
    lastReportAt = now;
    onProgress({
      chunks: acc.chunks,
      thinking: acc.thinking,
      activeTool: acc.activeTool,
    });
  };

  try {
    while (true) {
      signal.throwIfAborted();
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      // Conserva el último fragmento porque puede haberse partido a la mitad de una línea JSON.
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (acc.pushLine(line)) emitProgress();
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const line of buffer.split(/\r?\n/)) {
        acc.pushLine(line);
      }
    }
  } finally {
    reader.releaseLock();
  }

  return acc.finish();
}
