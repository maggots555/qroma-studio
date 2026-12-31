import { createReadStream, existsSync } from "node:fs";
import { copyFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = fileURLToPath(new URL("..", import.meta.url));
const ortDistDir = join(rootDir, "node_modules", "onnxruntime-web", "dist");

/**
 * Archivos del runtime WebGPU/WASM de ONNX Runtime Web que el navegador carga bajo demanda
 * cuando la persona usa «Quitar fondo (IA)». Nunca se suben a Git: se sirven desde node_modules
 * en desarrollo y se copian a dist/ort/ al compilar.
 */
export const ortRuntimeFiles = [
  "ort-wasm-simd-threaded.asyncify.mjs",
  "ort-wasm-simd-threaded.asyncify.wasm",
  "ort-wasm-simd-threaded.jsep.mjs",
  "ort-wasm-simd-threaded.jsep.wasm",
  "ort-wasm-simd-threaded.jspi.mjs",
  "ort-wasm-simd-threaded.jspi.wasm",
  "ort-wasm-simd-threaded.mjs",
  "ort-wasm-simd-threaded.wasm",
];

const ortRuntimeSet = new Set(ortRuntimeFiles);

/**
 * Devuelve el tipo MIME correcto para los archivos del runtime ONNX (.wasm o .mjs).
 */
export function ortMimeType(fileName) {
  return fileName.endsWith(".wasm") ? "application/wasm" : "text/javascript; charset=utf-8";
}

/**
 * Normaliza la ruta base (por ejemplo "/" o "/qroma-studio/") para montar "/ort/".
 */
function normalizeBasePrefix(base) {
  const clean = (base || "/").replace(/\/+$/, "");
  return `${clean}/ort/`;
}

/**
 * Plugin ligero de Vite para servir y empaquetar los binarios WASM de onnxruntime-web
 * desde la misma raíz del editor respetando QROMA_BASE, sin duplicarlos en public/.
 */
export function ortWasmPlugin(base = "/") {
  const routePrefix = normalizeBasePrefix(base);
  let outDir = join(rootDir, "dist");

  return {
    name: "qroma-ort-wasm",
    configResolved(config) {
      if (config.build?.outDir) outDir = config.build.outDir;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url?.split("?")[0] ?? "";
        if (!rawUrl.startsWith(routePrefix)) {
          next();
          return;
        }
        const fileName = rawUrl.slice(routePrefix.length);
        // Solo se exponen los cuatro archivos conocidos del runtime ONNX.
        if (!ortRuntimeSet.has(fileName)) {
          next();
          return;
        }
        const fullPath = join(ortDistDir, fileName);
        if (!existsSync(fullPath)) {
          res.statusCode = 404;
          res.end();
          return;
        }
        res.setHeader("Content-Type", ortMimeType(fileName));
        res.setHeader("Cache-Control", "public, max-age=3600");
        createReadStream(fullPath).pipe(res);
      });
    },
    async closeBundle() {
      // En Astro, el build cliente genera outDir; copiamos solo si la carpeta ya existe en disco.
      if (!existsSync(outDir)) return;
      const targetDir = join(outDir, "ort");
      await mkdir(targetDir, { recursive: true });
      await Promise.all(
        ortRuntimeFiles.map(async (fileName) => {
          const sourcePath = join(ortDistDir, fileName);
          if (existsSync(sourcePath)) {
            await copyFile(sourcePath, join(targetDir, fileName));
          }
        }),
      );
    },
  };
}
