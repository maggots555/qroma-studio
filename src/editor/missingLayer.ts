import type { LayerData } from "./model";

// El rechazo cabe en el turno siguiente. El fondo va primero y el resto se corta para no repetir todo el anuncio.
const MAX_EXISTING_LAYER_NAMES = 24;

/**
 * Explica que la capa pedida no está y nombra las que sí existen.
 * El siguiente intento puede editar uno de esos nombres o crear la capa con add.
 */
export function missingLayerError(layers: readonly Pick<LayerData, "name" | "kind" | "id">[], missing: string) {
  const ordered = [
    ...layers.filter((item) => item.kind === "background"),
    ...layers.filter((item) => item.kind !== "background"),
  ];
  const repeated = new Map<string, number>();
  for (const item of ordered) repeated.set(item.name, (repeated.get(item.name) ?? 0) + 1);
  // El nombre repetido necesita su id. El kind usa el mismo valor que la receta: background, text, photo.
  const labels = ordered.map((item) => {
    const idHint = (repeated.get(item.name) ?? 0) > 1 ? ` {"id":"${item.id}"}` : "";
    return `«${item.name}» (${item.kind}${idHint})`;
  });
  const shown = labels.slice(0, MAX_EXISTING_LAYER_NAMES);
  const hidden = labels.length - shown.length;
  const inventory = shown.length
    ? `Las capas que sí existen son: ${shown.join(", ")}${hidden > 0 ? ` y ${hidden} más` : ""}.`
    : "No hay capas todavía.";
  return `No existe la capa ${missing}. ${inventory} edit no crea capas; para una capa nueva usa add.`;
}
