/**
 * Service Worker estático de Qroma Studio.
 *
 * Permite instalar la aplicación como PWA y trabajar sin conexión a internet
 * sin necesidad de servidor propio. Todas las rutas se resuelven respecto a
 * self.registration.scope para funcionar tanto en "/" como en "/qroma-studio/".
 */

const CACHE_VERSION = "qroma-studio-v3";
/**
 * Prefijos de cachés independientes gestionadas por módulos del editor (como los modelos ONNX
 * de 44–88 MB descargados para recorte de fondo por IA) que NO deben borrarse al subir `CACHE_VERSION`.
 */
const PRESERVED_CACHE_PREFIXES = ["qroma-smart-bg-"];

/**
 * Devuelve la URL absoluta dentro del alcance actual del Service Worker.
 *
 * @param {string} relativePath Ruta relativa al alcance del sitio (por ejemplo "./editor/").
 * @returns {string} URL resuelta dentro del mismo origen.
 */
function scopedUrl(relativePath) {
  return new URL(relativePath, self.registration.scope).toString();
}

/**
 * Núcleo liviano precacheado al instalar: portada, entrada del editor, manifiesto e iconos.
 * Las fotos del catálogo (~29 MB) se guardan bajo demanda al abrirse para no saturar datos móviles.
 */
function coreShellUrls() {
  return [
    scopedUrl("./"),
    scopedUrl("./editor/"),
    scopedUrl("./manifest.webmanifest"),
    scopedUrl("./qroma.svg"),
    scopedUrl("./icons/icon-192.png"),
    scopedUrl("./icons/icon-512.png"),
  ];
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(coreShellUrls()))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key !== CACHE_VERSION &&
                !PRESERVED_CACHE_PREFIXES.some((prefix) => key.startsWith(prefix)),
            )
            .map((key) => caches.delete(key)),
        ),
      ),
  );
});

/**
 * Determina si una petición del mismo origen es un recurso estático cacheable bajo demanda.
 *
 * @param {URL} url URL completa de la petición entrante.
 * @returns {boolean} Verdadero para bundles de Astro, fuentes, imágenes y diseños del sitio.
 */
function isCacheableAsset(url) {
  const scopePath = new URL(self.registration.scope).pathname;
  const rel = url.pathname.startsWith(scopePath)
    ? url.pathname.slice(scopePath.length)
    : "";
  // Los videos de demostración se entregan por streaming parcial y no entran en la caché offline.
  if (rel.endsWith(".mp4") || rel.endsWith(".webm")) return false;
  return (
    rel.startsWith("_astro/") ||
    rel.startsWith("assets/") ||
    rel.startsWith("designs/") ||
    rel.startsWith("icons/") ||
    // Binarios WASM y loaders JS de ONNX Runtime para que el recorte IA funcione también offline.
    rel.startsWith("ort/") ||
    rel === "qroma.svg" ||
    rel === "manifest.webmanifest"
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  // Nunca intercepta envíos (POST/PUT/etc.), peticiones parciales (Range) ni llamadas a APIs externas BYOK.
  if (request.method !== "GET" || request.headers.has("range")) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // 1. Navegaciones de página: red primero para recibir mejoras rápido, con respaldo offline en caché.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_VERSION);
          const cached = await cache.match(request);
          if (cached) return cached;
          // Si se pidió /editor/ sin red, cae a la copia en caché del editor o de la portada.
          const wantsEditor = url.pathname.includes("/editor");
          return (
            (await cache.match(scopedUrl(wantsEditor ? "./editor/" : "./"))) ||
            (await cache.match(scopedUrl("./")))
          );
        }),
    );
    return;
  }

  // 2. Recursos estáticos del estudio: responde rápido desde caché y actualiza en segundo plano.
  if (isCacheableAsset(url)) {
    event.respondWith(
      caches.open(CACHE_VERSION).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            // Cache API solo acepta respuestas completas (200); nunca intenta guardar respuestas parciales (206).
            if (response.status === 200) void cache.put(request, response.clone());
            return response;
          })
          .catch((error) => {
            if (cached) return cached;
            throw error;
          });
        return cached || networkPromise;
      }),
    );
  }
});
