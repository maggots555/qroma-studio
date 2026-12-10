/**
 * Catálogo de tramas vectoriales pensadas para carteles, invitaciones, citas y fondos editoriales.
 * Comparten los controles de densidad (3 a 60), grosor (1 a 300 %), color de tinta y mezcla con las
 * demás texturas de Qroma, pero se muestran en la galería dentro del grupo «Tramas».
 */
export const editorialPatterns = [
  { id: "patPolka", label: "Lunares", ratio: 1.4, ink: "#c45c26", group: "Tramas" as const },
  { id: "patStripes", label: "Rayas diagonales", ratio: 1.5, ink: "#475569", group: "Tramas" as const },
  { id: "patNotebook", label: "Cuadrícula editorial", ratio: 1.3, ink: "#64748b", group: "Tramas" as const },
  { id: "patWaves", label: "Ondas suaves", ratio: 2, ink: "#0f766e", group: "Tramas" as const },
  { id: "patCrosses", label: "Trama de cruces", ratio: 1.5, ink: "#7c3aed", group: "Tramas" as const },
] as const;

export type EditorialPatternStyle = (typeof editorialPatterns)[number]["id"];

/** Comprueba si un identificador corresponde a una de las tramas editoriales. */
export function isEditorialPattern(style: string): style is EditorialPatternStyle {
  return editorialPatterns.some(({ id }) => id === style);
}
