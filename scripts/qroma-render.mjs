import { existsSync } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { build } from "vite";
import { maxArchiveBytes } from "../src/editor/assetLimits.ts";
import { inPhase, requestSignal } from "./qroma-diagnostics.mjs";
import { readBoundedLocalFile } from "./qroma-local-file.mjs";
import { outputFolderPrefix, resolveDefaultOutputDirectory } from "./qroma-output-dir.mjs";
import { sourceFingerprint } from "./qroma-source-stamp.mjs";

export { localFileChangedDuringRead as archiveChangedDuringRead } from "./qroma-local-file.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
// Si cambia el código del editor o algún recurso incluido, el servidor MCP descarta el bundle anterior y recompila.
const watchedSourceDirs = [join(root, "src/editor"), join(root, "public/assets")];
const origin = "https://qroma.local";
const archivePath = "/origen.qroma";
const revisionPath = "/revision.qroma";
let bundle;
let bundleStamp;

/** Lee únicamente el archivo local indicado y toma una copia acotada de sus bytes. */
async function readArchiveFile(value) {
  if (typeof value !== "string" || extname(value).toLowerCase() !== ".qroma") {
    throw Error("Indica la ruta local de un archivo .qroma.");
  }
  const path = resolve(value);
  const bytes = await readBoundedLocalFile(path, maxArchiveBytes, {
    notFile: "La ruta .qroma debe apuntar a un archivo.",
    tooLarge: "El archivo .qroma supera los 80 MB.",
    changed: "El archivo .qroma cambió durante la lectura. Vuelve a abrirlo.",
  });
  return { path, bytes };
}

/** Obtiene el paquete indicado como base de la receta, cuando la receta parte de un archivo. */
function archiveForRecipe(input) {
  return input?.base?.type === "qroma"
    ? inPhase("leer archivo de origen", () => readArchiveFile(input.base.path)) : undefined;
}

/** Compila en memoria el mismo lienzo del editor, con la biblioteca local como única fuente. */
async function compileRenderer() {
  const result = await build({
    root,
    configFile: false,
    envDir: false,
    publicDir: false,
    logLevel: "silent",
    // El modo biblioteca conserva NODE_ENV para sus consumidores. Aquí React se ejecuta directamente en Chromium.
    define: {
      "process.env.NODE_ENV": JSON.stringify("production"),
    },
    build: {
      write: false,
      lib: { entry: join(root, "src/editor/agentRender.ts"), formats: ["es"] },
    },
  });
  // Vite devuelve un resultado por configuración de salida cuando compila en modo biblioteca.
  const output = [result].flat().flatMap((entry) => entry.output);
  const entry = output.find((file) => file.type === "chunk" && file.isEntry);
  if (!entry) throw Error("No se encontró el módulo de composición de Qroma.");
  return {
    entry: origin + "/" + entry.fileName,
    files: new Map(output.map((file) => [
      "/" + file.fileName,
      file.type === "chunk" ? file.code : file.source,
    ])),
  };
}

