import {
  SMART_BG_CACHE_NAME,
  resolveSmartBgModelUrl,
  type SmartBgModelSpec,
} from "./smartBgProfile";

/** Datos de avance emitidos durante la descarga o lectura desde caché de un archivo .onnx. */
export type SmartBgDownloadProgress = {
  /** Etapa actual: lectura rápida en caché o descarga HTTP por red. */
  phase: "loading-cache" | "downloading";
  /** Bytes recibidos hasta el momento. */
  loadedBytes: number;
  /** Total de bytes esperado (del encabezado Content-Length o peso aproximado de la ficha). */
  totalBytes: number;
  /** Porcentaje acotado de 0 a 100. */
  percent: number;
};

/** Resultado de obtener los bytes del modelo ONNX listo para crear una sesión. */
export type LoadedSmartBgModel = {
  /** Contenido binario completo del archivo `.onnx`. */
  bytes: Uint8Array;
  /** true cuando provino de la caché local del navegador sin volver a descargarse. */
  fromCache: boolean;
  /** URL efectiva desde donde se consultó o descargó el archivo. */
  url: string;
};

/** Abre de forma segura la Cache API del navegador; devuelve null si el entorno no la expone. */
async function openModelCache(): Promise<Cache | null> {
  if (typeof caches === "undefined" || typeof caches.open !== "function") return null;
  try {
    return await caches.open(SMART_BG_CACHE_NAME);
  } catch {
    // Algunos contextos privados o bloqueados restringen Cache API; la descarga en memoria sigue funcionando.
    return null;
  }
}

/** Verifica si el señalador de cancelación se disparó y lanza AbortError estándar. */
function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  const reason = signal.reason;
  if (reason instanceof Error) throw reason;
  throw new DOMException("Operación cancelada por la persona.", "AbortError");
}

/** Comprueba si una variante del modelo ONNX ya está guardada en la caché persistente del navegador. */
export async function hasCachedSmartBgModel(
  model: SmartBgModelSpec,
  overrideBaseUrl?: string,
): Promise<boolean> {
  const cache = await openModelCache();
  if (!cache) return false;
  const url = resolveSmartBgModelUrl(model, overrideBaseUrl);
  try {
    return Boolean(await cache.match(url));
  } catch {
    return false;
  }
}

/** Elimina todos los modelos `.onnx` guardados en la caché local del navegador. */
export async function clearSmartBgModelCache(): Promise<void> {
  if (typeof caches === "undefined" || typeof caches.delete !== "function") return;
  try {
    await caches.delete(SMART_BG_CACHE_NAME);
  } catch {
    // Si el navegador bloquea Cache API no hay archivos locales que limpiar.
  }
}

/**
 * Combina una lista de fragmentos `Uint8Array` en un único búfer continuo sin copias innecesarias.
 */
