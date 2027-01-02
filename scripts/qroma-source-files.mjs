import { readdir, stat } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { resolveExistingDirectory } from "./qroma-render.mjs";

/**
 * Utilidades compartidas para localizar y validar archivos `.qroma` en disco,
 * reutilizadas tanto por `qroma-deck.mjs` (PDF/PPTX) como por `qroma-motion-series.mjs` (MP4/WebM/GIF)
 * manteniendo el grafo de importaciones libre de ciclos.
 */

/** Comprueba que cada ruta exista, sea un archivo regular y termine en `.qroma`. */
export async function resolveExplicitQromaPaths(files) {
  if (!Array.isArray(files)) throw Error("La lista de archivos debe ser un arreglo de rutas .qroma.");
  const resolved = [];
  for (const item of files) {
    if (typeof item !== "string" || !item.trim() || extname(item).toLowerCase() !== ".qroma") {
      throw Error(`Ruta inválida: ${String(item)}. Indica archivos con extensión .qroma.`);
    }
    const fullPath = resolve(item);
    const info = await stat(fullPath).catch(() => {
      throw Error(`No se encontró el archivo .qroma: ${item}`);
    });
    if (!info.isFile()) {
      throw Error(`La ruta debe apuntar a un archivo regular .qroma: ${item}`);
    }
    resolved.push(fullPath);
  }
  return resolved;
}

/** Lista los archivos `.qroma` regulares dentro de una carpeta, ignorando subcarpetas y temporales. */
export async function listDirectoryQromaPaths(directoryPath) {
  const folder = await resolveExistingDirectory(directoryPath);
  const entries = await readdir(folder, { withFileTypes: true });
  const paths = entries
    .filter((entry) =>
      entry.isFile() &&
      !entry.name.startsWith(".qroma-tmp-") &&
      extname(entry.name).toLowerCase() === ".qroma",
    )
    .map((entry) => join(folder, entry.name));
  if (!paths.length) {
    throw Error("La carpeta indicada no contiene archivos .qroma.");
  }
  return { folder, paths };
}
