import { extname, join, resolve } from "node:path";
import { maxArchiveBytes } from "../src/editor/assetLimits.ts";
import { readBoundedLocalFile } from "./qroma-local-file.mjs";
import { serveSmartBgRoute } from "./qroma-onnx-cache.mjs";

/**
 * Rutas virtuales internas servidas exclusivamente dentro de `https://qroma.local`
 * para aislar Chromium de las rutas reales del sistema de archivos.
 */
export const rendererOrigin = "https://qroma.local";
export const rendererArchivePath = "/origen.qroma";
export const rendererRevisionPath = "/revision.qroma";

/**
 * Lee únicamente el archivo `.qroma` local indicado y toma una copia acotada de sus bytes,
 * protegiendo contra archivos sobredimensionados o modificados a mitad de la lectura.
 */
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

/**
 * Construye el manejador de `page.route` que sirve el bundle en memoria, las fuentes,
 * los paquetes `.qroma`, las imágenes locales, el audio y los activos ONNX de Fase 14.
 * Envuelve toda la resolución en `try/catch` para que un error de red/disco o una cancelación
 * jamás produzcan un rechazo no manejado en Node ni dejen colgado un `fetch()` de Chromium.
 *
 * @param {{
 *   root: string;
 *   files: Map<string, string | Uint8Array>;
 *   archive?: { path: string; bytes: Uint8Array };
 *   revision?: { path: string; bytes: Uint8Array };
 *   localArchivePaths: Map<string, string>;
 *   localImages: Map<string, { contentType: string; bytes: Buffer | Uint8Array }>;
 *   audio?: { contentType: string; bytes: Buffer | Uint8Array };
 *   signal?: AbortSignal;
 *   onSmartBgRoute?: typeof serveSmartBgRoute;
 *   onReadArchive?: typeof readArchiveFile;
 * }} options
 */
export function createRendererRouteHandler({
  root,
  files,
  archive,
  revision,
  localArchivePaths,
  localImages,
  audio,
  signal,
  onSmartBgRoute = serveSmartBgRoute,
  onReadArchive = readArchiveFile,
}) {
  return async (route) => {
    try {
      const { origin: source, pathname } = new URL(route.request().url());
      // Solo se sirven los paquetes, las imágenes de esta llamada y la biblioteca local.
      if (source !== rendererOrigin || route.request().method() !== "GET") {
        await route.abort();
        return;
      }
      if (pathname === "/") {
        await route.fulfill({ contentType: "text/html", body: "<!doctype html><meta charset=utf-8>" });
        return;
      }
      if (await onSmartBgRoute(pathname, route, signal)) return;

      const packageFile = pathname === rendererArchivePath
        ? archive
        : pathname === rendererRevisionPath
          ? revision
          : undefined;
      if (packageFile) {
        await route.fulfill({ contentType: "application/zip", body: packageFile.bytes });
        return;
      }

      const extraArchivePath = localArchivePaths.get(pathname);
      if (extraArchivePath) {
        // Lee un solo `.qroma` bajo demanda para evitar acumular todos los ZIP en RAM al armar presentaciones largas.
        const loaded = await onReadArchive(extraArchivePath);
        await route.fulfill({ contentType: "application/zip", body: loaded.bytes });
        return;
      }

      const image = localImages.get(pathname);
      if (image) {
        await route.fulfill({ contentType: image.contentType, body: image.bytes });
        return;
      }

      if (pathname === "/audio-local" && audio) {
        await route.fulfill({ contentType: audio.contentType, body: audio.bytes });
        return;
      }

      const file = files.get(pathname);
      if (typeof file === "string") {
        await route.fulfill({ contentType: "text/javascript", body: file });
        return;
      }

      // El renderizador solo lee los recursos instalados en assets y en estas dos carpetas conocidas.
      if (/^\/assets\/(?:fonts\/|coleccion\/)?[a-z0-9_-]+\.(?:woff2|svg|webp|png|jpg|jpeg)$/i.test(pathname)) {
        await route.fulfill({ path: join(root, "public", pathname) });
        return;
      }

      await route.abort();
    } catch (error) {
      // Si la página o solicitud ya se canceló, aborta silenciosamente; si fue fallo de recurso, responde 502 legible.
      try {
        if (signal?.aborted || (error instanceof Error && error.name === "AbortError")) {
          await route.abort();
        } else {
          const message = error instanceof Error ? error.message : String(error);
          await route.fulfill({
            status: 502,
            contentType: "text/plain; charset=utf-8",
            body: message || "Error interno al servir recurso local de Qroma.",
          });
        }
      } catch {
        // La página pudo cerrarse mientras terminaba la ruta; ignorar cierre tardío.
      }
    }
  };
}
