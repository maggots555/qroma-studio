import { createHash, randomBytes } from "node:crypto";
import { createWriteStream, existsSync } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { smartBgModels } from "../src/editor/smartBgProfile.ts";
import { ortMimeType, ortRuntimeFiles } from "./vite-ort-wasm.mjs";

const rootDir = fileURLToPath(new URL("..", import.meta.url));
const ortDistDir = join(rootDir, "node_modules", "onnxruntime-web", "dist");
const ortRuntimeSet = new Set(ortRuntimeFiles);

/** Mapa estricto de archivos `.onnx` permitidos -> ficha del modelo (evita cualquier salto de ruta). */
const allowedModels = new Map(
  Object.values(smartBgModels).map((spec) => [spec.fileName, spec]),
);

const inflightDownloads = new Map();

/**
 * Devuelve la carpeta persistente en disco donde el servidor MCP y la CLI guardan los modelos `.onnx`
 * descargados bajo demanda, para no bajarlos de nuevo entre llamadas ni guardarlos en Git.
 */
export function resolveModelCacheDir() {
  const custom = process.env.QROMA_MODEL_CACHE_DIR?.trim();
  if (custom) return custom;
  return join(homedir(), ".cache", "qroma-studio", "models");
}

/**
 * Devuelve la ruta local de un archivo del runtime WASM de `onnxruntime-web` si está en la lista blanca.
 */
export function resolveOrtDistFile(fileName) {
  if (!ortRuntimeSet.has(fileName)) return null;
  const fullPath = join(ortDistDir, fileName);
  return existsSync(fullPath) ? fullPath : null;
}

/** Crea un error de cancelación coherente cuando un llamador aborta su propia espera. */
function abortDownloadError(signal) {
  if (signal?.reason instanceof Error) return signal.reason;
  const error = Error("Descarga del modelo ONNX cancelada.");
  error.name = "AbortError";
  return error;
}

/**
 * Permite que cada solicitud concurrente cancele su propia espera sobre una descarga compartida
 * sin abortar a otros llamadores activos; solo cancela la descarga de red cuando ya no queda
 * ningún suscriptor esperando ese archivo.
 */
