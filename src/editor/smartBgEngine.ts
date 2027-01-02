import { hasCachedSmartBgModel } from "./smartBgCache";
import {
  detectVerifiedDeviceCapabilities,
  selectSmartBgProfile,
  smartBgModels,
  type SmartBgModelSpec,
  type SmartBgProfileId,
  type SmartBgProvider,
  type SmartBgQuality,
} from "./smartBgProfile";
import {
  runSmartBgRuntime,
  type SmartBgProgress,
  type SmartBgResult,
  type SmartBgRuntimeConfig,
} from "./smartBgRuntime";
import type { SmartBgWorkerRequest, SmartBgWorkerResponse } from "./smartBgWorker";

export type { SmartBgProgress, SmartBgResult, SmartBgRuntimeConfig };

declare global {
  interface Window {
    /** Gancho opcional usado por el servidor MCP y pruebas E2E para servir ONNX/WASM locales. */
    __QROMA_SMART_BG__?: SmartBgRuntimeConfig;
  }
}

/** Estado consultable por la interfaz antes de iniciar el recorte con IA. */
export type SmartBgCacheStatus = {
  profileId: SmartBgProfileId;
  label: string;
  approxBytes: number;
  cached: boolean;
  hasWebGpu: boolean;
  isMobile: boolean;
  downgradedWithoutWebGpu?: boolean;
};

/** Opciones aceptadas por `segmentForegroundRgba`. */
export type SmartBgOptions = {
  quality?: SmartBgQuality;
  signal?: AbortSignal;
  onProgress?: (progress: SmartBgProgress) => void;
  config?: SmartBgRuntimeConfig;
};

type PendingWorkerJob = {
  reject: (error: unknown) => void;
  cleanup: () => void;
};

let runtimeOverride: SmartBgRuntimeConfig | undefined;
let workerInstance: Worker | null = null;
let workerUnavailable = false;
let nextRequestId = 1;
// Registra cada solicitud activa en el Worker para no dejar promesas colgadas si el Worker se reinicia o falla.
const pendingWorkerJobs = new Map<number, PendingWorkerJob>();

/** Permite configurar rutas locales de modelos/WASM para el MCP o pruebas automatizadas. */
export function configureSmartBgRuntime(config: SmartBgRuntimeConfig | undefined): void {
  runtimeOverride = config;
}

/** Reúne la configuración efectiva combinando override programático y el gancho global de ventana. */
function effectiveRuntimeConfig(explicit?: SmartBgRuntimeConfig): SmartBgRuntimeConfig {
  const globalConfig = typeof globalThis !== "undefined"
    ? (globalThis as { __QROMA_SMART_BG__?: SmartBgRuntimeConfig }).__QROMA_SMART_BG__
    : undefined;
  return {
    ...globalConfig,
    ...runtimeOverride,
    ...explicit,
  };
}

/**
 * Verifica si el error (o la señal activa) corresponde a una cancelación solicitada por la persona.
 * Acepta tanto `DOMException("AbortError")` como cualquier `Error` con `name === "AbortError"` o una
 * señal `AbortSignal` ya abortada con una razón personalizada.
 */
export function isSmartBgAbortError(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  if (error instanceof DOMException && error.name === "AbortError") return true;
  return error instanceof Error && error.name === "AbortError";
}

/**
 * Detiene y descarta el Web Worker actual. Si quedaban trabajos pendientes registrados, los rechaza
 * de forma controlada con `reason` para evitar promesas colgadas.
 */
function terminateWorker(reason?: Error): void {
  if (workerInstance) {
    workerInstance.terminate();
    workerInstance = null;
  }
  if (!pendingWorkerJobs.size) return;
  const jobs = [...pendingWorkerJobs.values()];
  pendingWorkerJobs.clear();
  const error = reason ?? new DOMException("Recorte cancelado.", "AbortError");
  for (const job of jobs) {
    job.cleanup();
    job.reject(error);
  }
}

/** Obtiene o crea el Web Worker dedicado para ejecutar ONNX sin congelar la pantalla. */
function acquireWorker(): Worker | null {
  if (workerUnavailable || typeof Worker === "undefined") return null;
  if (workerInstance) return workerInstance;
  try {
    workerInstance = new Worker(new URL("./smartBgWorker.ts", import.meta.url), { type: "module" });
    return workerInstance;
  } catch {
    workerUnavailable = true;
    return null;
  }
}

/**
 * Envía una foto al Web Worker dedicado y devuelve el mapa alfa. Si el Worker falla al arrancar
 * o se cancela durante la inferencia, limpia el estado sin dejar hilos huérfanos.
 */
