import { randomBytes } from "node:crypto";
import { createWriteStream, existsSync } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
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

/**
 * Verifica que `fileName` pertenezca al catálogo oficial de modelos de recorte y devuelve su ruta
 * local en caché, descargándolo de forma atómica únicamente la primera vez que se solicita.
 */
export async function ensureCachedOnnxModel(fileName, signal) {
  const spec = allowedModels.get(fileName);
  if (!spec) {
    throw Error(`Modelo ONNX «${fileName}» no permitido.`);
  }

  const cacheDir = resolveModelCacheDir();
  const targetPath = join(cacheDir, spec.fileName);

  // Si el archivo ya existe con contenido real en caché, se reutiliza al instante sin red.
  try {
    const info = await stat(targetPath);
    if (info.isFile() && info.size > 0) return targetPath;
  } catch {
    // No existe todavía; se descarga abajo.
  }

  // Reutiliza una descarga ya en curso para el mismo archivo si llegan dos llamadas simultáneas.
  if (inflightDownloads.has(targetPath)) {
    return inflightDownloads.get(targetPath);
  }

  const task = (async () => {
    await mkdir(cacheDir, { recursive: true });
    const tempPath = join(cacheDir, `.${spec.fileName}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`);
    try {
      const response = await fetch(spec.url, { signal });
      if (!response.ok || !response.body) {
        throw Error(`No se pudo descargar el modelo «${spec.fileName}» (${response.status}).`);
      }
      const nodeStream = Readable.fromWeb(response.body);
      await pipeline(nodeStream, createWriteStream(tempPath));
      const written = await stat(tempPath);
      if (!written.size) {
        throw Error(`El modelo «${spec.fileName}» se descargó vacío.`);
      }
      await rename(tempPath, targetPath);
      return targetPath;
    } catch (error) {
      await rm(tempPath, { force: true }).catch(() => {});
      throw error;
    }
  })().finally(() => {
    inflightDownloads.delete(targetPath);
  });

  inflightDownloads.set(targetPath, task);
  return task;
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
