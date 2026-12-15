import { readFile, stat } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";

// Longitud máxima del slug en el nombre de la subcarpeta de salida (ej. "qroma-cosmos-ysjh1i").
const maxFolderSlugLength = 32;

/**
 * Convierte el nombre de un diseño o serie en un prefijo de carpeta seguro y reconocible
 * para Linux y Windows (ej. `"Cosmos y percepción"` → `"qroma-cosmos-y-percepcion-"`).
 * Si el nombre viene vacío o sin caracteres alfanuméricos, devuelve `"qroma-arte-"` o `"qroma-serie-"`.
 *
 * @param {unknown} name Nombre del diseño o de la serie.
 * @param {"arte" | "serie"} [fallbackKind="arte"] Sufijo de respaldo cuando no hay un nombre utilizable.
 * @returns {string} Prefijo listo para pasar a `mkdtemp`.
 */
export function outputFolderPrefix(name, fallbackKind = "arte") {
  if (typeof name !== "string" || !name.trim()) return `qroma-${fallbackKind}-`;
  const slug = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^qroma-/, "")
    .slice(0, maxFolderSlugLength)
    .replace(/-+$/g, "");
  return slug ? `qroma-${slug}-` : `qroma-${fallbackKind}-`;
}

/**
 * Extrae la ruta configurada en `XDG_DOWNLOAD_DIR` dentro del archivo `~/.config/user-dirs.dirs` de Linux.
 * Expande `$HOME` / `${HOME}` y devuelve `undefined` si la línea no existe o está comentada.
 *
 * @param {string} contents Contenido de texto del archivo `user-dirs.dirs`.
 * @param {string} homeDir Ruta absoluta del directorio personal del usuario.
 * @returns {string | undefined} Ruta absoluta de la carpeta de Descargas si se pudo leer.
 */
