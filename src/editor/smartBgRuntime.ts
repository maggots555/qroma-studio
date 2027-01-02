import { loadSmartBgModelBytes } from "./smartBgCache";
import {
  resolveOrtWasmBaseUrl,
  type SmartBgModelSpec,
  type SmartBgProfileId,
  type SmartBgProvider,
} from "./smartBgProfile";
import {
  evaluateCutoutQuality,
  matteTensorToAlpha,
  rgbaToModelTensor,
  type CutoutQualitySummary,
} from "./smartBgTensor";

type OrtModule = typeof import("onnxruntime-web/webgpu");
type OrtSession = Awaited<ReturnType<OrtModule["InferenceSession"]["create"]>>;

/** Configuración opcional que puede inyectar el servidor MCP o una prueba E2E. */
export type SmartBgRuntimeConfig = {
  /** Base URL local para los archivos `.onnx` (ej. `"https://qroma.local/models"`). */
  modelBaseUrl?: string;
  /** Base URL local para los archivos `.wasm`/`.mjs` de ONNX Runtime (ej. `"https://qroma.local/ort/"`). */
  wasmBaseUrl?: string;
  /** Si es true, omite el Web Worker y corre directamente en el hilo actual. */
  disableWorker?: boolean;
};

/** Etapas de progreso reportadas al diálogo de retoque mientras se prepara y ejecuta la IA. */
export type SmartBgProgress = {
  phase: "checking" | "downloading" | "loading-cache" | "initializing" | "segmenting";
  percent: number | null;
  loadedBytes?: number;
  totalBytes?: number;
  profileId: SmartBgProfileId;
  provider?: SmartBgProvider;
};

/** Resultado devuelto tras segmentar el sujeto principal de una fotografía. */
export type SmartBgResult = {
  /** Canal alfa resultante (`width * height` bytes, 0 = fondo, 255 = sujeto). */
  alpha: Uint8ClampedArray;
  /** Ancho de la máscara producida en píxeles. */
  width: number;
  /** Alto de la máscara producida en píxeles. */
  height: number;
  /** Perfil del modelo efectivamente ejecutado. */
  profileId: SmartBgProfileId;
  /** Proveedor real usado por ONNX Runtime (`webgpu` o `wasm`). */
  provider: SmartBgProvider;
  /** true si el modelo `.onnx` salió de caché sin descarga por red. */
  fromCache: boolean;
  /** Tiempo total de inferencia y preparación en milisegundos. */
  durationMs: number;
  /** Resumen de proporción de sujeto para advertir si el recorte salió vacío o completo. */
  quality: CutoutQualitySummary;
};

type CachedSession = {
  key: string;
  session: OrtSession;
  provider: SmartBgProvider;
};

let cachedSession: CachedSession | null = null;
let webGpuMarkedUnsupported = false;

/** Lanza AbortError si el usuario canceló la operación. */
function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  const reason = signal.reason;
  if (reason instanceof Error) throw reason;
  throw new DOMException("Recorte cancelado.", "AbortError");
}

/**
 * Extrae el tamaño espacial `[H, W]` esperado por el tensor de entrada del grafo ONNX.
 * Si el grafo tiene ejes dinámicos o no expone metadatos, usa el tamaño declarado en la ficha.
 */
function resolveSessionInputSize(session: OrtSession, fallbackSize: number): number {
  const metaList = (session as unknown as { inputMetadata?: Array<{ shape?: Array<number | string> }> }).inputMetadata;
  const shape = metaList?.[0]?.shape;
  const h = shape?.[2];
  const w = shape?.[3];
  if (typeof h === "number" && typeof w === "number" && h > 0 && h === w) {
    return h;
  }
  return fallbackSize;
}

/**
 * Libera la sesión ONNX retenida en memoria (GPU/WASM) al cambiar de variante de modelo
 * o cuando el sistema solicita vaciar recursos.
 */
export async function releaseSmartBgSession(): Promise<void> {
  if (!cachedSession) return;
  const active = cachedSession;
  cachedSession = null;
  try {
    await active.session.release();
  } catch {
    // Algunos drivers WebGPU liberan el contexto antes de release(); no bloquea la limpieza.
  }
}

/**
 * Carga el módulo `onnxruntime-web/webgpu` bajo demanda y apunta `wasmPaths` al servidor local
 * de Qroma (respetando `QROMA_BASE` o la ruta local inyectada por el MCP).
 */