function runViaWorker(params: {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
  model: SmartBgModelSpec;
  providers: readonly SmartBgProvider[];
  wasmThreads: number;
  config: SmartBgRuntimeConfig;
  signal?: AbortSignal;
  onProgress?: (progress: SmartBgProgress) => void;
}): Promise<SmartBgResult> {
  const worker = acquireWorker();
  if (!worker) {
    return runSmartBgRuntime(params);
  }

  return new Promise<SmartBgResult>((resolve, reject) => {
    const id = nextRequestId++;
    let settled = false;
    let sawActivity = false;

    const cleanup = () => {
      pendingWorkerJobs.delete(id);
      worker.removeEventListener("message", onMessage);
      worker.removeEventListener("error", onError);
      params.signal?.removeEventListener("abort", onAbort);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      const cancelMsg: SmartBgWorkerRequest = { type: "cancel", id };
      worker.postMessage(cancelMsg);
      // Solo termina el Worker de golpe cuando no quedan otras solicitudes activas en paralelo.
      if (pendingWorkerJobs.size === 0) terminateWorker();
      reject(new DOMException("Recorte cancelado.", "AbortError"));
    };

    const onMessage = (event: MessageEvent<SmartBgWorkerResponse>) => {
      const msg = event.data;
      if (!msg || msg.id !== id) return;
      sawActivity = true;
      if (msg.type === "progress") {
        params.onProgress?.(msg.progress);
        return;
      }
      if (settled) return;
      settled = true;
      cleanup();
      if (msg.type === "error") {
        reject(msg.aborted ? new DOMException(msg.message, "AbortError") : Error(msg.message));
        return;
      }
      resolve({
        alpha: new Uint8ClampedArray(msg.alpha),
        width: msg.width,
        height: msg.height,
        profileId: msg.profileId,
        provider: msg.provider,
        fromCache: msg.fromCache,
        durationMs: msg.durationMs,
        quality: msg.quality,
      });
    };

    const onError = (event: ErrorEvent) => {
      if (settled) return;
      settled = true;
      cleanup();
      const failure = Error(event.message || "Error inesperado en el proceso de recorte con IA.");
      terminateWorker(failure);
      if (!sawActivity) {
        // Si el Worker ni siquiera pudo cargar (por ejemplo en un entorno restringido), cae al hilo actual.
        workerUnavailable = true;
        void runSmartBgRuntime(params).then(resolve, reject);
        return;
      }
      reject(failure);
    };

    if (params.signal?.aborted) {
      onAbort();
      return;
    }

    pendingWorkerJobs.set(id, {
      reject: (error) => {
        if (settled) return;
        settled = true;
        reject(error);
      },
      cleanup,
    });

    worker.addEventListener("message", onMessage);
    worker.addEventListener("error", onError);
    params.signal?.addEventListener("abort", onAbort, { once: true });

    // Copiamos los píxeles a un ArrayBuffer transferible para no mutar el ImageData del lienzo.
    const transferBuffer = params.rgba.buffer.slice(
      params.rgba.byteOffset,
      params.rgba.byteOffset + params.rgba.byteLength,
    ) as ArrayBuffer;
    const request: SmartBgWorkerRequest = {
      type: "run",
      id,
      rgba: transferBuffer,
      width: params.width,
      height: params.height,
      model: params.model,
      providers: params.providers,
      wasmThreads: params.wasmThreads,
      config: params.config,
    };
    worker.postMessage(request, [transferBuffer]);
  });
}

/**
 * Consulta qué perfil usará la calidad elegida en este dispositivo y si su archivo `.onnx`
 * ya se encuentra guardado en la caché local del navegador.
 */
export async function inspectSmartBgCache(
  quality: SmartBgQuality = "auto",
  explicitConfig?: SmartBgRuntimeConfig,
): Promise<SmartBgCacheStatus> {
  const device = await detectVerifiedDeviceCapabilities();
  const plan = selectSmartBgProfile(quality, device);
  const config = effectiveRuntimeConfig(explicitConfig);
  const cached = await hasCachedSmartBgModel(plan.model, config.modelBaseUrl);
  return {
    profileId: plan.profileId,
    label: plan.model.label,
    approxBytes: plan.model.approxBytes,
    cached,
    hasWebGpu: device.hasWebGpu,
    isMobile: device.isMobile,
    downgradedWithoutWebGpu: plan.downgradedWithoutWebGpu,
  };
}

/**
 * Segmenta el sujeto principal de una imagen RGBA usando ONNX Runtime Web (WebGPU con respaldo WASM).
 * Si el perfil de alta precisión (FP16) falla por memoria o compatibilidad de GPU,
 * reintenta automáticamente con el perfil compacto (uint8) antes de reportar error.
 */
export async function segmentForegroundRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: SmartBgOptions = {},
): Promise<SmartBgResult> {
  const quality = options.quality ?? "auto";
  const device = await detectVerifiedDeviceCapabilities();
  const plan = selectSmartBgProfile(quality, device);
  const config = effectiveRuntimeConfig(options.config);

  const execute = (model: SmartBgModelSpec, providers: readonly SmartBgProvider[]) =>
    config.disableWorker
      ? runSmartBgRuntime({
          rgba,
          width,
          height,
          model,
          providers,
          wasmThreads: plan.wasmThreads,
          config,
          signal: options.signal,
          onProgress: options.onProgress,
        })
      : runViaWorker({
          rgba,
          width,
          height,
          model,
          providers,
          wasmThreads: plan.wasmThreads,
          config,
          signal: options.signal,
          onProgress: options.onProgress,
        });

  try {
    // En FP16 preferimos WebGPU; si falla, el catch cae al modelo compacto seguro en WASM.
    const primaryProviders: readonly SmartBgProvider[] = plan.profileId === "high" ? ["webgpu"] : plan.providers;
    return await execute(plan.model, primaryProviders);
  } catch (error) {
    if (isSmartBgAbortError(error, options.signal)) throw error;
    if (plan.fallbackProfileId) {
      return await execute(smartBgModels[plan.fallbackProfileId], ["wasm"]);
    }
    throw error;
  }
}