export function parseXdgDownloadDir(contents, homeDir) {
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const match = /^XDG_DOWNLOAD_DIR\s*=\s*(.+)$/.exec(line);
    if (!match) continue;
    // Quita comillas exteriores simples o dobles que escribe xdg-user-dirs-update.
    const unquoted = match[1].trim().replace(/^(['"])(.*)\1$/, "$2").trim();
    if (!unquoted) return undefined;
    const expanded = unquoted.replace(/^\$(?:HOME|\{HOME\})(?=\/|$)/, homeDir);
    const resolved = isAbsolute(expanded) ? resolve(expanded) : resolve(homeDir, expanded);
    // xdg-user-dirs escribe "$HOME/" cuando Descargas está deshabilitada; evita ensuciar la raíz del usuario.
    return resolved === resolve(homeDir) ? undefined : resolved;
  }
  return undefined;
}

/**
 * Genera la lista ordenada de rutas candidatas para la carpeta de Descargas del sistema según la plataforma.
 * En Windows usa `USERPROFILE\Downloads`; en Linux respeta XDG (`XDG_DOWNLOAD_DIR` y `user-dirs.dirs`)
 * antes de probar `~/Downloads` y `~/Descargas`.
 *
 * @param {{ platform?: NodeJS.Platform, env?: Record<string, string | undefined>, homeDir?: string, userDirsContent?: string }} [options]
 * @returns {string[]} Rutas candidatas en orden de prioridad, sin duplicados.
 */
export function downloadDirCandidates({
  platform = process.platform,
  env = process.env,
  homeDir = homedir(),
  userDirsContent,
} = {}) {
  const candidates = [];
  const push = (value) => {
    if (typeof value === "string" && value.trim() && !candidates.includes(value)) {
      candidates.push(value);
    }
  };

  if (platform === "win32") {
    const baseHome = env.USERPROFILE?.trim() || homeDir;
    push(join(baseHome, "Downloads"));
    if (homeDir && homeDir !== baseHome) push(join(homeDir, "Downloads"));
    return candidates;
  }

  if (platform === "linux") {
    if (env.XDG_DOWNLOAD_DIR?.trim()) {
      const raw = env.XDG_DOWNLOAD_DIR.trim();
      const expanded = raw.replace(/^\$(?:HOME|\{HOME\})(?=\/|$)/, homeDir);
      push(isAbsolute(expanded) ? expanded : resolve(homeDir, expanded));
    }
    if (typeof userDirsContent === "string") {
      push(parseXdgDownloadDir(userDirsContent, homeDir));
    }
    push(join(homeDir, "Downloads"));
    push(join(homeDir, "Descargas"));
    return candidates;
  }

  // En macOS y otros sistemas POSIX la carpeta estándar es ~/Downloads.
  push(join(homeDir, "Downloads"));
  return candidates;
}

/**
 * Comprueba si una ruta existe y es una carpeta accesible.
 *
 * @param {string} candidate Ruta a comprobar.
 * @returns {Promise<boolean>} `true` si existe y es un directorio.
 */
async function isExistingDirectory(candidate) {
  try {
    return (await stat(candidate)).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Resuelve la carpeta de salida por defecto para exportaciones sin `directorio` explícito:
 * elige la primera carpeta de Descargas existente del sistema (Windows o Linux) y cae a `tmpdir()`
 * solo si no existe ninguna (por ejemplo, en un entorno CI mínimo).
 *
 * @param {{ platform?: NodeJS.Platform, env?: Record<string, string | undefined>, homeDir?: string, userDirsContent?: string, dirExists?: (path: string) => Promise<boolean> | boolean, fallbackDir?: string }} [options]
 * @returns {Promise<string>} Ruta absoluta de la carpeta base de salida.
 */
export async function resolveDefaultOutputDirectory({
  platform = process.platform,
  env = process.env,
  homeDir = homedir(),
  userDirsContent,
  dirExists = isExistingDirectory,
  fallbackDir = tmpdir(),
} = {}) {
  let xdgContent = userDirsContent;
  // Solo lee `~/.config/user-dirs.dirs` en Linux cuando el llamador no inyectó su contenido.
  if (platform === "linux" && xdgContent === undefined) {
    const configHome = env.XDG_CONFIG_HOME?.trim() || join(homeDir, ".config");
    try {
      xdgContent = await readFile(join(configHome, "user-dirs.dirs"), "utf8");
    } catch {
      xdgContent = "";
    }
  }
  const candidates = downloadDirCandidates({ platform, env, homeDir, userDirsContent: xdgContent });
  for (const candidate of candidates) {
    if (await dirExists(candidate)) return candidate;
  }
  return fallbackDir;
}

/**
 * Identifica archivos de láminas antiguas que deben retirarse al actualizar una carpeta existente de serie
 * cuando una lámina cambió de nombre (por ejemplo de `04-giro.*` a `04-el-giro.*`).
 * Por seguridad solo marca para limpieza los pares completos (`<slug>.png` + `<slug>.qroma`) que pertenecen
 * al mismo número de lámina actualizado, evitando borrar archivos sueltos ajenos (como `04-recibo.png` en Descargas).
 *
 * @param {readonly string[]} entries Nombres de archivo presentes en la carpeta de destino.
 * @param {readonly { index: number, slug: string }[]} updatedSlides Láminas recién escritas (con `index` desde 1 y `slug` sin extensión).
 * @returns {string[]} Nombres exactos de archivos obsoletos (`.png` y `.qroma`) seguros de eliminar.
 */
export function obsoleteSlideFilenames(entries, updatedSlides) {
  const keptStems = new Set(updatedSlides.map(({ slug }) => slug));
  const prefixes = Array.from(new Set(updatedSlides.map(({ index }) => `${String(index).padStart(2, "0")}-`)));
  const pngStems = new Set();
  const qromaStems = new Set();

  for (const entry of entries) {
    if (entry.endsWith(".png")) {
      const stem = entry.slice(0, -".png".length);
      if (!keptStems.has(stem) && prefixes.some((prefix) => stem.startsWith(prefix))) {
        pngStems.add(stem);
      }
    } else if (entry.endsWith(".qroma")) {
      const stem = entry.slice(0, -".qroma".length);
      if (!keptStems.has(stem) && prefixes.some((prefix) => stem.startsWith(prefix))) {
        qromaStems.add(stem);
      }
    }
  }

  // Solo retira el par cuando existen tanto el PNG como el .qroma con el mismo slug antiguo.
  const stale = [];
  for (const stem of pngStems) {
    if (qromaStems.has(stem)) {
      stale.push(`${stem}.png`, `${stem}.qroma`);
    }
  }
  return stale;
}
