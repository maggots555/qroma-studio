import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { build } from "vite";
import { maxArchiveBytes } from "../src/editor/assetLimits.ts";
import { resolveDeckQuality, resolvePptxImageFormat, resolvePptxTransition } from "../src/editor/deckSourcePlan.ts";
import { resolveMotionVideoQuality } from "../src/editor/motionVideoQuality.ts";
import { formatAggregatedSeriesErrors, formatSeriesSlideError } from "../src/editor/recipeErrorContext.ts";
import { validateCatalogArgsFast } from "./qroma-catalog-args.mjs";
import { inPhase, requestSignal } from "./qroma-diagnostics.mjs";
import { buildMotionAudioSource, pickMotionAudioOptions, resolveMotionAudioInput } from "./qroma-local-audio.mjs";
import { readBoundedLocalFile } from "./qroma-local-file.mjs";
import { configureSmartBgPage, serveSmartBgRoute } from "./qroma-onnx-cache.mjs";
import { createDefaultOutputSubdir, obsoleteSlideFilenames, outputFolderPrefix } from "./qroma-output-dir.mjs";
import { buildSeriesArchiveUrlMap, collectSeriesArchivePaths, resolveSlideArchiveUrl } from "./qroma-series-archives.mjs";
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
export async function readArchiveFile(value) {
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
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: {
      write: false,
      lib: { entry: join(root, "src/editor/agentRender.ts"), formats: ["es"] },
      // Mantiene excluido el paquete opcional propietario de HE-AAC; Qroma usa solo AAC-LC libre.
      rolldownOptions: { external: ["@audio/encode-aac-fdk"] },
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
export async function withRenderer(action, { archive, revision, images = [], archivePaths = [], audio } = {}) {
  const signal = requestSignal();
  // Cada URL solo identifica bytes de esta llamada. Chromium nunca recibe las rutas de disco.
  const localImages = new Map(images.map((image, index) => [`/imagen-local/${index}`, image]));
  const localArchivePaths = new Map(archivePaths.map((filePath, index) => [`/archivo-local/${index}.qroma`, filePath]));
  const imageSources = Array.from(localImages, ([path, image]) => ({ id: image.id, url: origin + path }));
  const archiveUrls = Array.from(localArchivePaths.keys(), (path) => origin + path);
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
      await configureSmartBgPage(page, origin);
      await page.route("**/*", async (route) => {
        const { origin: source, pathname } = new URL(route.request().url());
        // Solo se sirven los paquetes, las imágenes de esta llamada y la biblioteca local.
        if (source !== origin || route.request().method() !== "GET") return route.abort();
        if (pathname === "/") return route.fulfill({ contentType: "text/html", body: "<!doctype html><meta charset=utf-8>" });
        if (await serveSmartBgRoute(pathname, route, signal)) return;
        const packageFile = pathname === archivePath ? archive : pathname === revisionPath ? revision : undefined;
        if (packageFile) return route.fulfill({ contentType: "application/zip", body: packageFile.bytes });
        const extraArchivePath = localArchivePaths.get(pathname);
        if (extraArchivePath) {
          // Lee un solo .qroma bajo demanda para evitar acumular todos los ZIP en RAM al armar presentaciones largas.
          const loaded = await readArchiveFile(extraArchivePath);
          return route.fulfill({ contentType: "application/zip", body: loaded.bytes });
        }
        const image = localImages.get(pathname);
        if (image) return route.fulfill({ contentType: image.contentType, body: image.bytes });
        if (pathname === "/audio-local" && audio) return route.fulfill({ contentType: audio.contentType, body: audio.bytes });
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
        audioUrl: audio ? origin + "/audio-local" : undefined,
        imageSources,
        archiveUrls,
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
  id, resource, resources, part, parts, category, query, limit, operations, groups, compact = false, includePreview = false,
} = {}) {
  validateCatalogArgsFast({ id, resource, resources, part, parts, category, query, limit, operations, groups, compact });
  const payload = await withRenderer((page, entry) => page.evaluate(
    async ({ entry, id, resource, resources, part, parts, category, query, limit, operations, groups, compact, includePreview, cards }) =>
      (await import(entry)).agentCatalog({
        id, resource, resources, part, parts, category, query, limit, operations, groups, compact, includePreview, cards,
      }),
    { entry, id, resource, resources, part, parts, category, query, limit, operations, groups, compact, includePreview, cards: rememberedCards },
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
  { includePreview = false, includeMotionStoryboard = false, archive, phrase, images, compact = false, warningsOnly = false, noPalette = false } = {},
) {
  if (phrase) return measureTextPhrase(phrase);
  const opened = archive ?? await archiveForRecipe(input);
  return withRenderer((page, entry, { archiveUrl, imageSources }) => page.evaluate(
    async ({ entry, input, archiveUrl, includePreview, imageSources, compact, warningsOnly, noPalette, includeMotionStoryboard }) =>
      (await import(entry)).measureComposition(input, archiveUrl, includePreview, imageSources, compact, warningsOnly, noPalette, includeMotionStoryboard),
    { entry, input, archiveUrl, includePreview, imageSources, compact, warningsOnly, noPalette, includeMotionStoryboard },
  ), { archive: opened, images });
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
async function prepareOutputDirectory(output, prefix, update) {
  if (!update) {
    return { directory: await freshOutputDirectory(output, prefix), owned: true };
  }
  if (typeof output !== "string" || !output.trim()) {
    throw Error("Usa actualizar junto con directorio para indicar la carpeta existente.");
  }
  return { directory: await resolveExistingDirectory(output), owned: false };
}

/**
 * Escribe un par PNG + `.qroma` desde base64. Si `atomic` es true, escribe primero en archivos temporales
 * dentro del mismo directorio para que ningún error a mitad de una actualización corrompa archivos existentes.
 */
async function stageRenderedPair(directory, baseName, qromaBase64, imageBase64, atomic, tempToken, tempFiles, imageExtension = "png") {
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
 * Retira pares antiguos (`.png` + `.qroma`) del mismo número de lámina cuando su nombre cambió al actualizar
 * una carpeta existente, sin tocar nunca archivos sueltos que no correspondan a una lámina previa de Qroma.
 */
async function removeObsoleteSlideFiles(directory, updatedSlides) {
  const entries = await readdir(directory);
  const targets = updatedSlides.map(({ index, qroma }) => ({ index, slug: basename(qroma, ".qroma") }));
  const stale = obsoleteSlideFilenames(entries, targets);
  await Promise.all(stale.map((entry) => rm(join(directory, entry), { force: true })));
}

/**
 * Guarda los archivos de la receta. El servicio de IA puede enviar el paquete de origen en memoria.
 * @param {unknown} input Receta que valida el motor del editor.
 * @param {{ output?: string, update?: boolean, includePreview?: boolean, archive?: { path: string, bytes: Uint8Array }, generatedWithAi?: boolean, images?: { id: string, bytes: Buffer, contentType: string }[] }} [options]
 * Carpeta de salida, actualización directa en carpeta existente, vista previa, paquete de origen, marca de generación e imágenes locales en bytes.
 */
export async function writeComposition(input, options = {}) {
  const { output, update = false, includePreview = false, archive, generatedWithAi = false, images, imageFormat = "png", quality, motionFormat, motionFps, motionMaxDimension, motionVideoQuality } = options;
  if (imageFormat !== "png" && imageFormat !== "jpeg" && imageFormat !== "webp") throw Error("Formato de imagen inválido. Usa png, jpeg o webp.");
  if (motionFormat !== undefined && motionFormat !== "webm" && motionFormat !== "gif" && motionFormat !== "mp4") throw Error("Formato de animación inválido. Usa mp4, webm o gif.");
  if (motionFps !== undefined && (!Number.isInteger(motionFps) || motionFps < 6 || motionFps > 60)) throw Error("fps debe ser un entero entre 6 y 60.");
  if (motionMaxDimension !== undefined && (!Number.isInteger(motionMaxDimension) || motionMaxDimension < 240 || motionMaxDimension > 1920)) throw Error("ladoMaximoAnimacion debe ser un entero entre 240 y 1920.");
  const resolvedVideoQuality = resolveMotionVideoQuality(motionVideoQuality, motionFormat);
  const resolvedAudio = await resolveMotionAudioInput({ ...pickMotionAudioOptions(options), format: motionFormat });
  const resolvedQuality = resolveDeckQuality(quality);
  const opened = archive ?? await archiveForRecipe(input);
  const prefix = outputFolderPrefix(input && typeof input === "object" ? input.name : undefined, "arte");
  const { directory, owned } = await inPhase(
    update ? "validar carpeta de salida" : "crear carpeta de salida",
    () => prepareOutputDirectory(output, prefix, update),
  );
  const tempFiles = [];
  const tempToken = randomBytes(6).toString("hex");
  try {
    return await withRenderer(async (page, entry, { archiveUrl, audioUrl, imageSources }) => {
      const motionAudioSource = buildMotionAudioSource(audioUrl, resolvedAudio);
      const {
        qromaBase64, imageBase64, imageExtension, pngBase64: _p, jpegBase64: _j, preview,
        motionBase64, motionExtension, motionDurationMs, motionFrameCount, motionWidth, motionHeight,
        ...design
      } = await page.evaluate(
        async ({ entry, input, includePreview, archiveUrl, generatedWithAi, imageSources, resolvedQuality, imageFormat, motionFormat, motionFps, motionMaxDimension, motionAudioSource, resolvedVideoQuality }) =>
          (await import(entry)).renderComposition(
            input, includePreview, archiveUrl, generatedWithAi, imageSources, undefined, false, resolvedQuality, imageFormat,
            motionFormat, motionFps, motionMaxDimension, undefined, motionAudioSource, resolvedVideoQuality,
          ),
        { entry, input, includePreview, archiveUrl, generatedWithAi, imageSources, resolvedQuality, imageFormat, motionFormat, motionFps, motionMaxDimension, motionAudioSource, resolvedVideoQuality },
      );
      const ext = imageExtension || "png";
      const staged = await inPhase(`guardar ${ext.toUpperCase()} y .qroma`, () =>
        stageRenderedPair(directory, "arte", qromaBase64, imageBase64, !owned, tempToken, tempFiles, ext),
      );
      const pendingRenames = [...staged.pendingRenames];
      let motionPath;
      if (motionBase64 && motionExtension) {
        motionPath = join(directory, `arte.${motionExtension}`);
        const motionBytes = Buffer.from(motionBase64, "base64");
        if (!owned) {
          const motionTmp = join(directory, `.qroma-tmp-${tempToken}-arte.${motionExtension}`);
          tempFiles.push(motionTmp);
          await inPhase(`guardar ${motionExtension.toUpperCase()}`, () => writeFile(motionTmp, motionBytes));
          pendingRenames.push({ from: motionTmp, to: motionPath });
        } else {
          await inPhase(`guardar ${motionExtension.toUpperCase()}`, () => writeFile(motionPath, motionBytes));
        }
      }
      if (pendingRenames.length) {
        await inPhase("actualizar archivos existentes", () =>
          Promise.all(pendingRenames.map(({ from, to }) => rename(from, to))),
        );
      }
      return {
        ...design,
        qroma: staged.qromaPath,
        [ext]: staged.imagePath,
        ...(motionPath && motionExtension ? {
          [motionExtension]: motionPath,
          motionDurationMs,
          motionFrameCount,
          motionWidth,
          motionHeight,
        } : {}),
        preview,
      };
    }, { archive: opened, images, audio: resolvedAudio?.file });
  } catch (error) {
    if (owned) {
      // El directorio es exclusivo de esta ejecución. Una falla no deja un solo archivo suelto.
      await rm(directory, { recursive: true, force: true });
    } else {
      // Al actualizar una carpeta existente nunca la borramos; solo retiramos temporales propios.
      await Promise.all(tempFiles.map((file) => rm(file, { force: true })));
    }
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
  input, { includePreview = false, includeMotionStoryboard = false, archive, images, compact = false, warningsOnly = false, slides, noPalette = false } = {},
) {
  assertValidSelectedSlides(input, slides);
  const { archivePaths, pathToIndex } = archive ? { archivePaths: [], pathToIndex: {} } : collectSeriesArchivePaths(input, slides);
  return withRenderer((page, entry, { archiveUrl, imageSources, archiveUrls }) => {
    const slideArchiveUrls = buildSeriesArchiveUrlMap(archiveUrls, pathToIndex);
    return page.evaluate(
      async ({ entry, input, archiveUrl, includePreview, imageSources, compact, warningsOnly, slides, noPalette, slideArchiveUrls, includeMotionStoryboard }) =>
        (await import(entry)).measureSeries(input, archiveUrl, includePreview, imageSources, compact, warningsOnly, slides, noPalette, slideArchiveUrls, includeMotionStoryboard),
      { entry, input, archiveUrl, includePreview, imageSources, compact, warningsOnly, slides, noPalette, slideArchiveUrls, includeMotionStoryboard },
    );
  }, { archive, archivePaths, images });
}

/**
 * Compone todas las láminas de una serie (o solo las indicadas en `slides`, desde 1) en una sola sesión
 * de navegador, conservando su numeración (`04-...png` y `04-...qroma`).
 * Por defecto crea una subcarpeta nueva (`qroma-<slug>-XXXXXX/`); con `update: true` escribe atómicamente
 * dentro de la carpeta `output` existente, reemplazando solo las láminas generadas sin borrar el resto.
 */
export async function writeSeriesComposition(
  input,
  { output, update = false, archive, generatedWithAi = false, images, slides: onlySlides, deckFormat, quality, pptxImageFormat, transition, imageFormat = "png" } = {},
) {
  if (imageFormat !== "png" && imageFormat !== "jpeg" && imageFormat !== "webp") {
    throw Error("Formato de imagen inválido. Usa png, jpeg o webp.");
  }
  if (deckFormat !== undefined && deckFormat !== "pdf" && deckFormat !== "pptx" && deckFormat !== "ambos") {
    throw Error("Formato de presentación inválido. Usa pdf, pptx o ambos.");
  }
  const resolvedQuality = resolveDeckQuality(quality);
  const resolvedPptxFormat = resolvePptxImageFormat(pptxImageFormat);
  const resolvedTransition = resolvePptxTransition(transition);
  assertValidSelectedSlides(input, onlySlides);
  const totalSlideCount = input && typeof input === "object" && Array.isArray(input.slides)
    ? input.slides.length
    : undefined;
  const wantsDeck = Boolean(deckFormat);
  const { archivePaths, pathToIndex } = archive ? { archivePaths: [], pathToIndex: {} } : collectSeriesArchivePaths(input, onlySlides);
  const prefix = outputFolderPrefix(input && typeof input === "object" ? input.name : undefined, "serie");
  const { directory, owned } = await inPhase(
    update ? "validar carpeta de serie" : "crear carpeta de serie",
    () => prepareOutputDirectory(output, prefix, update),
  );
  const tempFiles = [];
  const tempToken = randomBytes(6).toString("hex");
  try {
    return await withRenderer(async (page, entry, { archiveUrl, imageSources, archiveUrls }) => {
      const slideArchiveUrls = buildSeriesArchiveUrlMap(archiveUrls, pathToIndex);
      const expanded = await page.evaluate(
        async ({ entry, input, onlySlides }) => (await import(entry)).expandSeries(input, onlySlides),
        { entry, input, onlySlides },
      );
      const slides = [];
      const deckSlides = [];
      const pendingRenames = [];
      const composeErrors = [];
      // Renderiza cada lámina una sola vez dentro de la misma página (PNG + JPEG si se pidió PDF/PPTX).
      for (const item of expanded) {
        const slideArchiveUrl = resolveSlideArchiveUrl(item.recipe, slideArchiveUrls, archiveUrl);
        let rendered;
        try {
          rendered = await page.evaluate(
            async ({ entry, recipe, slideArchiveUrl, generatedWithAi, imageSources, series, includeJpeg, resolvedQuality, imageFormat, seriesMerge }) =>
              (await import(entry)).renderComposition(recipe, false, slideArchiveUrl, generatedWithAi, imageSources, series, includeJpeg, resolvedQuality, imageFormat, undefined, undefined, undefined, seriesMerge),
            { entry, recipe: item.recipe, slideArchiveUrl, generatedWithAi, imageSources, series: item.series, includeJpeg: wantsDeck, resolvedQuality, imageFormat, seriesMerge: item.seriesMerge },
          );
        } catch (error) {
          // Acumula fallos de composición/esquema para informar todas las láminas rotas antes de publicar archivos.
          composeErrors.push(formatSeriesSlideError(item.index + 1, item.name ?? item.slug, error, item.sharedCount ?? 0));
          continue;
        }
        if (composeErrors.length) continue;
        const { qromaBase64, imageBase64, imageExtension, pngBase64, jpegBase64, ...design } = rendered;
        const ext = imageExtension || "png";
        const staged = await inPhase(`guardar lámina ${item.index + 1}`, () =>
          stageRenderedPair(directory, item.slug, qromaBase64, imageBase64, !owned, tempToken, tempFiles, ext),
        );
        pendingRenames.push(...staged.pendingRenames);
        if (wantsDeck && (jpegBase64 || pngBase64)) {
          const effSeries = design.series ?? item.series;
          deckSlides.push({
            jpegBase64, pngBase64, width: design.width, height: design.height, name: design.name,
            ...(design.notes ? { notes: design.notes } : {}), ...(design.links?.length ? { links: design.links } : {}),
            ...(effSeries?.transition ? { transition: effSeries.transition } : {}),
            ...(effSeries?.autoAdvanceSeconds ? { autoAdvanceSeconds: effSeries.autoAdvanceSeconds } : {}),
          });
        }
        slides.push({ index: item.index + 1, name: design.name, width: design.width, height: design.height, qroma: staged.qromaPath, [ext]: staged.imagePath, ...(design.series?.name ? { _seriesName: design.series.name } : {}) });
      }
      if (composeErrors.length) throw Error(formatAggregatedSeriesErrors(composeErrors));
      const deckPaths = {};
      const deckSizes = {};
      const totalLinks = deckSlides.reduce((sum, s) => sum + (s.links?.length ?? 0), 0);
      const pptxNotesCount = deckSlides.filter((s) => typeof s.notes === "string" && s.notes.trim().length > 0).length;
      const pdfLinks = wantsDeck && (deckFormat === "pdf" || deckFormat === "ambos") ? totalLinks : 0;
      const pptxLinks = wantsDeck && (deckFormat === "pptx" || deckFormat === "ambos") ? totalLinks : 0;
      if (wantsDeck) {
        const formats = deckFormat === "ambos" ? ["pdf", "pptx"] : [deckFormat];
        const seriesTitle = slides[0]?._seriesName ?? expanded[0]?.series?.name ?? "Serie";
        for (const fmt of formats) {
          const deck = await inPhase(`empaquetar ${fmt.toUpperCase()}`, () => page.evaluate(
            async ({ entry, deckSlides, fmt, seriesTitle, onlySlides, totalSlideCount, resolvedPptxFormat, resolvedTransition }) =>
              (await import(entry)).packSeriesDeck(deckSlides, fmt, seriesTitle, onlySlides, totalSlideCount, resolvedPptxFormat, resolvedTransition),
            { entry, deckSlides, fmt, seriesTitle, onlySlides, totalSlideCount, resolvedPptxFormat, resolvedTransition },
          ));
          const deckPath = join(directory, deck.fileName);
          const deckBytes = Buffer.from(deck.base64, "base64");
          if (owned) {
            await writeFile(deckPath, deckBytes);
          } else {
            // En actualización atómica, los archivos PDF/PPTX esperan al mismo rename final que las láminas.
            const deckTmp = join(directory, `.qroma-tmp-${tempToken}-${deck.fileName}`);
            tempFiles.push(deckTmp);
            await writeFile(deckTmp, deckBytes);
            pendingRenames.push({ from: deckTmp, to: deckPath });
          }
          deckPaths[fmt] = deckPath;
          deckSizes[fmt] = deckBytes.length;
        }
      }
      if (!owned) {
        // Reemplaza láminas y presentaciones juntas solo cuando todo se generó sin errores.
        await inPhase("actualizar láminas en carpeta", async () => {
          await Promise.all(pendingRenames.map(({ from, to }) => rename(from, to)));
          await removeObsoleteSlideFiles(directory, slides);
        });
      }
      return {
        directory,
        count: slides.length,
        slides: slides.map(({ _seriesName: _, ...slide }) => slide),
        ...(deckPaths.pdf ? { pdf: deckPaths.pdf, pdfLinks, pdfBytes: deckSizes.pdf } : {}),
        ...(deckPaths.pptx ? { pptx: deckPaths.pptx, pptxLinks, pptxBytes: deckSizes.pptx, pptxNotesCount } : {}),
        ...(update ? { updated: true } : {}),
      };
    }, { archive, archivePaths, images });
  } catch (error) {
    if (owned) {
      // Si una lámina falla en una carpeta nueva, se retira completa para no entregar una serie incompleta.
      await rm(directory, { recursive: true, force: true });
    } else {
      // En una carpeta existente nunca se borra la carpeta ni las láminas previas; solo se limpian los temporales.
      await Promise.all(tempFiles.map((file) => rm(file, { force: true })));
    }
    throw error;
  }
}
