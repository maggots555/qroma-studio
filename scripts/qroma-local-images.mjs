import { resolve } from "node:path";
import { maxArchiveContents, maxImageBytes } from "../src/editor/assetLimits.ts";
import { inPhase } from "./qroma-diagnostics.mjs";
import { readBoundedLocalFile } from "./qroma-local-file.mjs";

const imageIdPattern = /^[a-zA-Z0-9_-]{1,100}$/;

/** Identifica el tipo por la firma del archivo. El editor después comprueba que se pueda decodificar. */
function rasterMime(bytes) {
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return "image/jpeg";
  if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  throw Error("Elige un archivo JPG, PNG o WebP válido.");
}

/** Lee las imágenes de una llamada del MCP. Devuelve su clave, sus bytes y su tipo, sin la ruta local. */
export async function readLocalImages(entries = []) {
  const ids = new Set();
  for (const { id } of entries) {
    if (ids.has(id)) throw Error(`El identificador de imagen «${id}» está repetido.`);
    ids.add(id);
  }

  const images = [];
  let total = 0;
  for (const { id, ruta } of entries) {
    const image = await inPhase(`leer imagen «${id}»`, async () => {
      if (/^[a-z][a-z\d+.-]*:\/\//i.test(ruta)) throw Error("Indica una ruta de archivo local.");
      try {
        // El tope acumulado evita cargar más imágenes de las que admite el paquete editable.
        const remaining = maxArchiveContents - total;
        const bytes = await readBoundedLocalFile(resolve(ruta), Math.min(maxImageBytes, remaining), {
          notFile: "La ruta debe apuntar a un archivo regular.",
          tooLarge: remaining < maxImageBytes ? "Las imágenes superan el tamaño permitido del paquete." : "La imagen supera los 24 MB.",
          changed: "La imagen cambió durante la lectura. Vuelve a enviarla.",
        });
        return { id, bytes, contentType: rasterMime(bytes) };
      } catch (error) {
        if (error?.code === "ENOENT" || error?.code === "ENOTDIR") throw Error("No se encontró el archivo indicado.");
        if (error?.code === "EACCES" || error?.code === "EPERM") throw Error("El MCP no tiene permiso de lectura para el archivo indicado.");
        throw error;
      }
    });
    total += image.bytes.length;
    images.push(image);
  }
  return images;
}

/**
 * Convierte pares de consola `id=ruta` (de `--imagen` o `--imagenes`) al mismo formato `{ id, ruta }`
 * que recibe el servidor MCP. Valida la clave antes de abrir archivos en disco.
 */
export function parseCliImageEntries(entries = []) {
  return entries.map((raw) => {
    const separator = raw.indexOf("=");
    if (separator <= 0 || separator === raw.length - 1) {
      throw Error(`Usa el formato id=ruta en --imagen (recibido: «${raw}»).`);
    }
    const id = raw.slice(0, separator).trim();
    const ruta = raw.slice(separator + 1).trim();
    if (!imageIdPattern.test(id)) {
      throw Error(`Identificador de imagen inválido («${id}»). Usa solo letras, números, guiones o guion bajo.`);
    }
    if (!ruta) throw Error(`Indica una ruta local para la imagen «${id}».`);
    return { id, ruta };
  });
}