function concatChunks(chunks: readonly Uint8Array[], totalLength: number): Uint8Array<ArrayBuffer> {
  const merged = new Uint8Array(new ArrayBuffer(totalLength));
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

/**
 * Calcula el resumen SHA-256 en hexadecimal minúscula usando Web Crypto API (`crypto.subtle`).
 * Devuelve `null` únicamente si el contexto de ejecución no expone `crypto.subtle` (p. ej. HTTP sin TLS).
 */
export async function computeSha256Hex(bytes: Uint8Array): Promise<string | null> {
  if (typeof globalThis.crypto?.subtle?.digest !== "function") return null;
  // Crea una vista acotada de ArrayBuffer para compatibilidad estricta con BufferSource en TS 6.
  const slice = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? (bytes.buffer as ArrayBuffer)
    : bytes.slice().buffer;
  const digest = await globalThis.crypto.subtle.digest("SHA-256", slice);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Verifica que los bytes coincidan con el SHA-256 esperado cuando la plataforma expone `crypto.subtle`. */
async function matchesModelSha256(bytes: Uint8Array, expectedSha256: string): Promise<boolean> {
  const actual = await computeSha256Hex(bytes);
  if (actual === null) return true;
  return actual === expectedSha256.toLowerCase();
}

/**
 * Obtiene los bytes del modelo `.onnx` desde la caché local o lo descarga por streaming bajo demanda,
 * reportando progreso real, verificando su integridad SHA-256 en descargas oficiales y respetando `AbortSignal`.
 */
export async function loadSmartBgModelBytes(
  model: SmartBgModelSpec,
  options: {
    overrideBaseUrl?: string;
    signal?: AbortSignal;
    onProgress?: (progress: SmartBgDownloadProgress) => void;
    fetchImpl?: typeof fetch;
    /** Por defecto verifica SHA-256 siempre que se descargue desde la URL oficial (sin `overrideBaseUrl`). */
    verifyIntegrity?: boolean;
  } = {},
): Promise<LoadedSmartBgModel> {
  const { overrideBaseUrl, signal, onProgress, fetchImpl = fetch } = options;
  const shouldVerify = options.verifyIntegrity ?? (!overrideBaseUrl && Boolean(model.sha256));
  throwIfAborted(signal);

  const url = resolveSmartBgModelUrl(model, overrideBaseUrl);
  const cache = await openModelCache();

  // 1. Intenta recuperar desde la caché persistente para evitar volver a bajar 44–88 MB.
  if (cache) {
    try {
      const cached = await cache.match(url);
      if (cached) {
        const buffer = await cached.arrayBuffer();
        throwIfAborted(signal);
        if (buffer.byteLength > 0) {
          const cachedBytes = new Uint8Array(buffer);
          // Si la copia cacheada se corrompió, la elimina y re-descarga limpia desde la red.
          if (shouldVerify && !(await matchesModelSha256(cachedBytes, model.sha256))) {
            await cache.delete(url).catch(() => {});
          } else {
            onProgress?.({
              phase: "loading-cache",
              loadedBytes: cachedBytes.byteLength,
              totalBytes: cachedBytes.byteLength,
              percent: 100,
            });
            return { bytes: cachedBytes, fromCache: true, url };
          }
        }
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      // Si la entrada cacheada falló al leerse, se re-descarga limpia desde la red.
    }
  }

  // 2. Descarga bajo demanda con lectura por fragmentos para mostrar avance real en la interfaz.
  const response = await fetchImpl(url, { signal });
  if (!response.ok) {
    throw Error(`No se pudo descargar el modelo de recorte (${response.status} ${response.statusText || "error HTTP"}).`);
  }

  const headerLength = Number(response.headers.get("content-length"));
  const expectedTotal = Number.isFinite(headerLength) && headerLength > 0 ? headerLength : model.approxBytes;
  onProgress?.({
    phase: "downloading",
    loadedBytes: 0,
    totalBytes: expectedTotal,
    percent: 0,
  });

  let bytes: Uint8Array<ArrayBuffer>;
  if (response.body && typeof response.body.getReader === "function") {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    try {
      while (true) {
        throwIfAborted(signal);
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          chunks.push(value);
          loaded += value.byteLength;
          const total = Math.max(expectedTotal, loaded);
          onProgress?.({
            phase: "downloading",
            loadedBytes: loaded,
            totalBytes: total,
            percent: Math.min(99, Math.round((loaded / total) * 100)),
          });
        }
      }
    } catch (error) {
      await reader.cancel().catch(() => {});
      throw error;
    }
    throwIfAborted(signal);
    bytes = concatChunks(chunks, loaded);
  } else {
    const buffer = await response.arrayBuffer();
    throwIfAborted(signal);
    bytes = new Uint8Array(buffer);
  }

  if (bytes.byteLength === 0) {
    throw Error("El archivo del modelo de recorte llegó vacío.");
  }

  // Verifica la integridad SHA-256 antes de confirmar o guardar en Cache API.
  if (shouldVerify) {
    throwIfAborted(signal);
    const valid = await matchesModelSha256(bytes, model.sha256);
    if (!valid) {
      throw Error("La verificación de integridad SHA-256 del modelo de recorte falló. Reintenta la descarga.");
    }
  }

  onProgress?.({
    phase: "downloading",
    loadedBytes: bytes.byteLength,
    totalBytes: bytes.byteLength,
    percent: 100,
  });

  // 3. Guarda en Cache API únicamente cuando la descarga terminó íntegra y sin cancelación.
  if (cache) {
    try {
      const storable = new Response(bytes, {
        status: 200,
        headers: {
          "Content-Type": "application/octet-stream",
          "Content-Length": String(bytes.byteLength),
        },
      });
      await cache.put(url, storable);
    } catch {
      // Si la cuota del navegador está llena, la sesión igual corre con los bytes en memoria.
    }
  }

  return { bytes, fromCache: false, url };
}
