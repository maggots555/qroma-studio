/**
 * Compara colores en el espacio perceptual OKLab para el acuerdo visual de Qroma.
 * Permite que tintes y sombras cercanos de la misma familia (por ejemplo texto secundario
 * o la pista de una barra de progreso) acompañen a la paleta sin llenar el informe de avisos,
 * mientras sigue marcando colores ajenos, tonos con otro matiz o pasteles cromáticos sobre blanco puro.
 */

type OkLab = { L: number; a: number; b: number };

// Diferencia máxima de luminosidad perceptual (0..1) para aceptar un tinte o sombra del mismo color base.
const maxTintLightnessDiff = 0.22;
// Umbral de croma por debajo del cual un color de la paleta se considera neutro (blanco, negro o gris puro).
const neutralChromaThreshold = 0.02;
// Desviación cromática máxima frente a un neutro puro: acepta grises suaves (#e2e8f0) pero rechaza pasteles verdes/rosas (#dcfce7).
const maxNeutralChromaDiff = 0.022;
// Desviación cromática máxima frente a un color con tono en la paleta (conserva la misma familia sin invadir otro matiz).
const maxChromaticDiff = 0.045;
// Croma mínimo para exigir coincidencia de ángulo de matiz entre dos colores saturados.
const hueCheckMinChroma = 0.04;
// Ángulo máximo en grados entre dos colores saturados para seguir pertenenciendo a la misma familia.
const maxHueAngleDeg = 22;

/** Convierte un canal sRGB (0 a 255) a luz lineal (0 a 1). */
function linearChannel(channel: number): number {
  const normalized = channel / 255;
  return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
}

/** Convierte un color hexadecimal `#rrggbb` al espacio perceptual OKLab (`L` en 0..1, `a` y `b` en ejes cromáticos). */
export function hexToOkLab(hex: string): OkLab | null {
  const clean = hex.trim();
  if (!/^#[0-9a-f]{6}$/i.test(clean)) return null;
  const numeric = Number.parseInt(clean.slice(1), 16);
  const r = linearChannel((numeric >> 16) & 255);
  const g = linearChannel((numeric >> 8) & 255);
  const b = linearChannel(numeric & 255);

  // Transformación oficial sRGB lineal -> LMS -> OKLab de Björn Ottosson.
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    L: 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  };
}

/**
 * Indica si `color` coincide con `allowed` de forma exacta o como un tinte/sombra cercano de la misma familia.
 * Ambos parámetros son cadenas hexadecimales `#rrggbb`.
 */
export function matchesPaletteColor(color: string, allowed: string): boolean {
  if (color.toLowerCase() === allowed.toLowerCase()) return true;
  const candidate = hexToOkLab(color);
  const reference = hexToOkLab(allowed);
  if (!candidate || !reference) return false;

  // Rechaza saltos grandes de claridad (por ejemplo un café oscuro frente a un crema claro, o marino frente a blanco).
  if (Math.abs(candidate.L - reference.L) > maxTintLightnessDiff) return false;

  const chromaDiff = Math.hypot(candidate.a - reference.a, candidate.b - reference.b);
  const referenceChroma = Math.hypot(reference.a, reference.b);
  const candidateChroma = Math.hypot(candidate.a, candidate.b);

  // Frente a un neutro puro (blanco, negro o gris) solo acepta matices neutros muy cercanos, no pasteles de otro color.
  if (referenceChroma < neutralChromaThreshold) {
    return chromaDiff <= maxNeutralChromaDiff;
  }

  if (chromaDiff > maxChromaticDiff) return false;

  // Si ambos colores tienen saturación clara, evita que un azul pase por morado o un rojo por naranja.
  if (candidateChroma >= hueCheckMinChroma && referenceChroma >= hueCheckMinChroma) {
    const cosine = (candidate.a * reference.a + candidate.b * reference.b) / (candidateChroma * referenceChroma);
    const angleDeg = Math.acos(Math.min(1, Math.max(-1, cosine))) * (180 / Math.PI);
    if (angleDeg > maxHueAngleDeg) return false;
  }

  return true;
}

/**
 * Comprueba si `color` encaja en el acuerdo `allowedColors` (coincidencia exacta o tinte/sombra cercano).
 */
export function matchesPalette(color: string, allowedColors: readonly string[]): boolean {
  return allowedColors.some((allowed) => matchesPaletteColor(color, allowed));
}
