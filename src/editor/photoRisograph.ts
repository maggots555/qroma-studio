import { defaultDuotoneDark, defaultDuotoneLight, parseHexRgb } from "./photoDuotone";

/**
 * Acabado fotográfico de semitono / risografía determinista para capas `photo`
 * cuando `design.photoFilter === "risograph"`.
 *
 * Convierte cualquier fotografía en un cartel de puntos rotados usando `photoOverlayColor`
 * como color de tinta, `endColor` como papel/luces, `density` (3..60) para la finura de
 * la trama, `angle` (0..360°) para la inclinación de la malla y `photoFilterIntensity` (0..1)
 * para mezclar con la imagen original. Conserva intacto el canal alfa en recortes PNG.
 */

/** Densidad por defecto de puntos en la trama de risografía (mayor = puntos más finos). */
export const defaultRisographDensity = 24;

/** Ángulo clásico de serigrafía/risografía en grados (28° evita el efecto muaré con bordes rectos). */
export const defaultRisographAngle = 28;

/** Configuración efectiva para pintar una foto en estilo risografía / semitono. */
export type RisographOptions = {
  dark?: string;
  light?: string;
  intensity?: number;
  density?: number;
  angle?: number;
};

/** Ruido hash determinista en `[-0.5, 0.5]` para imitar el grano de tinta de imprenta sin `Math.random()`. */
function deterministicGrain(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295 - 0.5;
}

/** Suaviza el borde del punto entre `edge0` y `edge1` para evitar diente de sierra. */
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Aplica una trama de semitono / risografía in-place sobre un buffer `ImageData` (RGBA).
 * Agrupa píxeles en celdas rotadas y dibuja puntos cuyo radio crece en las zonas oscuras.
 */
export function applyRisographToImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options: RisographOptions,
) {
  const intensity = Math.min(1, Math.max(0, options.intensity ?? 1));
  if (!(intensity > 0) || width <= 0 || height <= 0) return;

  const [dr, dg, db] = parseHexRgb(options.dark ?? defaultDuotoneDark);
  const [lr, lg, lb] = parseHexRgb(options.light ?? defaultDuotoneLight);
  const density = Math.max(3, Math.min(60, options.density ?? defaultRisographDensity));
  // Tamaño de celda en píxeles proporcional al ancho real para mantener el look en fotos grandes y miniaturas.
  const cell = Math.max(3, width / (density * 2.4));
  const rad = ((options.angle ?? defaultRisographAngle) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const keep = 1 - intensity;
  const aaWidth = Math.max(0.08, Math.min(0.24, 1.15 / cell));

  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x += 1) {
      const i = rowOffset + x * 4;
      // Preserva intactos los píxeles completamente transparentes de recortes PNG.
      if (data[i + 3] === 0) continue;

      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      // Luminancia perceptual Rec. 709 con ligero refuerzo de contraste para impacto de póster.
      const rawLuma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      const luma = Math.max(0, Math.min(1, (rawLuma - 0.5) * 1.18 + 0.5));

      // Proyecta el píxel a la retícula de puntos rotada.
      const u = (x * cos + y * sin) / cell;
      const v = (-x * sin + y * cos) / cell;
      const fx = u - Math.floor(u) - 0.5;
      const fy = v - Math.floor(v) - 0.5;
      // Distancia normalizada al centro del punto (0 en el centro, ~0.707 en la esquina).
      const dist = Math.hypot(fx, fy);

      // En semitono clásico el área del punto es proporcional a la oscuridad (`1 - luma`).
      const dotRadius = Math.sqrt(Math.max(0, 1 - luma)) * 0.64;
      const coverage = 1 - smoothstep(dotRadius - aaWidth, dotRadius + aaWidth, dist);
      // Pequeño grano analógico determinista (±3.5 %) para textura impresa real.
      const grain = deterministicGrain(x, y) * 0.07;
      const inkAmount = Math.max(0, Math.min(1, coverage + grain));

      const targetR = lr + (dr - lr) * inkAmount;
      const targetG = lg + (dg - lg) * inkAmount;
      const targetB = lb + (db - lb) * inkAmount;

      data[i] = Math.round(intensity >= 1 ? targetR : r * keep + targetR * intensity);
      data[i + 1] = Math.round(intensity >= 1 ? targetG : g * keep + targetG * intensity);
      data[i + 2] = Math.round(intensity >= 1 ? targetB : b * keep + targetB * intensity);
    }
  }
}
