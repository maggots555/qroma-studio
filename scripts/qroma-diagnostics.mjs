import { AsyncLocalStorage } from "node:async_hooks";

// Cada llamada conserva su propia etapa aunque el cliente ejecute varias herramientas en paralelo.
const calls = new AsyncLocalStorage();

/** Describe una falla con la etapa donde ocurrió y conserva el error original para el diagnóstico. */
class PhaseError extends Error {
  /** Incluye la causa y la posible solución sin duplicar las etapas cuando una operación llama a otra. */
  constructor(phase, error, hint) {
    super(`Etapa «${phase}». ${errorMessage(error)}${hint ? ` ${hint}` : ""}`, { cause: error });
    this.phase = phase;
  }
}

/** Conserva el mensaje y las últimas líneas de error de Chromium, omitiendo pilas y argumentos de lanzamiento. */
export function errorMessage(error) {
  const message = error instanceof Error ? error.message : String(error);
  const [body] = message.split(/\n\s*(?:at |Call log:)/, 1);
  const [summary, browserLog] = body.split(/\n\s*Browser logs:/, 2);
  // Algunos cierres solo indican la causa en stderr de Chromium, debajo de los comandos de Playwright.
  const details = (browserLog ?? "").split("\n").flatMap((line) => {
    const match = /^\[pid=\d+\]\[err\]\s*(.+)/.exec(line.trim());
    return match ? [match[1].slice(0, 500)] : [];
  }).slice(-4);
  return [summary.trim(), ...details].join("\n");
}

/** Escribe una línea de diagnóstico en stderr para que stdout quede reservado a JSON-RPC. */
export function diagnostic(phase, message) {
  console.error(`[Qroma MCP] [${phase}] ${message.replace(/\s+/g, " ")}`);
}

/** Ejecuta una operación con un nombre de etapa y registra dónde va una llamada del MCP. */
export async function inPhase(phase, action, hint) {
  const call = calls.getStore();
  if (call) {
    // Conserva la última etapa que realmente empezó si el cliente canceló entre dos operaciones.
    call.signal.throwIfAborted();
    call.phase = phase;
    diagnostic(call.name, phase);
  }
  try {
    return await action();
  } catch (error) {
    throw error instanceof PhaseError ? error : new PhaseError(phase, error, hint);
  }
}

/** Devuelve la señal que envía el cliente cuando cancela la llamada o se desconecta. */
export function requestSignal() {
  return calls.getStore()?.signal;
}

/** Registra una herramienta mientras está activa y devuelve sus fallas como errores legibles por el cliente. */
export async function traceTool(pending, name, signal, handler) {
  const call = { name, signal, phase: "recibir solicitud" };
  pending.add(call);
  try {
    return await calls.run(call, handler);
  } catch (error) {
    const message = signal.aborted ? `Solicitud cancelada durante «${call.phase}».`
      : error instanceof PhaseError ? error.message : `Etapa «${call.phase}». ${errorMessage(error)}`;
    diagnostic(name, message);
    return { isError: true, content: [{ type: "text", text: message }] };
  } finally {
    pending.delete(call);
  }
}
