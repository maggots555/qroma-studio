import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "dist");
const host = "127.0.0.1";
const port = 4399;

// El navegador pide estos archivos al cargar el lienzo. El tipo evita que el CSS o la fuente se ignoren.
const types = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".mjs": "text/javascript; charset=utf-8",
  ".mp4": "video/mp4",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".qroma": "application/zip",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
  ".webm": "video/webm",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

/**
 * Compila el editor en la raíz para las pruebas del lienzo local.
 */
function compileLocal() {
  const env = {
    ...process.env,
    QROMA_BASE: "",
  };
  return new Promise((resolve, reject) => {
    const child = spawn("pnpm", ["build"], { cwd: root, env, stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error("La compilación local terminó con código " + code + "."));
    });
  });
}

/**
 * Traduce la ruta pedida a un archivo dentro de dist/.
 * Devuelve null si la ruta intenta salir de esa carpeta.
 */
function fileInDist(urlPath) {
  const pathname = decodeURIComponent(urlPath.split("?")[0]);
  const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const full = normalize(join(dist, relative));
  if (full !== dist && !full.startsWith(dist + sep)) return null;
  return full;
}

/**
 * Sirve la compilación y se queda abierto.
 * Playwright corta la prueba si el proceso del servidor termina antes de tiempo.
 */
function serve() {
  const server = createServer(async (request, response) => {
    const target = fileInDist(request.url ?? "/");
    if (!target) {
      response.writeHead(400).end();
      return;
    }
    try {
      const info = await stat(target);
      const file = info.isDirectory() ? join(target, "index.html") : target;
      const fileStat = await stat(file);
      const contentType = types[extname(file)] ?? "application/octet-stream";
      const rangeHeader = request.headers.range;

      // Responde rangos parciales (206) para que <video> pueda posicionar capítulos igual que en GitHub Pages.
      if (rangeHeader && fileStat.size > 0) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
        if (match) {
          const start = match[1] ? Number(match[1]) : 0;
          const end = match[2] ? Math.min(Number(match[2]), fileStat.size - 1) : fileStat.size - 1;
          if (start <= end && start < fileStat.size) {
            response.writeHead(206, {
              "accept-ranges": "bytes",
              "content-length": String(end - start + 1),
              "content-range": `bytes ${start}-${end}/${fileStat.size}`,
              "content-type": contentType,
            });
            createReadStream(file, { start, end }).pipe(response);
            return;
          }
        }
      }

      response.writeHead(200, {
        "accept-ranges": "bytes",
        "content-length": String(fileStat.size),
        "content-type": contentType,
      });
      createReadStream(file).pipe(response);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise((resolve, reject) => {
    server.on("error", (error) => {
      if (error.code === "EADDRINUSE") {
        reject(new Error(
          `El puerto ${port} ya está ocupado. Detén ese proceso antes de correr las pruebas locales.`,
        ));
        return;
      }
      reject(error);
    });
    server.listen(port, host, () => {
      console.log(`Lienzo local para pruebas en http://${host}:${port}/`);
      resolve(server);
    });
  });
}

try {
  await compileLocal();
  await serve();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
