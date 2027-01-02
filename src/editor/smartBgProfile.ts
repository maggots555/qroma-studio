/**
 * Niveles de precisión disponibles para quitar fondos complejos con IA local.
 * - "auto": elige el perfil óptimo según dispositivo, memoria y WebGPU.
 * - "fast": prioriza descarga ligera y menor RAM (modelo cuantizado uint8 de ~44 MB).
 * - "high": prioriza fidelidad de borde en escritorio (modelo FP16 de ~88 MB).
 */
export const smartBgQualities = ["auto", "fast", "high"] as const;
export type SmartBgQuality = (typeof smartBgQualities)[number];

/** Identificadores internos de los dos perfiles de modelo instalados bajo demanda. */
export type SmartBgProfileId = "compact" | "high";

/** Proveedores de ejecución admitidos por ONNX Runtime Web en el navegador. */
export type SmartBgProvider = "webgpu" | "wasm";

/** Ficha técnica inmutable de un modelo ONNX de recorte local compatible con licencia MIT. */
export type SmartBgModelSpec = {
  /** Clave interna del perfil ("compact" o "high"). */
  readonly id: SmartBgProfileId;
  /** Etiqueta legible para mostrar en la interfaz del diálogo Retocar. */
  readonly label: string;
  /** Nombre estable del archivo usado tanto en Cache API como en la caché local del MCP. */
  readonly fileName: string;
  /** URL pública oficial para descarga bajo demanda (modelo Open RMBG bajo Apache-2.0, fijada a commit SHA). */
  readonly url: string;
  /** Resumen criptográfico SHA-256 en hexadecimal (64 car.) del archivo LFS oficial para verificar integridad. */
  readonly sha256: string;
  /** Licencia verificada compatible con proyectos MIT. */
  readonly license: "Apache-2.0";
  /** Peso aproximado en bytes para informar al usuario antes o durante la descarga. */
  readonly approxBytes: number;
  /** Nombre exacto del tensor de entrada en el grafo ONNX. */
  readonly inputName: string;
  /** Nombre exacto del tensor de salida en el grafo ONNX. */
  readonly outputName: string;
  /** Lado cuadrado en píxeles que exige el grafo ONNX (`[1, 3, inputSize, inputSize]`). */
  readonly inputSize: number;
  /** Factor de escalado de píxeles [0..255] -> [0..1]. */
  readonly rescale: number;
  /** Normalización opcional por canal RGB (null cuando el modelo espera [0..1] directos). */
  readonly normalize: {
    readonly mean: readonly [number, number, number];
    readonly std: readonly [number, number, number];
  } | null;
};

/** Revisión de commit inmutable en `onnx-community/ormbg-ONNX` para evitar descargas desde la rama mutable `main`. */
export const SMART_BG_HF_REVISION = "034e2d884afbab897e10e78fc5bb566b29533fd6";

/**
 * Catálogo de modelos de segmentación local usados por Qroma Studio.
 * Ambos provienen de `onnx-community/ormbg-ONNX` (licencia Apache-2.0, 100 % compatible con MIT)
 * fijados a un commit inmutable y verificados por SHA-256 para proteger la integridad sin terceros.
 */
export const smartBgModels: Record<SmartBgProfileId, SmartBgModelSpec> = {
  compact: {
    id: "compact",
    label: "Compacto (44 MB)",
    fileName: "ormbg-quantized.onnx",
    url: `https://huggingface.co/onnx-community/ormbg-ONNX/resolve/${SMART_BG_HF_REVISION}/onnx/model_quantized.onnx`,
    sha256: "ffbcae62a7b675d616e64cb392ee028786c4cf74f83596590fba13733ef00171",
    license: "Apache-2.0",
    approxBytes: 44_315_205,
    inputName: "pixel_values",
    outputName: "alphas",
    inputSize: 1024,
    rescale: 1 / 255,
    normalize: null,
  },
  high: {
    id: "high",
    label: "Alta precisión (88 MB)",
    fileName: "ormbg-fp16.onnx",
    url: `https://huggingface.co/onnx-community/ormbg-ONNX/resolve/${SMART_BG_HF_REVISION}/onnx/model_fp16.onnx`,
    sha256: "06e4236d2c2fae771f56b6e4723b6ed870a554b661ea4da4a74f650bbd53cf57",
    license: "Apache-2.0",
    approxBytes: 88_117_930,
    inputName: "pixel_values",
    outputName: "alphas",
    inputSize: 1024,
    rescale: 1 / 255,
    normalize: null,
  },
};

/** Nombre del almacén persistente en Cache API donde el navegador guarda los archivos .onnx. */
export const SMART_BG_CACHE_NAME = "qroma-smart-bg-models-v1";

/** Lado máximo de la máscara de trabajo en dispositivos móviles o con poca RAM (en píxeles). */
export const MOBILE_RETOUCH_MAX_SIDE = 1024;