async function loadOrtModule(wasmThreads: number, wasmBaseUrl?: string): Promise<OrtModule> {
  const ort = await import("onnxruntime-web/webgpu");
  ort.env.wasm.wasmPaths = resolveOrtWasmBaseUrl(wasmBaseUrl);
  ort.env.wasm.numThreads = wasmThreads;
  // Qroma ya ejecuta la sesión dentro de su propio Web Worker dedicado.
  ort.env.wasm.proxy = false;
  return ort;
}

/**
 * Filtra la lista de proveedores pedidos según si WebGPU ya falló en esta sesión.
 * Si se pidió exclusivamente `["webgpu"]` (por ejemplo el perfil `high` FP16 de 88 MB) y WebGPU
 * ya está marcado como no disponible, devuelve `[]` en lugar de caer silenciosamente a WASM
 * para que `smartBgEngine.ts` degrade al modelo compacto de 44 MB.
 */
export function resolveEffectiveSmartBgProviders(
  providers: readonly SmartBgProvider[],
  webGpuUnsupported: boolean,
): SmartBgProvider[] {
  return webGpuUnsupported
    ? providers.filter((provider) => provider !== "webgpu")
    : [...providers];
}

/** Libera todos los tensores ONNX de un mapa de salida ignorando errores de drivers ya cerrados. */
function disposeTensorMap(
  outputs: Record<string, { dispose?: () => void }> | undefined,
): void {
  if (!outputs) return;
  for (const tensor of Object.values(outputs)) {
    try {
      tensor.dispose?.();
    } catch {
      // Algunos backends WebGPU liberan el búfer antes; no debe ocultar el error original.
    }
  }
}

/**
 * Obtiene o inicializa la sesión ONNX probando WebGPU primero y cayendo a WASM solo si
 * el llamador incluyó `"wasm"` como proveedor permitido.
 */
