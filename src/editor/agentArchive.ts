import { assetIds, type TemplateDocument } from "./model";
import { bundled } from "./presets";
import { assets, readQromaArchive } from "./storage";

/** Documento validado y claves de imágenes incrustadas que puede usar una receta del MCP. */
export type AgentArchive = { doc: TemplateDocument; embeddedIds: ReadonlySet<string> };

/** Abre el paquete local y prepara sus imágenes. Puede reservar las claves que usa otro paquete en la misma página. */
export async function openAgentArchive(
  url: string, stageAssets: boolean, reservedIds?: ReadonlySet<string>,
): Promise<AgentArchive> {
  const response = await fetch(url);
  if (!response.ok) throw Error("No se pudo leer el archivo .qroma en el lienzo.");
  const { doc, embedded } = await readQromaArchive(await response.blob());
  const occupied = new Set([...assetIds(doc), ...reservedIds ?? []]);
  const embeddedIds = new Set<string>();
  const renamed = new Map<string, string>();

  for (const [id, blob] of embedded) {
    let key = id;
    // Una imagen incrustada puede compartir nombre con el catálogo o con otro paquete, pero tener otros bytes.
    // Asigna una clave libre para no reemplazar el recurso disponible ni reutilizar su imagen en caché.
    if (Object.hasOwn(bundled, id) || reservedIds?.has(id)) {
      let suffix = 1;
      do {
        key = "archivo-" + id.slice(0, 75) + "-" + suffix++;
      } while (occupied.has(key) || Object.hasOwn(bundled, key));
      renamed.set(id, key);
      occupied.add(key);
    }
    embeddedIds.add(key);
    if (stageAssets) await assets.put(key, blob);
  }

  if (renamed.size) {
    // Actualiza tanto las fotos como las máscaras que usan una clave reasignada.
    doc.layers = doc.layers.map((item) => ({
      ...item,
      assetId: item.assetId ? renamed.get(item.assetId) ?? item.assetId : null,
      maskId: item.maskId ? renamed.get(item.maskId) ?? item.maskId : null,
    }));
  }
  return { doc, embeddedIds };
}