/** Lado máximo de la máscara de trabajo en escritorio (en píxeles, coincide con retouchLimits.maxSide). */
export const DESKTOP_RETOUCH_MAX_SIDE = 2000;

/** Capacidades medidas del dispositivo para elegir resolución, hilos y variante de modelo. */
export type DeviceCapabilities = {
  /** true si el navegador expone WebGPU (`navigator.gpu`). */
  hasWebGpu: boolean;
  /** true si es teléfono/tableta táctil o pantalla estrecha. */
  isMobile: boolean;
  /** Memoria RAM aproximada reportada por `navigator.deviceMemory` en GB (undefined si el navegador no la expone). */
  deviceMemoryGb?: number;
  /** Núcleos lógicos reportados por `navigator.hardwareConcurrency`. */
  hardwareConcurrency: number;
  /** true si la página está aislada (COOP/COEP) y permite SharedArrayBuffer para varios hilos WASM. */
  crossOriginIsolated: boolean;
};

/** Plan concreto de ejecución elegido para una llamada de recorte por IA local. */
export type SmartBgExecutionPlan = {
  /** Perfil principal seleccionado ("compact" o "high"). */
  profileId: SmartBgProfileId;
  /** Especificación completa del modelo principal. */
  model: SmartBgModelSpec;
  /** Perfil de respaldo si el modelo principal falla por falta de memoria o soporte. */
  fallbackProfileId: SmartBgProfileId | null;
  /** Orden de proveedores a intentar en ONNX Runtime Web. */
  providers: readonly SmartBgProvider[];
  /** Número seguro de hilos WASM (1 sin aislamiento COOP/COEP; 2..4 con aislamiento). */
  wasmThreads: number;
  /** Lado máximo recomendado en píxeles para la máscara interactiva en este dispositivo. */
  maxMaskSide: number;
  /** true cuando se pidió "high" pero sin WebGPU se protegió la memoria WASM usando el modelo compacto. */
  downgradedWithoutWebGpu: boolean;
};

let cachedWebGpuAdapterPromise: Promise<boolean> | null = null;

/**
 * Comprueba de forma asíncrona si el navegador tiene un adaptador WebGPU realmente utilizable.
 * En Linux o equipos con drivers bloqueados, `navigator.gpu` puede existir aunque `requestAdapter()` devuelva null.
 */
export function probeWebGpuAdapter(): Promise<boolean> {
  if (cachedWebGpuAdapterPromise) return cachedWebGpuAdapterPromise;
  const nav = typeof navigator === "undefined"
    ? undefined
    : (navigator as Navigator & { gpu?: { requestAdapter?: () => Promise<unknown> } });
  if (!nav?.gpu || typeof nav.gpu.requestAdapter !== "function") {
    cachedWebGpuAdapterPromise = Promise.resolve(false);
    return cachedWebGpuAdapterPromise;
  }
  cachedWebGpuAdapterPromise = nav.gpu
    .requestAdapter()
    .then((adapter) => Boolean(adapter))
    .catch(() => false);
  return cachedWebGpuAdapterPromise;
}

/**
 * Devuelve las capacidades del dispositivo confirmando si existe adaptador WebGPU real.
 */
export async function detectVerifiedDeviceCapabilities(): Promise<DeviceCapabilities> {
  const base = detectDeviceCapabilities();
  if (!base.hasWebGpu) return base;
  const realWebGpu = await probeWebGpuAdapter();
  return { ...base, hasWebGpu: realWebGpu };
}

/**
 * Lee de forma segura las capacidades del navegador actual sin depender de APIs exclusivas de ventana.
 * Funciona tanto en el hilo principal, dentro de un Web Worker o en entornos Node de prueba.
 */
export function detectDeviceCapabilities(): DeviceCapabilities {
  const nav = typeof navigator === "undefined"
    ? undefined
    : (navigator as Navigator & { gpu?: unknown; deviceMemory?: number; maxTouchPoints?: number });
  const win = typeof window === "undefined" ? undefined : window;

  const hasWebGpu = Boolean(nav && "gpu" in nav && nav.gpu);
  const deviceMemoryGb = typeof nav?.deviceMemory === "number" && Number.isFinite(nav.deviceMemory)
    ? nav.deviceMemory
    : undefined;
  const hardwareConcurrency = typeof nav?.hardwareConcurrency === "number" && nav.hardwareConcurrency > 0
    ? nav.hardwareConcurrency
    : 2;
  const crossOriginIsolated = typeof globalThis.crossOriginIsolated === "boolean"
    ? globalThis.crossOriginIsolated
    : false;

  // Detecta móvil por puntero grueso, viewport estrecho o agente táctil, evitando falsos positivos en laptops táctiles.
  const narrowScreen = Boolean(win && Math.min(win.innerWidth, win.screen?.width || win.innerWidth) <= 820);
  const coarsePointer = Boolean(win?.matchMedia?.("(pointer: coarse)").matches);
  const mobileUa = Boolean(nav?.userAgent && /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent));
  const isMobile = mobileUa || (coarsePointer && narrowScreen);

  return {
    hasWebGpu,
    isMobile,
    deviceMemoryGb,
    hardwareConcurrency,
    crossOriginIsolated,
  };
}