async function getOrCreateSession(
  ort: OrtModule,
  modelUrl: string,
  bytes: Uint8Array,
  providers: readonly SmartBgProvider[],
): Promise<{ session: OrtSession; provider: SmartBgProvider }> {
  const ordered = resolveEffectiveSmartBgProviders(providers, webGpuMarkedUnsupported);
  if (!ordered.length) {
    throw Error("WebGPU no está disponible en esta sesión; se requiere un perfil compatible con WebAssembly.");
  }

  for (const provider of ordered) {
    const key = `${modelUrl}|${provider}`;
    if (cachedSession?.key === key) {
      return { session: cachedSession.session, provider: cachedSession.provider };
    }
  }

  await releaseSmartBgSession();

  let lastError: unknown;
  for (const provider of ordered) {
    try {
      const session = await ort.InferenceSession.create(bytes, {
        executionProviders: [provider],
        graphOptimizationLevel: "all",
      });
      cachedSession = { key: `${modelUrl}|${provider}`, session, provider };
      return { session, provider };
    } catch (error) {
      lastError = error;
      if (provider === "webgpu") {
        // Evita reintentar WebGPU en la misma sesión si el adaptador del sistema falló al compilar el grafo.
        webGpuMarkedUnsupported = true;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : Error("No se pudo iniciar el motor ONNX en WebGPU ni en WebAssembly.");
}

/**
 * Ejecuta todo el ciclo de segmentación de sujeto sobre un búfer RGBA (descarga/caché,
 * preprocesado bilineal a tensor NCHW, inferencia ONNX con fallback WebGPU -> WASM y postprocesado).
 */
export async function runSmartBgRuntime(params: {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
  model: SmartBgModelSpec;
  providers: readonly SmartBgProvider[];
  wasmThreads: number;
  config?: SmartBgRuntimeConfig;
  signal?: AbortSignal;
  onProgress?: (progress: SmartBgProgress) => void;
}): Promise<SmartBgResult> {
  const { rgba, width, height, model, providers, wasmThreads, config, signal, onProgress } = params;
  const startedAt = performance.now();

  throwIfAborted(signal);
  onProgress?.({ phase: "checking", percent: null, profileId: model.id });

  const loaded = await loadSmartBgModelBytes(model, {
    overrideBaseUrl: config?.modelBaseUrl,
    signal,
    onProgress: (download) => {
      onProgress?.({
        phase: download.phase,
        percent: download.percent,
        loadedBytes: download.loadedBytes,
        totalBytes: download.totalBytes,
        profileId: model.id,
      });
    },
  });

  throwIfAborted(signal);
  onProgress?.({ phase: "initializing", percent: null, profileId: model.id });

  const ort = await loadOrtModule(wasmThreads, config?.wasmBaseUrl);
  throwIfAborted(signal);

  const { session, provider } = await getOrCreateSession(
    ort,
    loaded.url,
    loaded.bytes,
    providers,
  );
  throwIfAborted(signal);

  onProgress?.({ phase: "segmenting", percent: null, profileId: model.id, provider });

  const inputSize = resolveSessionInputSize(session, model.inputSize);
  const tensorData = rgbaToModelTensor(rgba, width, height, inputSize, {
    rescale: model.rescale,
    normalize: model.normalize,
  });
  throwIfAborted(signal);

  const inputName = session.inputNames[0] ?? model.inputName;
  const outputName = session.outputNames[0] ?? model.outputName;
  const inputTensor = new ort.Tensor("float32", tensorData, [1, 3, inputSize, inputSize]);

  let outputs: Record<string, { data: unknown; dims: readonly number[]; dispose?: () => void }> | undefined;
  let activeProvider: SmartBgProvider = provider;
  try {
    try {
      outputs = await session.run({ [inputName]: inputTensor }) as typeof outputs;
    } catch (error) {
      // Si WebGPU falló durante la inferencia (por ejemplo pérdida de dispositivo), reintenta una vez en WASM.
      if (provider === "webgpu" && providers.includes("wasm")) {
        throwIfAborted(signal);
        webGpuMarkedUnsupported = true;
        await releaseSmartBgSession();
        throwIfAborted(signal);
        const wasmSession = await getOrCreateSession(ort, loaded.url, loaded.bytes, ["wasm"]);
        activeProvider = "wasm";
        outputs = await wasmSession.session.run({ [inputName]: inputTensor }) as typeof outputs;
      } else {
        throw error;
      }
    }

    throwIfAborted(signal);
    return finalizeOutputs(outputs!, outputName, inputSize, width, height, model.id, activeProvider, loaded.fromCache, startedAt);
  } finally {
    // Libera siempre tanto el tensor de entrada como cualquier tensor de salida pendiente (incluso ante cancelación).
    disposeTensorMap(outputs);
    try {
      inputTensor.dispose?.();
    } catch {
      // No oculta errores previos si el driver GPU ya descartó el recurso.
    }
  }
}

/**
 * Extrae el tensor de salida del diccionario de ONNX Runtime, libera los tensores de GPU si existen
 * y devuelve la máscara alfa reescalada a las dimensiones exactas de la foto.
 */
function finalizeOutputs(
  outputs: Record<string, { data: unknown; dims: readonly number[]; dispose?: () => void }>,
  outputName: string,
  fallbackSize: number,
  dstWidth: number,
  dstHeight: number,
  profileId: SmartBgProfileId,
  provider: SmartBgProvider,
  fromCache: boolean,
  startedAt: number,
): SmartBgResult {
  try {
    const firstKey = Object.keys(outputs)[0];
    const outputTensor = outputs[outputName] ?? (firstKey ? outputs[firstKey] : undefined);
    if (!outputTensor) {
      throw Error("El modelo ONNX no devolvió ningún tensor de máscara.");
    }

    const dims = outputTensor.dims;
    const matteHeight = dims.length >= 2 ? Number(dims[dims.length - 2]) || fallbackSize : fallbackSize;
    const matteWidth = dims.length >= 1 ? Number(dims[dims.length - 1]) || fallbackSize : fallbackSize;
    const rawValues = outputTensor.data as ArrayLike<number>;
    const alpha = matteTensorToAlpha(rawValues, matteWidth, matteHeight, dstWidth, dstHeight);

    return {
      alpha,
      width: dstWidth,
      height: dstHeight,
      profileId,
      provider,
      fromCache,
      durationMs: Math.round(performance.now() - startedAt),
      quality: evaluateCutoutQuality(alpha),
    };
  } finally {
    // Libera explícitamente la memoria de los tensores de salida (importante en WebGPU) incluso si falla el postprocesado.
    disposeTensorMap(outputs);
  }
}
