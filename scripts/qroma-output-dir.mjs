import { access, constants, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, isAbsolute, join, resolve } from "node:path";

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
 * Comprueba si una ruta existe, es una carpeta accesible y permite crear subcarpetas dentro.
 * Así evita elegir una carpeta de Descargas montada en solo lectura o bloqueada por permisos.
 *
 * @param {string} candidate Ruta a comprobar.
 * @returns {Promise<boolean>} `true` si existe, es un directorio y permite escritura.
 */
async function isWritableDirectory(candidate) {
  try {
    const info = await stat(candidate);
    if (!info.isDirectory()) return false;
    await access(candidate, constants.W_OK | constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Resuelve la carpeta de salida por defecto para exportaciones sin `directorio` explícito:
 * elige la primera carpeta de Descargas existente y escribible del sistema (Windows, macOS o Linux)
 * y cae a `tmpdir()` solo si no hay ninguna disponible (por ejemplo, en CI o entornos de solo lectura).
 *
 * @param {{ platform?: NodeJS.Platform, env?: Record<string, string | undefined>, homeDir?: string, userDirsContent?: string, dirExists?: (path: string) => Promise<boolean> | boolean, fallbackDir?: string }} [options]
 * @returns {Promise<string>} Ruta absoluta de la carpeta base de salida.
 */
export async function resolveDefaultOutputDirectory({
  platform = process.platform,
  env = process.env,
  homeDir = homedir(),
  userDirsContent,
  dirExists = isWritableDirectory,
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
 * Crea una subcarpeta exclusiva nueva dentro de la carpeta de Descargas del sistema.
 * Si crear la subcarpeta en Descargas falla por permisos, solo lectura o desaparición repentina,
 * cae de forma segura a `fallbackDir` (`tmpdir()`) para no impedir nunca el guardado.
 *
 * @param {string} [prefix="qroma-arte-"] Prefijo de la subcarpeta nueva.
 * @param {{ resolveBase?: () => Promise<string>, fallbackDir?: string, makeTempDir?: (prefixPath: string) => Promise<string> }} [options]
 * @returns {Promise<string>} Ruta absoluta de la subcarpeta creada.
 */
export async function createDefaultOutputSubdir(
  prefix = "qroma-arte-",
  {
    resolveBase = () => resolveDefaultOutputDirectory(),
    fallbackDir = tmpdir(),
    makeTempDir = mkdtemp,
  } = {},
) {
  const baseDir = await resolveBase();
  try {
    return await makeTempDir(join(baseDir, prefix));
  } catch (error) {
    // Si ya se intentó en el respaldo o el error no permite recuperar, propaga el fallo original.
    if (resolve(baseDir) === resolve(fallbackDir)) throw error;
    return makeTempDir(join(fallbackDir, prefix));
  }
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
const slideImageExtensions = [".png", ".jpg", ".webp"];

export function obsoleteSlideFilenames(entries, updatedSlides) {
  const keptStems = new Set(updatedSlides.map(({ slug }) => slug));
  const prefixes = Array.from(new Set(updatedSlides.map(({ index }) => `${String(index).padStart(2, "0")}-`)));
  const imageFilesByStem = new Map();
  const qromaStems = new Set();

  for (const entry of entries) {
    const imageExt = slideImageExtensions.find((ext) => entry.endsWith(ext));
    if (imageExt) {
      const stem = entry.slice(0, -imageExt.length);
      if (!keptStems.has(stem) && prefixes.some((prefix) => stem.startsWith(prefix))) {
        const list = imageFilesByStem.get(stem) ?? [];
        list.push(entry);
        imageFilesByStem.set(stem, list);
      }
    } else if (entry.endsWith(".qroma")) {
      const stem = entry.slice(0, -".qroma".length);
      if (!keptStems.has(stem) && prefixes.some((prefix) => stem.startsWith(prefix))) {
        qromaStems.add(stem);
      }
    }
  }

  // Solo retira el par cuando existen tanto la imagen (.png/.jpg/.webp) como el .qroma con el mismo slug antiguo.
  const stale = [];
  for (const [stem, imageFiles] of imageFilesByStem) {
    if (qromaStems.has(stem)) {
      stale.push(...imageFiles, `${stem}.qroma`);
    }
  }
  return stale;
}

/** Comprueba que la ruta exista y sea una carpeta accesible, devolviendo su ruta absoluta. */
export async function resolveExistingDirectory(directoryPath) {
  const parent = resolve(directoryPath);
  let info;
  try {
    info = await stat(parent);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      throw Error("No existe la carpeta de salida.");
    }
    throw error;
  }
  if (!info.isDirectory()) throw Error("El directorio de salida debe ser una carpeta.");
  return parent;
}

/** Comprueba que la carpeta exista antes de crear dentro la subcarpeta exclusiva de esta exportación. */
export async function freshOutputDirectory(output, prefix = "qroma-arte-") {
  // Sin directorio explícito guarda en Descargas (con respaldo seguro en tmpdir si no es escribible).
  if (output === undefined) return createDefaultOutputSubdir(prefix);
  return mkdtemp(join(await resolveExistingDirectory(output), prefix));
}

/**
 * Resuelve la carpeta donde se guardarán los archivos: crea una subcarpeta exclusiva nueva por defecto,
 * o reutiliza la carpeta existente cuando `update` es `true` (sin borrarla jamás si ocurre un error).
 */
export async function prepareOutputDirectory(output, prefix, update) {
  if (!update) {
    return { directory: await freshOutputDirectory(output, prefix), owned: true };
  }
  if (typeof output !== "string" || !output.trim()) {
    throw Error("Usa actualizar junto con directorio para indicar la carpeta existente.");
  }
  return { directory: await resolveExistingDirectory(output), owned: false };
}

/**
 * Escribe un par imagen + `.qroma` desde base64. Si `atomic` es true, escribe primero en archivos
 * temporales dentro del mismo directorio para que ningún error a mitad de una actualización corrompa archivos previos.
 */
export async function stageRenderedPair(
  directory,
  baseName,
  qromaBase64,
  imageBase64,
  atomic,
  tempToken,
  tempFiles,
  imageExtension = "png",
) {
  const qromaPath = join(directory, `${baseName}.qroma`);
  const imagePath = join(directory, `${baseName}.${imageExtension}`);
  const qromaBytes = Buffer.from(qromaBase64, "base64");
  const imageBytes = Buffer.from(imageBase64, "base64");
  if (!atomic) {
    await Promise.all([writeFile(qromaPath, qromaBytes), writeFile(imagePath, imageBytes)]);
    return { qromaPath, imagePath, pendingRenames: [] };
  }
  const qromaTmp = join(directory, `.qroma-tmp-${tempToken}-${baseName}.qroma`);
  const imageTmp = join(directory, `.qroma-tmp-${tempToken}-${baseName}.${imageExtension}`);
  tempFiles.push(qromaTmp, imageTmp);
  await Promise.all([writeFile(qromaTmp, qromaBytes), writeFile(imageTmp, imageBytes)]);
  return {
    qromaPath,
    imagePath,
    pendingRenames: [
      { from: qromaTmp, to: qromaPath },
      { from: imageTmp, to: imagePath },
    ],
  };
}

/**
 * Retira pares antiguos (imagen + `.qroma`) del mismo número de lámina cuando su nombre cambió
 * al actualizar una carpeta existente, sin tocar archivos ajenos.
 */
export async function removeObsoleteSlideFiles(directory, updatedSlides) {
  const entries = await readdir(directory);
  const targets = updatedSlides.map(({ index, qroma }) => ({ index, slug: basename(qroma, ".qroma") }));
  const stale = obsoleteSlideFilenames(entries, targets);
  await Promise.all(stale.map((entry) => rm(join(directory, entry), { force: true })));
}
