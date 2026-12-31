import {
  runSmartBgRuntime,
  type SmartBgProgress,
  type SmartBgResult,
  type SmartBgRuntimeConfig,
} from "./smartBgRuntime";
import type { SmartBgModelSpec, SmartBgProvider } from "./smartBgProfile";

/** Mensaje que envía el hilo principal al Web Worker para iniciar o cancelar un recorte. */
export type SmartBgWorkerRequest =
  | {
      type: "run";
      id: number;
      rgba: ArrayBuffer;
      width: number;
      height: number;
      model: SmartBgModelSpec;
      providers: readonly SmartBgProvider[];
      wasmThreads: number;
      config?: SmartBgRuntimeConfig;
    }
  | {
      type: "cancel";
      id: number;
    };

/** Respuestas enviadas por el Web Worker al hilo principal (progreso, resultado o error). */
export type SmartBgWorkerResponse =
  | { type: "progress"; id: number; progress: SmartBgProgress }
  | {
      type: "result";
      id: number;
      alpha: ArrayBuffer;
      width: number;
      height: number;
      profileId: SmartBgResult["profileId"];
      provider: SmartBgResult["provider"];
      fromCache: boolean;
      durationMs: number;
      quality: SmartBgResult["quality"];
    }
  | { type: "error"; id: number; message: string; aborted: boolean };

const activeControllers = new Map<number, AbortController>();

/** Interfaz mínima de DedicatedWorkerGlobalScope para compilar bajo la librería DOM de TypeScript. */
const workerScope = self as unknown as {
  addEventListener: (
    type: "message",
    listener: (event: MessageEvent<SmartBgWorkerRequest>) => void,
  ) => void;
  postMessage: (message: SmartBgWorkerResponse, transfer?: Transferable[]) => void;
};

/**
 * Escucha solicitudes de segmentación fuera del hilo principal para mantener fluida la interfaz
 * del editor mientras descarga el modelo ONNX o ejecuta la inferencia WebGPU/WASM.
 */
workerScope.addEventListener("message", (event: MessageEvent<SmartBgWorkerRequest>) => {
  const payload = event.data;
  if (payload.type === "cancel") {
    activeControllers.get(payload.id)?.abort();
    activeControllers.delete(payload.id);
    return;
  }

  const controller = new AbortController();
  activeControllers.set(payload.id, controller);

  void runSmartBgRuntime({
    rgba: new Uint8ClampedArray(payload.rgba),
    width: payload.width,
    height: payload.height,
    model: payload.model,
    providers: payload.providers,
    wasmThreads: payload.wasmThreads,
    config: payload.config,
    signal: controller.signal,
    onProgress: (progress) => {
      const msg: SmartBgWorkerResponse = { type: "progress", id: payload.id, progress };
      workerScope.postMessage(msg);
    },
  })
    .then((result) => {
      activeControllers.delete(payload.id);
      // Copia a un ArrayBuffer exacto y lo transfiere sin duplicar memoria hacia el hilo principal.
      const transferBuffer = result.alpha.buffer.slice(
        result.alpha.byteOffset,
        result.alpha.byteOffset + result.alpha.byteLength,
      ) as ArrayBuffer;
      const msg: SmartBgWorkerResponse = {
        type: "result",
        id: payload.id,
        alpha: transferBuffer,
        width: result.width,
        height: result.height,
        profileId: result.profileId,
        provider: result.provider,
        fromCache: result.fromCache,
        durationMs: result.durationMs,
        quality: result.quality,
      };
      workerScope.postMessage(msg, [transferBuffer]);
    })
    .catch((error: unknown) => {
      activeControllers.delete(payload.id);
      const aborted = error instanceof DOMException && error.name === "AbortError";
      const msg: SmartBgWorkerResponse = {
        type: "error",
        id: payload.id,
        message: error instanceof Error ? error.message : String(error),
        aborted,
      };
      workerScope.postMessage(msg);
    });
});