/** Abre un navegador aislado, sirve los recursos de la llamada y lo cierra al terminar o al cancelar. */
async function withRenderer(action, { archive, revision, images = [] } = {}) {
  const signal = requestSignal();
  // Cada URL solo identifica bytes de esta llamada. Chromium nunca recibe las rutas de disco.
  const localImages = new Map(images.map((image, index) => [`/imagen-local/${index}`, image]));
  const imageSources = Array.from(localImages, ([path, image]) => ({ id: image.id, url: origin + path }));
  const { entry, files } = await inPhase("compilar renderizador", async () => {
    const stamp = await sourceFingerprint(watchedSourceDirs);
    // Reinicia el compilado y las fichas cacheadas cuando se agrega o edita código o recursos en disco.
    if (bundleStamp !== stamp) {
      bundle = undefined;
      rememberedCards = null;
      bundleStamp = stamp;
    }
    bundle ??= compileRenderer().catch((error) => {
      // Solo limpia la caché si nadie empezó ya una compilación más nueva mientras esta fallaba.
      if (bundleStamp === stamp) {
        bundle = undefined;
        bundleStamp = undefined;
      }
      throw error;
    });
    return bundle;
  });
  const browser = await inPhase("iniciar Chromium", () => chromium.launch({
    executablePath: process.env.QROMA_CHROMIUM ??
      (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
  }), "Revisa QROMA_CHROMIUM o instala Chromium con pnpm exec playwright install chromium.");
  let closing;
  /** Cierra el mismo navegador una sola vez, aunque la cancelación coincida con la salida normal. */
  function close() {
    closing ??= browser.close();
    return closing;
  }
  /** Interrumpe Chromium para que una página que sigue dibujando no prolongue una solicitud cancelada. */
  function abort() {
    void close().catch(() => {});
  }
  signal?.addEventListener("abort", abort, { once: true });
  // Si la señal llegó durante el arranque, el bloque finally se encarga de cerrar el navegador recién creado.
  let failed = false;
  let result;
  try {
    const page = await inPhase("preparar página de Qroma", async () => {
      const page = await browser.newPage({ serviceWorkers: "block" });
      await page.route("**/*", (route) => {
        const { origin: source, pathname } = new URL(route.request().url());
        // Solo se sirven los paquetes, las imágenes de esta llamada y la biblioteca local.
        if (source !== origin || route.request().method() !== "GET") return route.abort();
        if (pathname === "/") return route.fulfill({ contentType: "text/html", body: "<!doctype html><meta charset=utf-8>" });
        const packageFile = pathname === archivePath ? archive : pathname === revisionPath ? revision : undefined;
        if (packageFile) return route.fulfill({ contentType: "application/zip", body: packageFile.bytes });
        const image = localImages.get(pathname);
        if (image) return route.fulfill({ contentType: image.contentType, body: image.bytes });
        const file = files.get(pathname);
        if (typeof file === "string") return route.fulfill({ contentType: "text/javascript", body: file });
        // El renderizador solo lee los recursos instalados en assets y en estas dos carpetas conocidas.
        if (/^\/assets\/(?:fonts\/|coleccion\/)?[a-z0-9_-]+\.(?:woff2|svg|webp|png|jpg|jpeg)$/i.test(pathname)) {
          return route.fulfill({ path: join(root, "public", pathname) });
        }
        return route.abort();
      });
      await page.goto(origin);
      return page;
    });
    result = await inPhase("ejecutar herramienta en Chromium", () =>
      action(page, entry, {
        archiveUrl: archive ? origin + archivePath : undefined,
        revisionUrl: revision ? origin + revisionPath : undefined,
        imageSources,
      }),
    );
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    signal?.removeEventListener("abort", abort);
    try {
      await close();
    } catch (error) {
      // Una falla al cerrar no debe ocultar la causa que interrumpió la operación.
      if (!failed) throw error;
    }
  }
  // Si el cliente se fue durante el cierre, componer también retira los archivos que alcanzó a escribir.
  signal?.throwIfAborted();
  return result;
}

// Las fichas de foto sobreviven entre llamadas de este proceso. Cada página de Chromium es nueva.
let rememberedCards = null;

/** Guarda las fichas nuevas y las quita de la respuesta para que el cliente no las reciba duplicadas. */
function withoutRememberedCards(payload) {
  if (!payload || typeof payload !== "object" || !("cards" in payload)) return payload;
  const { cards, ...data } = payload;
  rememberedCards = { ...rememberedCards, ...cards };
  return data;
}

/** Consulta secciones, una plantilla, una ficha o varias fichas en una sola página del dibujante. */
export async function readCatalog({
  id, resource, resources, part, parts, category, compact = false, includePreview = false,
} = {}) {
  if (id && resource) throw Error("Elige una plantilla con id o un recurso, no las dos.");
  if (part && (id || resource)) throw Error("No combines parte con id o recurso.");
  if (compact && (id !== undefined || resource !== undefined || resources !== undefined)) {
    throw Error("Usa compacto solo al consultar secciones del catálogo, no con id, recurso ni recursos.");
  }
  if (category !== undefined) {
    if (id !== undefined || resource !== undefined || resources !== undefined) {
      throw Error("Usa categoria junto con la sección fotos, no con id, recurso ni recursos.");
    }
    if ((part && part !== "fotos") || (parts && !parts.includes("fotos"))) {
      throw Error("Usa categoria solo cuando consultes la sección fotos.");
    }
  }
  const payload = await withRenderer((page, entry) => page.evaluate(
    async ({ entry, id, resource, resources, part, parts, category, compact, includePreview, cards }) => (await import(entry)).agentCatalog({
      id, resource, resources, part, parts, category, compact, includePreview, cards,
    }),
    { entry, id, resource, resources, part, parts, category, compact, includePreview, cards: rememberedCards },
  ));
  return withoutRememberedCards(payload);
}

/** Mide una frase sin anuncio. No escribe archivos ni pide una miniatura. */
export async function measureTextPhrase(phrase) {
  return withRenderer((page, entry) => page.evaluate(
    async ({ entry, phrase }) => (await import(entry)).measureTextPhrase(phrase),
    { entry, phrase },
  ));
}

/** Devuelve las capas, grupos y base reutilizable del archivo local, con miniatura opcional. */
export async function inspectQromaFile(path, { includePreview = false } = {}) {
  const archive = await inPhase("leer archivo .qroma", () => readArchiveFile(path));
  return withRenderer(async (page, entry, { archiveUrl }) => {
    const design = await page.evaluate(
      async ({ entry, archiveUrl, includePreview }) => (await import(entry)).inspectArchive(archiveUrl, includePreview),
      { entry, archiveUrl, includePreview },
    );
    return { ...design, base: { type: "qroma", path: archive.path } };
  }, { archive });
}

/** Abre dos paquetes locales y devuelve un informe y una miniatura de sus diferencias visuales. */
export async function compareQromaFiles(originalPath, revisedPath) {
  const original = await inPhase("leer archivo original", () => readArchiveFile(originalPath));
  const revision = await inPhase("leer archivo de revisión", () => readArchiveFile(revisedPath));
  return withRenderer((page, entry, { archiveUrl, revisionUrl }) => page.evaluate(
    async ({ entry, archiveUrl, revisionUrl }) => (await import(entry)).compareArchives(archiveUrl, revisionUrl),
    { entry, archiveUrl, revisionUrl },
  ), { archive: original, revision });
}

/** Ejecuta la misma receta que el renderizador y devuelve su informe en píxeles sin crear una carpeta de salida. */
export async function readMeasurement(
  input,
  { includePreview = false, archive, phrase, images, compact = false, warningsOnly = false } = {},
) {
  if (phrase) return measureTextPhrase(phrase);
  const opened = archive ?? await archiveForRecipe(input);
  return withRenderer((page, entry, { archiveUrl, imageSources }) => page.evaluate(
    async ({ entry, input, archiveUrl, includePreview, imageSources, compact, warningsOnly }) =>
      (await import(entry)).measureComposition(input, archiveUrl, includePreview, imageSources, compact, warningsOnly),
    { entry, input, archiveUrl, includePreview, imageSources, compact, warningsOnly },
  ), { archive: opened, images });
}

/** Comprueba que la carpeta exista antes de crear dentro la subcarpeta exclusiva de esta exportación. */
async function freshOutputDirectory(output, prefix = "qroma-arte-") {
  // Si no se indicó directorio explícito, guarda en la carpeta de Descargas del sistema (con respaldo en tmpdir).
  const parent = resolve(output ?? await resolveDefaultOutputDirectory());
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
  return mkdtemp(join(parent, prefix));
}

/**
 * Guarda los archivos de la receta. El servicio de IA puede enviar el paquete de origen en memoria.
 * @param {unknown} input Receta que valida el motor del editor.
 * @param {{ output?: string, includePreview?: boolean, archive?: { path: string, bytes: Uint8Array }, generatedWithAi?: boolean, images?: { id: string, bytes: Buffer, contentType: string }[] }} [options]
 * Carpeta de salida, vista previa, paquete de origen, marca de generación e imágenes locales en bytes.
 */
export async function writeComposition(input, { output, includePreview = false, archive, generatedWithAi = false, images } = {}) {
  const opened = archive ?? await archiveForRecipe(input);
  const prefix = outputFolderPrefix(input && typeof input === "object" ? input.name : undefined, "arte");
  const directory = await inPhase("crear carpeta de salida", () => freshOutputDirectory(output, prefix));
  try {
    return await withRenderer(async (page, entry, { archiveUrl, imageSources }) => {
      // Cada descarga se identifica por su nombre porque el navegador puede entregarlas en cualquier orden.
      const [editable, image, { preview, ...design }] = await Promise.all([
        page.waitForEvent("download", (file) => file.suggestedFilename() === "arte.qroma"),
        page.waitForEvent("download", (file) => file.suggestedFilename() === "arte.png"),
        page.evaluate(async ({ entry, input, includePreview, archiveUrl, generatedWithAi, imageSources }) =>
          (await import(entry)).renderComposition(input, includePreview, archiveUrl, generatedWithAi, imageSources),
        { entry, input, includePreview, archiveUrl, generatedWithAi, imageSources }),
      ]);
      const qroma = join(directory, "arte.qroma");
      const png = join(directory, "arte.png");
      // Espera las dos escrituras incluso si una falla, para que la limpieza pueda retirar el directorio completo.
      await inPhase("guardar PNG y .qroma", async () => {
        const saved = await Promise.allSettled([editable.saveAs(qroma), image.saveAs(png)]);
        for (const result of saved) {
          if (result.status === "rejected") throw result.reason;
        }
      });
      return { ...design, qroma, png, preview };
    }, { archive: opened, images });
  } catch (error) {
    // El directorio es exclusivo de esta ejecución. Una falla no deja un solo archivo suelto.
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}

/**
 * Valida temprano el filtro `slides` (números desde 1) antes de crear carpetas de salida o arrancar Chromium.
 * Replica las mismas reglas de `selectSeriesSlides` para que una selección inválida falle al instante.
 */
function assertValidSelectedSlides(input, onlySlides) {
  if (onlySlides === undefined) return;
  const total = input && typeof input === "object" && Array.isArray(input.slides) ? input.slides.length : 0;
  if (total < 2) return;
  if (!Array.isArray(onlySlides) || onlySlides.length === 0) {
    throw Error(`Indica al menos una lámina entre 1 y ${total}.`);
  }
  const seen = new Set();
  for (const slideNumber of onlySlides) {
    if (!Number.isInteger(slideNumber) || slideNumber < 1 || slideNumber > total) {
      throw Error(`Lámina inválida (${String(slideNumber)}). Indica números enteros entre 1 y ${total}.`);
    }
    if (seen.has(slideNumber)) {
      throw Error(`La lámina ${slideNumber} está repetida en laminas.`);
    }
    seen.add(slideNumber);
  }
}

/**
 * Mide una serie completa (o un subconjunto `slides` desde 1) en una sola sesión de navegador, sin escribir archivos.
 * Reutiliza la misma base, archivo .qroma e imágenes locales en todas las láminas y, si `includePreview`
 * es true, adjunta una sola hoja de contacto PNG (o la miniatura nítida si solo se mide una lámina).
 */
export async function readSeriesMeasurement(
  input,
  { includePreview = false, archive, images, compact = false, warningsOnly = false, slides } = {},
) {
  assertValidSelectedSlides(input, slides);
  const opened = archive ?? await archiveForRecipe(input);
  return withRenderer((page, entry, { archiveUrl, imageSources }) => page.evaluate(
    async ({ entry, input, archiveUrl, includePreview, imageSources, compact, warningsOnly, slides }) =>
      (await import(entry)).measureSeries(input, archiveUrl, includePreview, imageSources, compact, warningsOnly, slides),
    { entry, input, archiveUrl, includePreview, imageSources, compact, warningsOnly, slides },
  ), { archive: opened, images });
}

/**
 * Compone todas las láminas de una serie (o solo las indicadas en `slides`, desde 1) en una sola carpeta
 * (`qroma-<slug>-XXXXXX/`) y una sola sesión de navegador, conservando su numeración (`04-...png` y `04-...qroma`).
 */
export async function writeSeriesComposition(
  input,
  { output, archive, generatedWithAi = false, images, slides: onlySlides } = {},
) {
  assertValidSelectedSlides(input, onlySlides);
  const opened = archive ?? await archiveForRecipe(input);
  const prefix = outputFolderPrefix(input && typeof input === "object" ? input.name : undefined, "serie");
  const directory = await inPhase("crear carpeta de serie", () => freshOutputDirectory(output, prefix));
  try {
    return await withRenderer(async (page, entry, { archiveUrl, imageSources }) => {
      const expanded = await page.evaluate(
        async ({ entry, input, onlySlides }) => (await import(entry)).expandSeries(input, onlySlides),
        { entry, input, onlySlides },
      );
      const slides = [];
      // Renderiza cada lámina en orden dentro de la misma página para evitar reiniciar Chromium por lámina.
      for (const item of expanded) {
        const [editable, image, design] = await Promise.all([
          page.waitForEvent("download", (file) => file.suggestedFilename() === "arte.qroma"),
          page.waitForEvent("download", (file) => file.suggestedFilename() === "arte.png"),
          page.evaluate(async ({ entry, recipe, archiveUrl, generatedWithAi, imageSources }) =>
            (await import(entry)).renderComposition(recipe, false, archiveUrl, generatedWithAi, imageSources),
          { entry, recipe: item.recipe, archiveUrl, generatedWithAi, imageSources }),
        ]);
        const qroma = join(directory, `${item.slug}.qroma`);
        const png = join(directory, `${item.slug}.png`);
        await inPhase(`guardar lámina ${item.index + 1}`, async () => {
          const saved = await Promise.allSettled([editable.saveAs(qroma), image.saveAs(png)]);
          for (const result of saved) {
            if (result.status === "rejected") throw result.reason;
          }
        });
        slides.push({ index: item.index + 1, name: design.name, width: design.width, height: design.height, qroma, png });
      }
      return { directory, count: slides.length, slides };
    }, { archive: opened, images });
  } catch (error) {
    // Si una lámina falla, se retira la carpeta completa para no entregar una serie incompleta.
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}
