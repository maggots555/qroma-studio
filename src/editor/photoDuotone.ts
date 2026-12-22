import type { LayerData } from "./model";

/**
 * Mapa de color duotono editorial para capas `photo` cuando `design.photoFilter === "duotone"`.
 *
 * Reemplaza los tonos oscuros de la imagen por `dark` (`photoOverlayColor`, por defecto azul noche)
 * y los tonos luminosos por `light` (`endColor`, por defecto cyan editorial) usando luminancia
 * perceptual Rec. 709, conservando intacto el canal alfa en recortes PNG transparentes.
 */

/** Color inicial de sombras para el acabado duotono cuando la capa no eligió `photoOverlayColor`. */
export const defaultDuotoneDark = "#0f172a";

/** Color inicial de luces para el acabado duotono cuando la capa no eligió `endColor`. */
export const defaultDuotoneLight = "#38bdf8";

/** Par de colores hexadecimales e intensidad (0..1) activos para el mapa duotono de una fotografía. */
export type PhotoDuotone = {
  dark: string;
  light: string;
  /** Fuerza de mezcla entre la imagen original (0) y el duotono completo (1). */
  intensity?: number;
};

/** Convierte un color hexadecimal `#rrggbb` en su tripleta numérica `[r, g, b]` de 0 a 255. */
export function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length !== 6) return [0, 0, 0];
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return [
    Number.isFinite(r) ? r : 0,
    Number.isFinite(g) ? g : 0,
    Number.isFinite(b) ? b : 0,
  ];
}

/**
 * Devuelve los colores de sombras y luces junto con su intensidad cuando la foto tiene activo
 * `photoFilter: "duotone"` con fuerza > 0, o `null` si está apagado o no es una capa `photo`.
 */
export function photoDuotoneProps(
  item: Pick<LayerData, "kind" | "design">,
): PhotoDuotone | null {
  if (item.kind !== "photo" || item.design?.photoFilter !== "duotone") return null;
  const intensity = Math.min(1, Math.max(0, item.design.photoFilterIntensity ?? 1));
  if (!(intensity > 0)) return null;
  return {
    dark: item.design.photoOverlayColor ?? defaultDuotoneDark,
    light: item.design.endColor ?? defaultDuotoneLight,
    ...(intensity < 1 ? { intensity } : {}),
  };
}

/**
 * Aplica el mapeo duotono in-place sobre un buffer `ImageData` (RGBA).
 * Cada píxel visible interpola entre `dark` (luminancia 0) y `light` (luminancia 1) con un
 * ligero estiramiento de contraste tonal y mezcla el resultado con el color original según `intensity`.
 */
export function applyDuotoneToImageData(
  data: Uint8ClampedArray,
  duotone: PhotoDuotone,
) {
  const intensity = Math.min(1, Math.max(0, duotone.intensity ?? 1));
  if (!(intensity > 0)) return;
  const [dr, dg, db] = parseHexRgb(duotone.dark);
  const [lr, lg, lb] = parseHexRgb(duotone.light);
  const spanR = lr - dr;
  const spanG = lg - dg;
  const spanB = lb - db;
  const keep = 1 - intensity;

  for (let i = 0; i < data.length; i += 4) {
    // Los píxeles completamente transparentes no se tocan para preservar siluetas PNG.
    if (data[i + 3] === 0) continue;
    // Luminancia perceptual Rec. 709 normalizada de 0 (negro) a 1 (blanco).
    const luma = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
    // Ligero refuerzo de contraste (1.08× centrado en 0.5) para dar presencia editorial al duotono.
    const t = Math.max(0, Math.min(1, (luma - 0.5) * 1.08 + 0.5));
    const targetR = dr + spanR * t;
    const targetG = dg + spanG * t;
    const targetB = db + spanB * t;
    data[i] = Math.round(intensity >= 1 ? targetR : data[i] * keep + targetR * intensity);
    data[i + 1] = Math.round(intensity >= 1 ? targetG : data[i + 1] * keep + targetG * intensity);
    data[i + 2] = Math.round(intensity >= 1 ? targetB : data[i + 2] * keep + targetB * intensity);
  }
}
