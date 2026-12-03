import type { AgentArchive } from "./agentArchive";
import { bundled } from "./presets";
import { assets, validateRaster } from "./storage";

/** Imagen de una llamada, identificada por la clave de la receta y una URL interna del dibujante. */
export type AgentImageSource = { id: string; url: string };

/** Valida y carga las fotos en el almacén de la página aislada. Devuelve las claves que puede usar la receta. */
export async function stageAgentImages(sources: readonly AgentImageSource[], archive?: AgentArchive) {
  if (!sources.length) return;
  for (const { id } of sources) {
    // Rechaza una colisión antes de escribir una sola imagen para proteger el recurso ya disponible.
    if (Object.hasOwn(bundled, id) || archive?.embeddedIds.has(id)) {
      throw Error(`La clave de imagen «${id}» ya existe en el catálogo o el archivo de origen. Usa un id distinto.`);
    }
  }

  const ids = new Set<string>();
  for (const { id, url } of sources) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw Error("El archivo no llegó al dibujante de Qroma.");
      const blob = await response.blob();
      // La misma validación que usa el selector de fotos revisa que Chromium pueda abrir la imagen y su tamaño.
      await validateRaster(blob);
      await assets.put(id, blob);
      ids.add(id);
    } catch (error) {
      throw Error(`Imagen «${id}»: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return ids;
}
