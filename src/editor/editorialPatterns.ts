/**
 * Catálogo de tramas vectoriales pensadas para carteles, invitaciones, citas y fondos editoriales.
 * Comparten los controles de densidad (3 a 60), grosor (1 a 300 %), color de tinta y mezcla con las
 * demás texturas de Qroma, pero se muestran en la galería dentro del grupo «Tramas».
 */
export const editorialPatterns = [
  { id: "patPolka", label: "Lunares", ratio: 1.4, ink: "#c45c26", group: "Tramas" as const },
  { id: "patHalftone", label: "Semitono cómic", ratio: 1.4, ink: "#e11d48", group: "Tramas" as const },
  { id: "patStripes", label: "Rayas diagonales", ratio: 1.5, ink: "#475569", group: "Tramas" as const },
  { id: "patNotebook", label: "Cuadrícula editorial", ratio: 1.3, ink: "#64748b", group: "Tramas" as const },
  { id: "patWaves", label: "Ondas suaves", ratio: 2, ink: "#0f766e", group: "Tramas" as const },
  { id: "patCrosses", label: "Trama de cruces", ratio: 1.5, ink: "#7c3aed", group: "Tramas" as const },
  { id: "patGrain", label: "Grano de papel", ratio: 1.4, ink: "#78716c", group: "Tramas" as const },
  { id: "patPaperFiber", label: "Fibra de papel", ratio: 1.4, ink: "#78716c", group: "Tramas" as const },
] as const;

export type EditorialPatternStyle = (typeof editorialPatterns)[number]["id"];

/** Dirección inicial de `patHalftone` en grados (90° hace crecer los puntos hacia abajo, igual que `gradientLinear`). */
export const defaultHalftoneAngle = 90;

/** Comprueba si un identificador corresponde a una de las tramas editoriales. */
export function isEditorialPattern(style: string): style is EditorialPatternStyle {
  return editorialPatterns.some(({ id }) => id === style);
}

/**
 * Calcula el factor de crecimiento (0 a 1) de un punto de semitono `(x, y)` dentro de `width × height`
 * proyectado sobre `angle` en grados (0° derecha, 90° abajo, 180° izquierda, 270° arriba).
 */
export function halftoneProgress(x: number, y: number, width: number, height: number, angle = defaultHalftoneAngle): number {
  const radians = (angle * Math.PI) / 180;
  const dx = Math.cos(radians);
  const dy = Math.sin(radians);
  const reach = (Math.abs(dx) * width + Math.abs(dy) * height) / 2;
  if (!(reach > 0)) return 0.5;
  const projection = (x - width / 2) * dx + (y - height / 2) * dy;
  return Math.min(1, Math.max(0, (projection + reach) / (2 * reach)));
}

/**
 * Generador pseudoaleatorio determinista en `[0, 1)` para la textura `patGrain`.
 * Evita `Math.random()` para que la vista previa, la exportación PNG y `qroma_comparar` coincidan píxel a píxel.
 */
export function grainUnit(seed: number): number {
  const value = Math.sin(seed * 12.9898 + 78.233) * 43758.5453123;
  return value - Math.floor(value);
}
