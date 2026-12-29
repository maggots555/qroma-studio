import { extname, resolve } from "node:path";

/**
 * Recolector de archivos `.qroma` para series con base compartida (`input.base`) o bases por lámina
 * (`input.slides[i].base`).
 *
 * Extraído de `scripts/qroma-render.mjs` para no hacer crecer ese archivo por encima de su tope
 * y reutilizar el servidor bajo demanda `archivePaths` de `withRenderer` sin duplicar bytes en RAM.
 */

/** Extrae la ruta cruda de un objeto `base` cuando es `{ type: "qroma", path }`. */
function qromaPathOfBase(base) {
  if (!base || typeof base !== "object" || Array.isArray(base)) return undefined;
  if (base.type !== "qroma" || typeof base.path !== "string" || !base.path.trim()) return undefined;
  return base.path;
}

/**
 * Reúne las rutas `.qroma` únicas referenciadas por una serie (en `base` raíz y/o en cada `slides[i].base`,
 * filtrando por `onlySlides` cuando se indicó un subconjunto) y las valida temprano.
 * Devuelve:
 * - `archivePaths`: rutas absolutas únicas listas para pasar a `withRenderer(..., { archivePaths })`.
 * - `pathToIndex`: mapa de ruta cruda en la receta -> índice dentro de `archivePaths`.
 */
export function collectSeriesArchivePaths(input, onlySlides) {
  const archivePaths = [];
  const absToIndex = new Map();
  const pathToIndex = {};

  /** Registra una ruta `.qroma` validando extensión y deduplicando por ruta absoluta. */
  function registerRawPath(rawPath) {
    if (!rawPath) return;
    if (extname(rawPath.trim()).toLowerCase() !== ".qroma") {
      throw Error("Indica la ruta local de un archivo .qroma.");
    }
    const abs = resolve(rawPath.trim());
    let index = absToIndex.get(abs);
    if (index === undefined) {
      index = archivePaths.length;
      absToIndex.set(abs, index);
      archivePaths.push(abs);
    }
    pathToIndex[rawPath] = index;
  }

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { archivePaths, pathToIndex };
  }

  const rootRawPath = qromaPathOfBase(input.base);
  const slides = Array.isArray(input.slides) ? input.slides : [];
  const selectedSet = Array.isArray(onlySlides) && onlySlides.length ? new Set(onlySlides) : null;

  let anySlideUsesRoot = false;
  for (let i = 0; i < slides.length; i += 1) {
    if (selectedSet && !selectedSet.has(i + 1)) continue;
    const slide = slides[i];
    const hasOwnBase = slide && typeof slide === "object" && !Array.isArray(slide) && slide.base !== undefined;
    if (hasOwnBase) {
      registerRawPath(qromaPathOfBase(slide.base));
    } else if (rootRawPath) {
      anySlideUsesRoot = true;
    }
  }
  if (anySlideUsesRoot && rootRawPath) {
    registerRawPath(rootRawPath);
  }
  return { archivePaths, pathToIndex };
}

/**
 * Traduce el mapa `rawPath -> index` a `rawPath -> archiveUrl` usando las URLs aisladas que
 * generó `withRenderer` (`/archivo-local/<index>.qroma`) para que Chromium nunca vea rutas de disco.
 */
export function buildSeriesArchiveUrlMap(archiveUrls, pathToIndex) {
  const map = {};
  for (const [rawPath, index] of Object.entries(pathToIndex)) {
    const url = archiveUrls[index];
    if (url) map[rawPath] = url;
  }
  return map;
}

/** Resuelve la URL aislada `.qroma` de una receta de lámina ya expandida. */
export function resolveSlideArchiveUrl(recipe, archiveUrlMap, fallbackArchiveUrl) {
  const rawPath = qromaPathOfBase(recipe?.base);
  if (!rawPath) return undefined;
  return archiveUrlMap[rawPath] ?? fallbackArchiveUrl;
}
