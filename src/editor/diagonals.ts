import type { LayerData } from "./model";

// Estilos vectoriales de diagonales dibujados por el motor del lienzo.
export const diagonalDesigns = [
  { id: "diagonalFine", name: "Bandas finas" },
  { id: "diagonalWide", name: "Bandas anchas" },
  { id: "diagonalCorner", name: "Esquina sólida" },
  { id: "diagonalOpposite", name: "Esquinas opuestas" },
  { id: "diagonalRepeat", name: "Rayado diagonal" },
] as const;

type DiagonalDesign = (typeof diagonalDesigns)[number];

// Claves de estilo válidas en model.ts para las capas gráficas de diagonales.
export const diagonalBandStyles = diagonalDesigns.map((design) => design.id);

/** Identifica el estilo diagonal de una capa gráfica aunque la persona haya cambiado su nombre. */
export function diagonalDesignOf(layer: LayerData) {
  if (layer.kind !== "graphic" || layer.assetId) return undefined;
  return diagonalDesigns.find((design) => design.id === layer.style);
}

/** Devuelve las propiedades del dibujo elegido sin modificar el tamaño, la posición ni la opacidad de la capa. */
export function diagonalDesignPatch(design: DiagonalDesign): Partial<LayerData> {
  // Cada estilo reemplaza al anterior completo y limpia cualquier imagen o máscara asociada.
  return {
    style: design.id,
    assetId: null,
    maskId: null,
    enhanced: false,
    reflection: false,
    fit: "contain",
    focusX: 0.5,
    focusY: 0.5,
  };
}
