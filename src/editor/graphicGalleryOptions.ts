import { techDesignOf, techDesigns, techPlacement, type TechStyle } from "./designs";
import { graphicGroups, graphicPlacement, graphics, graphicStyles, isGraphicStyle, type GraphicStyle } from "./graphics";
import type { LayerData } from "./model";

export type GalleryStyle = GraphicStyle | TechStyle;
export const galleryGroups = [...graphicGroups] as const;

// Reúne las formas vectoriales, tramas editoriales y patrones tecnológicos en una sola lista buscable.
export const galleryOptions = [
  ...graphicStyles.map((id) => ({
    id, label: graphics[id].name, groups: [graphics[id].group],
  })),
  ...techDesigns.map((pattern) => ({ id: pattern.id, label: pattern.label, groups: [pattern.group], pattern })),
];

/** Devuelve las propiedades iniciales de la capa elegida. El ancho y el alto del anuncio están en píxeles. */
export function graphicGalleryPlacement(id: GalleryStyle, width: number, height: number): Partial<LayerData> {
  // Las formas y patrones conservan el tamaño y los colores definidos en sus catálogos.
  if (isGraphicStyle(id)) return graphicPlacement(id, width, height);
  const pattern = techDesignOf(id);
  return pattern ? techPlacement(pattern, width, height) : {};
}