/**
 * Devuelve el lado máximo recomendado en píxeles para la máscara de retoque según el dispositivo.
 * En teléfonos o equipos con <= 4 GB de RAM limita a 1024 px para reducir el consumo de memoria 4x.
 */
export function retouchMaxSideForDevice(device: DeviceCapabilities = detectDeviceCapabilities()): number {
  const lowMemory = device.deviceMemoryGb !== undefined && device.deviceMemoryGb <= 4;
  return device.isMobile || lowMemory ? MOBILE_RETOUCH_MAX_SIDE : DESKTOP_RETOUCH_MAX_SIDE;
}

/**
 * Elige qué variante del modelo ONNX, qué proveedores y cuántos hilos WASM usar según
 * la calidad pedida y las capacidades reales del dispositivo.
 */
export function selectSmartBgProfile(
  quality: SmartBgQuality = "auto",
  device: DeviceCapabilities = detectDeviceCapabilities(),
): SmartBgExecutionPlan {
  const lowMemory = device.deviceMemoryGb !== undefined && device.deviceMemoryGb < 6;
  const canUseHighAuto = !device.isMobile && device.hasWebGpu && !lowMemory;

  let profileId: SmartBgProfileId;
  let downgradedWithoutWebGpu = false;
  if (quality === "fast") {
    profileId = "compact";
  } else if (quality === "high") {
    // El modelo FP16 (88 MB) corre en VRAM con WebGPU; en WASM puro de 32 bits puede agotar memoria,
    // así que sin WebGPU protegemos la pestaña bajando al modelo compacto (44 MB).
    if (device.hasWebGpu) {
      profileId = "high";
    } else {
      profileId = "compact";
      downgradedWithoutWebGpu = true;
    }
  } else {
    profileId = canUseHighAuto ? "high" : "compact";
  }

  // En equipos sin WebGPU se evita solicitar WebGPU innecesariamente; con WebGPU queda respaldo WASM.
  const providers: readonly SmartBgProvider[] = device.hasWebGpu ? ["webgpu", "wasm"] : ["wasm"];

  // Sin SharedArrayBuffer (crossOriginIsolated=false), ONNX Runtime Web debe correr con 1 hilo WASM.
  const wasmThreads = device.crossOriginIsolated
    ? Math.max(2, Math.min(4, Math.floor(device.hardwareConcurrency / 2) || 2))
    : 1;

  return {
    profileId,
    model: smartBgModels[profileId],
    fallbackProfileId: profileId === "high" ? "compact" : null,
    providers,
    wasmThreads,
    maxMaskSide: retouchMaxSideForDevice(device),
    downgradedWithoutWebGpu,
  };
}

/**
 * Calcula la URL desde la cual descargar un modelo ONNX.
 * Si el entorno (por ejemplo el servidor MCP local o pruebas E2E) define una base propia,
 * se sirve el archivo desde esa ruta local en lugar de salir a internet.
 */
export function resolveSmartBgModelUrl(model: SmartBgModelSpec, overrideBaseUrl?: string): string {
  if (overrideBaseUrl) {
    const clean = overrideBaseUrl.replace(/\/+$/, "");
    return `${clean}/${model.fileName}`;
  }
  return model.url;
}

/**
 * Devuelve la ruta base donde viven los archivos `.wasm` y `.mjs` de onnxruntime-web.
 * Respeta `QROMA_BASE` cuando Qroma se despliega en una subruta y produce URL absoluta en el navegador
 * para que funcione sin ambigüedades tanto en el hilo principal como dentro de un Web Worker.
 */
export function resolveOrtWasmBaseUrl(overrideBaseUrl?: string): string {
  const siteBase = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL || "/";
  const defaultPath = `${siteBase.endsWith("/") ? siteBase : `${siteBase}/`}ort/`;
  const raw = overrideBaseUrl
    ? (overrideBaseUrl.endsWith("/") ? overrideBaseUrl : `${overrideBaseUrl}/`)
    : defaultPath;
  if (/^https?:\/\//i.test(raw)) return raw;
  const origin = typeof location !== "undefined" ? location.origin : "";
  if (origin && origin !== "null") {
    return new URL(raw, origin).href;
  }
  return raw;
}

/**
 * Formatea una cantidad de bytes en megabytes legibles para avisos de descarga al usuario.
 */
export function formatMegabytes(bytes: number): string {
  const mb = Math.max(0, bytes) / (1024 * 1024);
  return `${mb.toFixed(mb >= 10 ? 0 : 1)} MB`;
}
