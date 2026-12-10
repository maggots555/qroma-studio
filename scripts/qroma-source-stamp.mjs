import { createHash } from "node:crypto";
import { readdir, stat } from "node:fs/promises";
import { join, relative } from "node:path";

/**
 * Recorre de forma recursiva los archivos de un directorio y registra su ruta relativa,
 * tamaño y fecha de modificación en milisegundos. Ignora rutas inexistentes.
 */
async function collectEntries(rootDir, currentDir, entries) {
  let items;
  try {
    items = await readdir(currentDir, { withFileTypes: true });
  } catch (error) {
    // Si una carpeta opcional aún no existe, no detiene el cálculo de la huella.
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return;
    throw error;
  }
  for (const item of items) {
    const fullPath = join(currentDir, item.name);
    if (item.isDirectory()) {
      await collectEntries(rootDir, fullPath, entries);
    } else if (item.isFile()) {
      const info = await stat(fullPath);
      const rel = relative(rootDir, fullPath).replaceAll("\\", "/");
      entries.push(`${rel}:${info.size}:${Math.trunc(info.mtimeMs)}`);
    }
  }
}

/**
 * Calcula una huella SHA-1 determinista de los archivos dentro de uno o varios directorios.
 * El renderizador del MCP la compara antes de reutilizar su compilado en memoria: si cambia
 * cualquier archivo de `src/editor/` o `public/assets/`, la huella cambia y se recompila sin reiniciar el servidor.
 *
 * @param {readonly string[]} directories Rutas absolutas de las carpetas a vigilar.
 * @returns {Promise<string>} Huella hexadecimal estable del estado actual de esas carpetas.
 */
export async function sourceFingerprint(directories) {
  const hash = createHash("sha1");
  for (const directory of directories) {
    const entries = [];
    await collectEntries(directory, directory, entries);
    // Ordena las entradas para que el resultado no dependa del orden en que el sistema devuelve el directorio.
    entries.sort();
    hash.update(directory);
    hash.update("\0");
    for (const entry of entries) {
      hash.update(entry);
      hash.update("\n");
    }
  }
  return hash.digest("hex");
}
