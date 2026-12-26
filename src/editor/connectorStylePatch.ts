import { acceptsLayerBlend } from "./layerBlend";
import { isConnector } from "./connectors";
import type { LayerData } from "./model";
import { acceptsShapeShadow } from "./shapeShadow";

/**
 * Actualización segura del estilo de una capa que valida y limpia `connector`, `shapeShadow`
 * y `blend` cuando cambia de tipo.
 *
 * Vive fuera de `connectors.ts` para romper el ciclo de importación ESM heredado
 * (`graphics` → `bubbleGeometry` → `layerLayout` → `connectors` → `shapeShadow` → `graphics`)
 * y mantener `connectors.ts` por debajo del tope de 500 líneas.
 */
export function patchConnectorStyle(item: LayerData, patch: Partial<LayerData>): LayerData {
  const next = { ...item, ...patch };
  if (isConnector(item) && !isConnector(next) && patch.connector === undefined) delete next.connector;
  if (patch.connector) next.connector = { ...item.connector, ...patch.connector };
  // Al pasar a un patrón, una diagonal o un conector, la sombra corta ya no tiene placa. Se retira sola.
  // Si el cambio pide la sombra en una capa que no la admite, se rechaza para no guardarla en silencio.
  if (next.shapeShadow !== undefined && !acceptsShapeShadow(next)) {
    if (Object.hasOwn(patch, "shapeShadow")) {
      throw Error("Usa la sombra corta en una foto, un distintivo o una forma.");
    }
    delete next.shapeShadow;
  }
  // Normal no se guarda: el campo ausente es el dibujo de siempre. El fondo no puede mezclarse.
  if (Object.hasOwn(patch, "blend") && patch.blend === undefined) delete next.blend;
  if (next.blend !== undefined && !acceptsLayerBlend(next)) {
    if (Object.hasOwn(patch, "blend")) {
      throw Error("Usa la mezcla en una capa que no sea el fondo.");
    }
    delete next.blend;
  }
  return next;
}
