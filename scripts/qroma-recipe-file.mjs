import { extname, resolve } from "node:path";
import { readBoundedLocalFile } from "./qroma-local-file.mjs";

// Límite acotado para archivos de receta o serie en JSON (5 MB bastan de sobra incluso para 12 láminas).
export const maxRecipeFileBytes = 5 * 1024 * 1024;

/**
 * Lee y valida desde disco un archivo `.json` de receta individual o de serie de Qroma.
 * Usa la misma lectura acotada y segura que los archivos `.qroma` y detecta automáticamente
 * si el contenido corresponde a una serie (`Array.isArray(data.slides)`).
 */
export async function readRecipeFile(value) {
  if (typeof value !== "string" || !value.trim() || extname(value.trim()).toLowerCase() !== ".json") {
    throw Error("Indica la ruta local de un archivo .json de receta o serie.");
  }
  const path = resolve(value.trim());
  let bytes;
  try {
    bytes = await readBoundedLocalFile(path, maxRecipeFileBytes, {
      notFile: "La ruta de receta debe apuntar a un archivo .json.",
      tooLarge: "El archivo de receta supera los 5 MB.",
      changed: "El archivo de receta cambió durante la lectura. Vuelve a intentarlo.",
    });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      throw Error("No se encontró el archivo de receta indicado.");
    }
    throw error;
  }

  let data;
  try {
    // Retira un posible BOM UTF-8 (habitual en archivos guardados desde editores o PowerShell en Windows).
    const text = bytes.toString("utf8").replace(/^\uFEFF/, "");
    data = JSON.parse(text);
  } catch {
    throw Error("El archivo de receta no contiene JSON válido.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw Error("El archivo de receta debe contener un objeto JSON.");
  }
  return {
    path,
    data,
    // Una receta individual nunca tiene la propiedad `slides`; así un `slides` mal formado recibe error de serie y no de receta.
    isSeries: Object.hasOwn(data, "slides"),
  };
}