function attachSubscriber(entry, signal) {
  if (signal?.aborted) {
    return Promise.reject(abortDownloadError(signal));
  }
  entry.waiters += 1;
  return new Promise((resolve, reject) => {
    let settled = false;
    const detach = () => {
      if (settled) return false;
      settled = true;
      signal?.removeEventListener("abort", onAbort);
      entry.waiters = Math.max(0, entry.waiters - 1);
      return true;
    };
    const onAbort = () => {
      if (!detach()) return;
      // Solo corta la descarga compartida en red si este era el último llamador vivo.
      if (entry.waiters === 0) entry.controller.abort();
      reject(abortDownloadError(signal));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    entry.promise.then(
      (value) => {
        if (detach()) resolve(value);
      },
      (error) => {
        if (detach()) reject(error);
      },
    );
  });
}

/**
 * Verifica que `fileName` pertenezca al catálogo oficial de modelos de recorte y devuelve su ruta
 * local en caché, descargándolo de forma atómica y validando su SHA-256 en streaming la primera vez.
 *
 * @param {string} fileName Nombre del modelo dentro del catálogo oficial.
 * @param {AbortSignal} [signal] Señal opcional para cancelar la espera de esta solicitud.
 * @param {{ verifyIntegrity?: boolean }} [options] Opciones internas (por defecto siempre verifica SHA-256).
 */
export async function ensureCachedOnnxModel(fileName, signal, options = {}) {
  const { verifyIntegrity = true } = options;
  const spec = allowedModels.get(fileName);
  if (!spec) {
    throw Error(`Modelo ONNX «${fileName}» no permitido.`);
  }
  if (signal?.aborted) throw abortDownloadError(signal);

  const cacheDir = resolveModelCacheDir();
  const targetPath = join(cacheDir, spec.fileName);

  // Si el archivo ya existe con contenido real en caché, se reutiliza al instante sin red.
  try {
    const info = await stat(targetPath);
    if (info.isFile() && info.size > 0) return targetPath;
  } catch {
    // No existe todavía; se descarga abajo.
  }

  // Reutiliza una descarga ya en curso aislando el `AbortSignal` de cada llamador.
  let entry = inflightDownloads.get(targetPath);
  if (!entry) {
    const controller = new AbortController();
    const promise = (async () => {
      await mkdir(cacheDir, { recursive: true });
      const tempPath = join(cacheDir, `.${spec.fileName}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`);
      try {
        const response = await fetch(spec.url, { signal: controller.signal });
        if (!response.ok || !response.body) {
          throw Error(`No se pudo descargar el modelo «${spec.fileName}» (${response.status}).`);
        }
        const hash = createHash("sha256");
        // Calcula el SHA-256 al vuelo sobre cada fragmento para no cargar 44–88 MB en RAM.
        const hashStream = new Transform({
          transform(chunk, _encoding, callback) {
            hash.update(chunk);
            callback(null, chunk);
          },
        });
        const nodeStream = Readable.fromWeb(response.body);
        await pipeline(nodeStream, hashStream, createWriteStream(tempPath));
        const written = await stat(tempPath);
        if (!written.size) {
          throw Error(`El modelo «${spec.fileName}» se descargó vacío.`);
        }
        if (verifyIntegrity && spec.sha256) {
          const actualSha256 = hash.digest("hex");
          if (actualSha256 !== spec.sha256.toLowerCase()) {
            throw Error(`La verificación de integridad SHA-256 del modelo «${spec.fileName}» falló.`);
          }
        }
        await rename(tempPath, targetPath);
        return targetPath;
      } catch (error) {
        await rm(tempPath, { force: true }).catch(() => {});
        throw error;
      }
    })().finally(() => {
      if (inflightDownloads.get(targetPath) === entry) {
        inflightDownloads.delete(targetPath);
      }
    });
    // Evita rechazo no manejado si todos los suscriptores abortan antes de que termine el cleanup.
    promise.catch(() => {});
    entry = { promise, controller, waiters: 0 };
    inflightDownloads.set(targetPath, entry);
  }

  return attachSubscriber(entry, signal);
}

/**
 * Configura la página aislada de Chromium para que el motor ONNX cargue tanto los binarios WASM
 * como los modelos `.onnx` cacheados desde `https://qroma.local` sin salir a internet.
 */
export async function configureSmartBgPage(page, origin) {
  await page.addInitScript((base) => {
    window.__QROMA_SMART_BG__ = {
      modelBaseUrl: `${base}/models`,
      wasmBaseUrl: `${base}/ort/`,
      disableWorker: true,
    };
  }, origin);
}

/**
 * Atiende las peticiones internas `/ort/<archivo>` y `/models/<archivo>` dentro de Chromium
 * gestionado por `qroma-render.mjs`, manteniendo el navegador aislado en `https://qroma.local`.
 * Devuelve true si la ruta correspondía al motor de recorte con IA; false en caso contrario.
 */
export async function serveSmartBgRoute(pathname, route, signal) {
  if (pathname.startsWith("/ort/")) {
    const fileName = pathname.slice("/ort/".length);
    const localFile = resolveOrtDistFile(fileName);
    if (!localFile) return false;
    await route.fulfill({ path: localFile, contentType: ortMimeType(fileName) });
    return true;
  }

  if (pathname.startsWith("/models/")) {
    const fileName = pathname.slice("/models/".length);
    if (!allowedModels.has(fileName)) return false;
    const localModel = await ensureCachedOnnxModel(fileName, signal);
    await route.fulfill({ path: localModel, contentType: "application/octet-stream" });
    return true;
  }

  return false;
}
